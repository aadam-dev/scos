import { ChevronRight, HandCoins, MessageSquareText } from "lucide-react";
import Link from "@/components/workspace/link";
import { withdrawRequest } from "@/actions/requests";
import { RequestForm } from "@/components/requests/request-form";
import { ActionForm } from "@/components/ui/action-form";
import { EmptyState, PageHeader, Section, StatusChip, TwoColumn, WButton } from "@/components/workspace";
import { shortDate } from "@/lib/dates";
import { requireProfile } from "@/lib/profile";
import { money, REQUEST_COLUMNS, REQUEST_KINDS, REQUEST_STATUS, type OfficerRequest, type RequestKind } from "@/lib/requests";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Ask the officers | SCOS" };

export default async function RequestsPage() {
  const profile = await requireProfile();
  const { data, error } = await (await createClient()).from("officer_requests").select(REQUEST_COLUMNS).eq("committee_id", profile.committee_id).order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error("The requests could not be read.");
  const list = data as unknown as OfficerRequest[];
  const admin = profile.role === "chair" || profile.role === "secretary";
  const kinds: RequestKind[] = admin ? ["speaker", "issue", "idea"] : ["issue", "idea"];
  const seesMoney = admin || profile.position === "treasurer";
  return (
    <>
      <PageHeader title="Ask the officers" description={admin ? "Get a speaker approved, pass on a student's issue, or share an idea." : "Pass on a student's issue or share an idea. Your chair or secretary asks for speakers."} />
      <TwoColumn
        main={
          <Section id="new" title="New request">
            {seesMoney ? (
              <Link href="/funding/new" className="press flex items-center gap-3 rounded-control bg-brand-tint px-3.5 py-3 text-sm text-ink">
                <HandCoins className="size-4 shrink-0 text-brand" aria-hidden /><span className="flex-1"><span className="font-medium">Need money for a programme?</span> Draw up a budget instead.</span><ChevronRight className="size-4 text-ink-3" aria-hidden />
              </Link>
            ) : null}
            <RequestForm kinds={kinds} />
          </Section>
        }
        side={
          <Section id="sent" title={admin ? "From your committee" : "What you sent"}>
            {list.length ? (
              <ul className="divide-y divide-line">
                {list.map((r) => (
                  <li key={r.id} className="grid gap-1.5 py-3.5 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">{r.kind === "issue" ? <Link href={`/requests/${r.id}`} className="min-w-0 font-medium break-words text-ink underline decoration-line-strong underline-offset-4 hover:decoration-brand">{r.title}</Link> : <span className="min-w-0 font-medium break-words text-ink">{r.title}</span>}<StatusChip {...REQUEST_STATUS[r.status]} /></div>
                    <p className="text-[0.8125rem] text-ink-3">{[REQUEST_KINDS[r.kind].label, money(r), r.author_id === profile.id ? "you" : r.author_name, shortDate(r.created_at)].filter(Boolean).join(" · ")}</p>
                    {r.reply ? <p className="rounded-control bg-surface-2 px-3 py-2 text-[0.875rem] whitespace-pre-wrap text-ink-2">{r.reply}</p> : null}
                    {r.status === "open" && r.author_id === profile.id && r.kind !== "issue" ? <ActionForm action={withdrawRequest}><input type="hidden" name="requestId" value={r.id} /><WButton type="submit" size="sm" variant="quiet" aria-label={`Take back ${r.title}`}>Take back</WButton></ActionForm> : null}
                  </li>
                ))}
              </ul>
            ) : <EmptyState icon={<MessageSquareText />} title="Nothing sent yet">The officers&apos; answers appear here.</EmptyState>}
          </Section>
        }
      />
    </>
  );
}
