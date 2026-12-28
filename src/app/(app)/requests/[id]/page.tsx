import { replyIssue, withdrawRequest } from "@/actions/requests";
import { Conversation } from "@/components/requests/conversation";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Section, StatusChip, WButton } from "@/components/workspace";
import { longDate } from "@/lib/dates";
import { loadIssue } from "@/lib/issue-data";
import { requireProfile } from "@/lib/profile";
import { REQUEST_STATUS } from "@/lib/requests";

export const metadata = { title: "Student's issue | SCOS" };

export default async function IssuePage({ params }: PageProps<"/requests/[id]">) {
  const [profile, { id }] = await Promise.all([requireProfile(), params]);
  const { issue: r, messages } = await loadIssue(id);
  const mine = r.author_id === profile.id;
  const open = r.status !== "withdrawn";
  return (
    <>
      <PageHeader back={{ href: "/requests", label: "Ask the officers" }} title={r.title} description={`Sent by ${mine ? "you" : r.author_name} on ${longDate(r.created_at)}. Only ${mine ? "you" : r.author_name}, the chair and secretary, and the officers can read it.`} actions={<>{r.urgent ? <StatusChip label="Urgent" tone="neg" /> : null}<StatusChip {...REQUEST_STATUS[r.status]} /></>} />
      <Section id="conversation" title="Conversation">
        <p className="max-w-[72ch] rounded-control bg-surface-2 px-3.5 py-3 text-[0.9375rem] break-words whitespace-pre-wrap text-ink">{r.details}</p>
        <Conversation messages={messages} officer={false} me={profile.id} />
        {!messages.length && open ? <p className="text-[0.8125rem] text-ink-3">No officer has replied yet. You&apos;ll be told when one does.</p> : null}
        {open ? (
          <ActionForm action={replyIssue} className="grid max-w-2xl gap-3 border-t border-line pt-4">
            <input type="hidden" name="requestId" value={id} />
            <Field id="body" label={r.status === "solved" ? "Not solved after all? Say what is still wrong" : r.status === "waiting" ? "Your answer" : "Add something"}><Textarea id="body" name="body" rows={3} maxLength={4000} /></Field>
            <div className="flex flex-wrap gap-2">
              <WButton type="submit" name="to" value="">Send</WButton>
              {r.status !== "solved" ? <WButton type="submit" name="to" value="solved" variant="secondary">It&apos;s solved</WButton> : null}
            </div>
          </ActionForm>
        ) : null}
      </Section>
      {mine && ["open", "looking", "waiting"].includes(r.status) ? <ActionForm action={withdrawRequest} className="mt-3 px-1"><input type="hidden" name="requestId" value={id} /><WButton type="submit" size="sm" variant="quiet">Take it back</WButton></ActionForm> : null}
    </>
  );
}
