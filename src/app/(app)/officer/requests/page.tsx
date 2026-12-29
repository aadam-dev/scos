import { Inbox } from "lucide-react";
import Link from "@/components/workspace/link";
import { answerRequest } from "@/actions/requests";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { DataList, DataRow, EmptyState, PageHeader, Section, Segmented, StatusChip, WButton } from "@/components/workspace";
import { plural, shortDate, whenText } from "@/lib/dates";
import { requireOfficerProfile } from "@/lib/officer";
import { byNeed, isDecision, isOverdue, money, officerStage, REQUEST_COLUMNS, REQUEST_KINDS, REQUEST_STATUS, type OfficerRequest } from "@/lib/requests";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Requests - Officer console" };

export default async function OfficerRequestsPage({ searchParams }: PageProps<"/officer/requests">) {
  const [officer, params] = await Promise.all([requireOfficerProfile(), searchParams]);
  const done = params.show === "answered";
  const db = await createClient();
  let query = db.from("officer_requests").select(`${REQUEST_COLUMNS}, committees(name), owner:profiles!officer_requests_owner_id_fkey(full_name)`).limit(200);
  query = done ? query.in("status", ["approved", "declined", "answered", "solved"]).order("decided_at", { ascending: false }) : query.in("status", ["open", "looking", "waiting"]).order("created_at");
  const { data, error } = await query;
  if (error) throw new Error("The requests could not be read.");
  const everything = data as unknown as (OfficerRequest & { committees: { name: string } | null; owner: { full_name: string } | null })[];
  const issues = done ? [] : byNeed(everything.filter((r) => r.kind === "issue"));
  const list = done ? everything : everything.filter((r) => r.kind !== "issue");
  const isOfficer = officer.platform_role === "officer";
  return (
    <>
      <PageHeader title="Requests" description="Students' issues, speakers to approve and ideas, from every committee." actions={<Segmented label="Show" items={[{ href: "/officer/requests", label: "Open", current: !done }, { href: "/officer/requests?show=answered", label: "Answered", current: done }]} />} />
      {!done ? (
        <Section id="issues" title="Students' issues" description={issues.length ? "Urgent and unanswered ones first" : undefined}>
          {issues.length ? (
            <DataList label="Students' issues">
              {issues.map((r) => <DataRow key={r.id} id={r.id} href={`/officer/requests/${r.id}`} title={r.title} meta={[r.committees?.name, whenText(r.created_at), r.owner ? `with ${r.owner_id === officer.id ? "you" : r.owner.full_name}` : null]} status={<>{r.urgent ? <StatusChip label="Urgent" tone="neg" /> : isOverdue(r) ? <StatusChip label="No reply yet" tone="neg" /> : null}<StatusChip {...officerStage(r.status)} /></>} />)}
            </DataList>
          ) : <EmptyState icon={<Inbox />} title="No open issues">New ones appear here, and you are told about each one.</EmptyState>}
        </Section>
      ) : null}
      <Section id="list" title={done ? "Answered" : "Speakers and ideas"} description={done ? undefined : `${plural(list.length, "request")}, oldest first`}>
        {list.length ? (
          <ul className="divide-y divide-line">
            {list.map((r) => (
              <li key={r.id} className="grid gap-2 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="min-w-0 font-medium break-words text-ink">{r.kind === "issue" ? <Link href={`/officer/requests/${r.id}`} className="underline decoration-line-strong underline-offset-4 hover:decoration-brand">{r.title}</Link> : r.title}</h3>
                  <StatusChip label={done ? REQUEST_STATUS[r.status].label : REQUEST_KINDS[r.kind].label} tone={done ? REQUEST_STATUS[r.status].tone : "brand"} />
                </div>
                <p className="text-[0.8125rem] text-ink-3">{[r.committees?.name, r.author_name, shortDate(r.created_at), r.needed_by ? `needed by ${shortDate(r.needed_by)}` : null].filter(Boolean).join(" · ")}</p>
                {r.amount ? <p className="num text-[1.25rem] text-ink">{money(r)}</p> : null}
                <p className="max-w-[72ch] text-[0.9375rem] whitespace-pre-wrap text-ink-2">{r.details}</p>
                {r.reply ? <p className="max-w-[72ch] rounded-control bg-surface-2 px-3 py-2 text-[0.875rem] whitespace-pre-wrap text-ink-2">{r.reply}</p> : null}
                {r.status === "open" && isOfficer && r.author_id !== officer.id ? (
                  <ActionForm action={answerRequest} className="grid max-w-2xl gap-3">
                    <input type="hidden" name="requestId" value={r.id} />
                    <Field id={`reply-${r.id}`} label="Your reply" hint={isDecision(r.kind) ? "Needed if you decline." : undefined}><Textarea id={`reply-${r.id}`} name="reply" rows={2} maxLength={2000} /></Field>
                    <div className="flex flex-wrap gap-2">
                      {isDecision(r.kind) ? (
                        <><WButton type="submit" name="status" value="approved">Approve</WButton><WButton type="submit" name="status" value="declined" variant="secondary">Decline</WButton></>
                      ) : <WButton type="submit" name="status" value="answered">Send reply</WButton>}
                    </div>
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={<Inbox />} title={done ? "Nothing answered yet" : "Nobody is waiting"}>{done ? "Requests move here once they have an answer." : "New requests appear here, and you are told about each one."}</EmptyState>}
      </Section>
    </>
  );
}
