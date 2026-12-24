import Link from "next/link";
import { addDays, type LocalDate } from "@/domain/dates";
import { messages as m } from "@/i18n";
import { formatShortDate } from "@/i18n/format";
import { cn } from "@/lib/utils";

/** "This week" / "next week" links for a week screen (plan, shopping list). */
export function WeekTabs({
  basePath,
  thisWeek,
  current,
}: {
  basePath: string;
  thisWeek: LocalDate;
  current: LocalDate;
}) {
  const weeks = [
    { label: m.plan.thisWeek, start: thisWeek },
    { label: m.plan.nextWeek, start: addDays(thisWeek, 7) },
  ];
  const range = (start: LocalDate) =>
    `${formatShortDate(start)} – ${formatShortDate(addDays(start, 6))}`;
  return (
    <nav className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        {weeks.map(({ label, start }) => (
          <Link
            key={start}
            href={`${basePath}?week=${start}`}
            aria-current={start === current ? "page" : undefined}
            className={cn(
              "flex min-h-11 flex-col items-center justify-center rounded-lg border px-2 py-1.5 text-sm",
              start === current && "border-primary bg-primary/10 font-medium",
            )}
          >
            <span>{label}</span>
            <span className="text-xs text-muted-foreground">{range(start)}</span>
          </Link>
        ))}
      </div>
      {weeks.some((w) => w.start === current) ? null : (
        <p className="text-sm text-muted-foreground">{range(current)}</p>
      )}
    </nav>
  );
}
