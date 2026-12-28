import { replyIssue, takeIssue } from "@/actions/requests";
import { Conversation } from "@/components/requests/conversation";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Section, StatusChip, TwoColumn, WButton } from "@/components/workspace";
import { longDate, shortDate } from "@/lib/dates";
import { loadIssue } from "@/lib/issue-data";
import { requireOfficerProfile } from "@/lib/officer";
import { officerStage } from "@/lib/requests";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Student's issue - Officer console" };

export default async function OfficerIssuePage({ params }: PageProps<"/officer/requests/[id]">) {
  const [officer, { id }] = await Promise.all([requireOfficerProfile(), params]);
  const [{ issue: r, messages }, officers] = await Promise.all([loadIssue(id), createClient().then((db) => db.from("profiles").select("id, full_name").eq("platform_role", "officer").eq("membership_status", "active").order("full_name"))]);
  const mine = r.author_id === officer.id;
  const people = (officers.data ?? []).filter((o) => o.id !== r.author_id);
  const owner = people.find((o) => o.id === r.owner_id);
  const closed = r.status === "solved" || r.status === "withdrawn";
  return (
    <>
      <PageHeader back={{ href: "/officer/requests", label: "Requests" }} title={r.title} description={`${r.committees?.name ?? "A committee"}. Sent by ${r.author_name} on ${longDate(r.created_at)}.`} actions={<>{r.urgent ? <StatusChip label="Urgent" tone="neg" /> : null}<StatusChip {...officerStage(r.status)} /></>} />
      <TwoColumn
        main={
          <Section id="conversation" title="Conversation">
            <p className="max-w-[72ch] rounded-control bg-surface-2 px-3.5 py-3 text-[0.9375rem] break-words whitespace-pre-wrap text-ink">{r.details}</p>
            <Conversation messages={messages} officer={!mine} me={officer.id} />
            {mine ? <p className="text-sm text-ink-2">You sent this one, so another officer has to answer it.</p> : r.status !== "withdrawn" ? (
              <ActionForm action={replyIssue} className="grid gap-3 border-t border-line pt-4">
                <input type="hidden" name="requestId" value={id} />
                <Field id="body" label="Your reply" hint={`${r.author_name}, the chair and the secretary can read it.`}><Textarea id="body" name="body" rows={4} required maxLength={4000} /></Field>
                <div className="flex flex-wrap gap-2">
                  <WButton type="submit" name="to" value="looking">Reply</WButton>
                  <WButton type="submit" name="to" value="waiting" variant="secondary">Reply and wait for them</WButton>
                  <WButton type="submit" name="to" value="solved" variant="secondary">Reply and mark as solved</WButton>
                </div>
              </ActionForm>
            ) : null}
          </Section>
        }
        side={
          <Section id="owner" title="Who has it">
            <p className="text-sm text-ink">{owner ? (owner.id === officer.id ? "You" : owner.full_name) : closed ? "Nobody" : "Nobody yet"}</p>
            {r.first_reply_at ? <p className="text-[0.8125rem] text-ink-3">First reply {shortDate(r.first_reply_at)}</p> : null}
            {!closed && !mine ? (
              <>
                {r.owner_id !== officer.id ? <ActionForm action={takeIssue}><input type="hidden" name="requestId" value={id} /><WButton type="submit" size="sm">I&apos;ll take it</WButton></ActionForm> : null}
                {people.some((o) => o.id !== r.owner_id && o.id !== officer.id) ? (
                  <ActionForm action={takeIssue} className="grid gap-2 border-t border-line pt-4">
                    <input type="hidden" name="requestId" value={id} />
                    <Field id="owner-pick" label="Give it to another officer"><Select id="owner-pick" name="owner" required defaultValue=""><option value="" disabled>Pick someone</option>{people.filter((o) => o.id !== r.owner_id && o.id !== officer.id).map((o) => <option key={o.id} value={o.id}>{o.full_name}</option>)}</Select></Field>
                    <WButton type="submit" size="sm" variant="secondary" className="justify-self-start">Give it to them</WButton>
                  </ActionForm>
                ) : null}
              </>
            ) : null}
          </Section>
        }
      />
    </>
  );
}
