import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { addFundingFile, confirmFunding, sendBudget, sendFundingReport, withdrawBudget } from "@/actions/funding";
import { FundingRecord } from "@/components/funding/funding-record";
import { ActionForm } from "@/components/ui/action-form";
import { AttachFile } from "@/components/ui/attach-file";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ButtonLink, PageHeader, Section, StatusChip, WButton } from "@/components/workspace";
import { longDate, shortDate } from "@/lib/dates";
import { arrived, FUNDING_STATUS, reportDue, reportIsLate } from "@/lib/funding";
import { fundingRecord } from "@/lib/funding-data";
import { usd } from "@/lib/money";
import { requireFinanceProfile } from "@/lib/profile";

export const metadata = { title: "Funding request | SCOS" };

export default async function FundingRequestPage({ params }: PageProps<"/funding/[id]">) {
  const [profile, { id }] = await Promise.all([requireFinanceProfile(), params]);
  const data = await fundingRecord(id);
  const { request: r, lines, spending } = data;
  if (r.committee_id !== profile.committee_id) notFound();
  const admin = profile.role === "chair" || profile.role === "secretary";
  const today = new Date().toISOString().slice(0, 10);
  const hidden = <><input type="hidden" name="requestId" value={id} /><input type="hidden" name="seen" value={r.updated_at} /></>;
  const got = arrived(r);
  const toCome = r.received_amount === null ? 0 : Math.round(((r.approved ?? 0) - got) * 100) / 100;
  const spent = spending.reduce((n, s) => n + s.amount, 0);
  const firstLine = lines.find((l) => (l.approved ?? 0) > 0)?.id;

  let next: ReactNode = null;
  if (r.status === "draft")
    next = (
      <Section id="next" title={admin ? "Ready to send?" : "Ready for your chair"} description={admin ? "Once it is sent, the budget can only change if the officers ask." : "Your chair or secretary sends it to the officers. They can see it here."}>
        <div className="flex flex-wrap items-start gap-2">
          {admin ? <ActionForm action={sendBudget}>{hidden}<WButton type="submit">Send to the SC Officers</WButton></ActionForm> : null}
          <ButtonLink href={`/funding/${id}/edit`} variant="secondary">Change it</ButtonLink>
        </div>
        <details className="text-[0.8125rem] text-ink-2"><summary className="cursor-pointer">Delete this draft</summary><ActionForm action={withdrawBudget} className="mt-2">{hidden}<p className="mb-2">The draft and its files are removed for everyone.</p><WButton type="submit" size="sm" variant="danger">Delete the draft</WButton></ActionForm></details>
      </Section>
    );
  if (r.status === "question")
    next = (
      <Section id="next" title="The officers asked a question" description={admin ? "Read it below. Change the budget first if you need to, then answer." : "Help your chair or secretary answer it. You can change the budget."}>
        {admin ? (
          <ActionForm action={sendBudget} className="grid gap-3">
            {hidden}
            <Field id="message" label="Your answer"><Textarea id="message" name="message" rows={3} required maxLength={4000} /></Field>
            <div className="flex flex-wrap gap-2"><WButton type="submit">Send your answer</WButton><ButtonLink href={`/funding/${id}/edit`} variant="secondary">Change the budget</ButtonLink></div>
          </ActionForm>
        ) : <ButtonLink href={`/funding/${id}/edit`} variant="secondary" className="justify-self-start">Change the budget</ButtonLink>}
      </Section>
    );
  if (r.status === "sent" && admin)
    next = <Section id="next" title="With the SC Officers" description="You'll be told when they answer."><ActionForm action={withdrawBudget}>{hidden}<WButton type="submit" size="sm" variant="secondary">Take it back</WButton></ActionForm></Section>;
  if (r.status === "approved")
    next = (
      <Section id="next" title="Has the money arrived?" description={`IOU sends it outside SCOS. When it reaches you, confirm it here and it goes into your ledger.`}>
        <ActionForm action={confirmFunding} className="grid gap-3 sm:grid-cols-2">
          {hidden}
          <Field id="on" label="Day it arrived"><Input id="on" name="on" type="date" required max={today} defaultValue={today} /></Field>
          <Field id="amount" label="How much, USD" hint={`${usd(r.approved ?? 0)} was approved.`}><Input id="amount" name="amount" inputMode="decimal" autoComplete="off" required defaultValue={r.approved ?? undefined} /></Field>
          <WButton type="submit" className="justify-self-start">Yes, it arrived</WButton>
        </ActionForm>
      </Section>
    );
  if (r.status === "received") {
    const after = r.programme_on <= today;
    next = (
      <Section id="next" title={after ? "Tell the officers how it went" : "Spend it, line by line"} description={after ? `Your report is ${reportIsLate(r) ? "late. It was" : ""} due ${longDate(reportDue(r))}.` : "Add each payment to the ledger and pick its budget line. The report is due two weeks after the programme."} actions={<ButtonLink href={firstLine ? `/finance?line=${firstLine}#add-entry` : "/finance#add-entry"} size="sm" variant={spent && after ? "secondary" : "primary"}>Add spending</ButtonLink>}>
        <p className="text-sm text-ink-2"><span className="num text-ink">{usd(spent)}</span> spent so far. <span className="num text-ink">{usd(Math.max(0, got - spent))}</span> of IOU&apos;s money left.</p>
        {toCome > 0 ? (
          <details className="text-sm text-ink-2">
            <summary className="cursor-pointer">{`${usd(got)} arrived. ${usd(toCome)} of what was approved has not.`}</summary>
            <ActionForm action={confirmFunding} className="mt-3 grid gap-3 sm:grid-cols-2">
              {hidden}
              <Field id="more-on" label="Day more arrived"><Input id="more-on" name="on" type="date" required max={today} defaultValue={today} /></Field>
              <Field id="more" label="How much, USD"><Input id="more" name="amount" inputMode="decimal" autoComplete="off" required defaultValue={toCome} /></Field>
              <WButton type="submit" size="sm" variant="secondary" className="justify-self-start">Add it</WButton>
            </ActionForm>
          </details>
        ) : null}
        {after && spent ? (
          <ActionForm action={sendFundingReport} className="grid gap-3 border-t border-line pt-4">
            {hidden}
            <Field id="report" label="What happened?" hint="What you did, what came of it, and anything that cost more or less than planned."><Textarea id="report" name="report" rows={4} required minLength={10} maxLength={4000} defaultValue={r.report ?? ""} /></Field>
            <Field id="people" label="How many people came?" className="sm:max-w-48"><Input id="people" name="people" type="number" inputMode="numeric" min="0" step="1" defaultValue={r.report_people ?? undefined} /></Field>
            <WButton type="submit" className="justify-self-start">Send the report</WButton>
          </ActionForm>
        ) : after ? <p className="text-[0.8125rem] text-ink-3">Add what you spent first. The report opens after that.</p> : null}
      </Section>
    );
  }
  if (r.status === "declined" || r.status === "withdrawn" || r.status === "closed")
    next = <Section id="next" title={r.status === "closed" ? "Planning it again?" : "Try again?"} description="Start a new budget with the same lines. Nothing here changes."><ButtonLink href={`/funding/new?from=${id}`} size="sm" variant="secondary" className="justify-self-start">Use this budget again</ButtonLink></Section>;
  const canAdd = ["draft", "sent", "question", "approved", "received"].includes(r.status);
  return (
    <>
      <PageHeader back={{ href: "/funding", label: "Funding" }} title={r.title} description={`${shortDate(r.programme_on)}, ${r.place}. Prepared by ${r.author_id === profile.id ? "you" : r.author_name}.`} actions={<StatusChip {...(reportIsLate(r) ? { label: "Report late", tone: "neg" as const } : FUNDING_STATUS[r.status])} />} />
      <FundingRecord data={data} officer={false} me={profile.id} next={next} addFile={canAdd ? <AttachFile action={addFundingFile} name="requestId" value={id} label="Add a file" describe={`to ${r.title}`} /> : undefined} />
    </>
  );
}
