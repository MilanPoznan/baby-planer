import Link from "next/link";
import { Suspense } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { fullMonthsBetween } from "@/domain/dates";
import { ALLERGEN_STATUSES, ALLERGENS } from "@/domain/enums";
import { loadHouseholdOverview, loadMyHouseholds, type HouseholdOverview } from "@/db/households";
import { messages as m } from "@/i18n";
import { localDateIn } from "@/lib/local-date";
import { requireUser, type CurrentUser } from "@/server/auth";
import { withUser } from "@/server/db";
import { requestOrigin } from "@/server/origin";
import { createInviteLink } from "./actions";
import { signOut } from "./auth/actions";
import { InviteLink } from "./invite-link";
import { SetupForm } from "./setup-form";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-8">
      <h1 className="text-3xl font-semibold tracking-tight">{m.app.name}</h1>
      <Suspense fallback={<p className="text-muted-foreground">{m.common.loading}</p>}>
        <HomeContent />
      </Suspense>
      <p className="mt-auto text-xs text-muted-foreground">{m.disclaimer.short}</p>
    </main>
  );
}

async function HomeContent() {
  const user = await requireUser("/");
  const now = new Date();
  const overviews = await withUser(user, async (tx) => {
    const households = await loadMyHouseholds(tx);
    const result: HouseholdOverview[] = [];
    for (const { id } of households) {
      const overview = await loadHouseholdOverview(tx, id, now);
      if (overview) result.push(overview);
    }
    return result;
  });
  const origin = await requestOrigin();

  return (
    <>
      {overviews.length === 0 ? (
        <SetupForm />
      ) : (
        overviews.map((overview) => (
          <HouseholdCard
            key={overview.id}
            overview={overview}
            user={user}
            now={now}
            origin={origin}
          />
        ))
      )}
      <form action={signOut} className="flex items-center justify-between gap-2 border-t pt-4">
        <span className="truncate text-sm text-muted-foreground">
          {m.auth.account}: {user.email}
        </span>
        <Button type="submit" variant="ghost" className="h-9">
          {m.auth.signOut}
        </Button>
      </form>
    </>
  );
}

function HouseholdCard({
  overview,
  user,
  now,
  origin,
}: {
  overview: HouseholdOverview;
  user: CurrentUser;
  now: Date;
  origin: string;
}) {
  const today = localDateIn(now, overview.timezone);
  const date = new Intl.DateTimeFormat("sr-Latn", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: overview.timezone,
  });
  const birthDate = (value: string) => date.format(new Date(`${value}T12:00:00Z`));

  return (
    <section className="flex flex-col gap-5">
      <h2 className="text-xl font-semibold">{overview.name}</h2>

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium text-muted-foreground">{m.household.babies}</h3>
        <ul className="flex flex-col gap-2">
          {overview.babies.map((baby) => (
            <li key={baby.id} className="flex flex-col gap-3 rounded-lg border p-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{baby.name}</span>
                <span className="text-sm text-muted-foreground">
                  {birthDate(baby.birthDate)} ·{" "}
                  {m.household.ageMonths(fullMonthsBetween(baby.birthDate, today))}
                </span>
              </div>
              <BabyAllergens baby={baby} />
              <div className="grid grid-cols-2 gap-2">
                <Link
                  href={`/babies/${baby.id}/plan`}
                  className={buttonVariants({
                    variant: Object.keys(baby.allergens).length === 0 ? "outline" : "default",
                    className: "h-11 text-base",
                  })}
                >
                  {m.plan.open}
                </Link>
                <Link
                  href={`/babies/${baby.id}/shopping`}
                  className={buttonVariants({ variant: "outline", className: "h-11 text-base" })}
                >
                  {m.shopping.open}
                </Link>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium text-muted-foreground">{m.household.members}</h3>
        <ul className="flex flex-col gap-1">
          {overview.members.map((member) => (
            <li key={member.userId}>
              {member.displayName ?? m.household.unnamedMember}
              {member.userId === user.id ? (
                <span className="text-muted-foreground"> ({m.household.you})</span>
              ) : null}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-3 rounded-xl bg-muted/50 p-4">
        <h3 className="font-semibold">{m.household.invite.title}</h3>
        <p className="text-sm text-muted-foreground">{m.household.invite.intro}</p>
        {overview.openInvites.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {overview.openInvites.map((invite) => (
              <InviteLink
                key={invite.code}
                url={`${origin}/invite/${invite.code}`}
                validUntil={date.format(invite.expiresAt)}
              />
            ))}
          </ul>
        ) : null}
        <form action={createInviteLink.bind(null, overview.id)}>
          <Button type="submit" variant="outline" className="h-11 w-full text-base">
            {m.household.invite.create}
          </Button>
        </form>
      </div>
    </section>
  );
}

/** The allergen summary of a baby, or a prompt to fill it in before the first plan. */
function BabyAllergens({ baby }: { baby: HouseholdOverview["babies"][number] }) {
  const href = `/babies/${baby.id}/allergens`;
  if (Object.keys(baby.allergens).length === 0) {
    return (
      <div className="flex flex-col gap-2 rounded-lg bg-amber-50 p-3 text-sm dark:bg-amber-950/40">
        <p>{m.allergens.missing(baby.name)}</p>
        <Link href={href} className={buttonVariants({ className: "h-10 text-base" })}>
          {m.allergens.fill}
        </Link>
      </div>
    );
  }
  const groups = ALLERGEN_STATUSES.map((status) => ({
    status,
    names: ALLERGENS.filter((a) => (baby.allergens[a] ?? "unknown") === status).map(
      (a) => m.labels.allergens[a],
    ),
  })).filter((group) => group.names.length > 0);
  return (
    <div className="flex flex-col gap-1 text-sm">
      {groups.map(({ status, names }) => (
        <p key={status}>
          <span className="text-muted-foreground">{m.allergens.summary[status]}:</span>{" "}
          {names.join(", ")}
        </p>
      ))}
      <Link href={href} className="self-start text-primary underline-offset-4 hover:underline">
        {m.allergens.edit}
      </Link>
    </div>
  );
}
