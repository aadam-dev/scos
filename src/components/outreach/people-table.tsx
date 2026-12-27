import { DataTable, StatusChip } from "@/components/workspace";
import { daysTo, shortDate } from "@/lib/dates";
import { OPEN_STATUSES, PERSON_KINDS, PERSON_STATUS, type PersonMet } from "@/lib/outreach";
import { cn } from "@/lib/utils";

/** The sheet of people met, one row each. A row opens the person. */
export function PeopleTable({ people, names, visits, caption }: { people: PersonMet[]; names: Map<string, string>; visits?: Map<string, string>; caption: string }) {
  return (
    <DataTable
      caption={caption}
      minWidth="52rem"
      columns={[
        { label: "Name" },
        { label: "Contact" },
        { label: "Interested in", hideBelow: "lg" },
        ...(visits ? [{ label: "Met at", hideBelow: "md" as const }] : []),
        { label: "Status" },
        { label: "Next step" },
        { label: "Following up", hideBelow: "md" as const },
      ]}
      rows={people.map((p) => {
        const open = OPEN_STATUSES.includes(p.status);
        const left = p.next_on && open ? daysTo(p.next_on) : null;
        return {
          key: p.id,
          href: `/visits/people/${p.id}`,
          tone: p.status === "closed" ? ("muted" as const) : undefined,
          cells: [
            <span key="n" dir="auto">
              {p.full_name}
              <span className="block text-xs font-normal text-ink-3">
                {PERSON_KINDS[p.kind]}
                {p.under_18 ? ", under 18" : ""}
              </span>
            </span>,
            <span key="c" className={p.phone ? "num whitespace-nowrap" : "break-all"}>{p.phone ?? p.email}</span>,
            p.interest ?? "",
            ...(visits ? [visits.get(p.visit_id) ?? ""] : []),
            <StatusChip key="s" tone={PERSON_STATUS[p.status].tone} label={PERSON_STATUS[p.status].label} />,
            left === null ? (open ? "No date" : "") : <span key="d" className={cn("num whitespace-nowrap", left < 0 && "text-neg", left === 0 && "text-warn")}>{left < 0 ? `Overdue, ${shortDate(p.next_on!)}` : left === 0 ? "Today" : shortDate(p.next_on!)}</span>,
            (p.assigned_to && names.get(p.assigned_to)) || "Nobody yet",
          ],
        };
      })}
    />
  );
}
