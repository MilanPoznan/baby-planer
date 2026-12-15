import { Suspense } from "react";
import { messages as m } from "@/i18n";
import { requireUser } from "@/server/auth";
import { AcceptForm } from "./accept-form";

export default function InvitePage({ params }: PageProps<"/invite/[code]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-muted-foreground">{m.app.name}</p>
        <h1 className="text-2xl font-semibold tracking-tight">{m.invite.title}</h1>
        <p className="text-muted-foreground">{m.invite.intro}</p>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">{m.common.loading}</p>}>
        <Invite params={params} />
      </Suspense>
      <p className="text-xs text-muted-foreground">{m.disclaimer.short}</p>
    </main>
  );
}

async function Invite({ params }: Pick<PageProps<"/invite/[code]">, "params">) {
  const { code } = await params;
  await requireUser(`/invite/${code}`);
  return <AcceptForm code={code} />;
}
