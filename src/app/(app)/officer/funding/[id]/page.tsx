import type { ReactNode } from "react";
import { decideFunding, reviewFundingReport } from "@/actions/funding";
import { DecisionForm } from "@/components/funding/decision-form";
import { FundingRecord } from "@/components/funding/funding-record";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ButtonLink, PageHeader, Section, StatusChip, WButton } from "@/components/workspace";
import { longDate, plural } from "@/lib/dates";
import { arrived, givenIn, halfLabel, officerStatus, reportIsLate, taken } from "@/lib/funding";
import { fundingList, fundingRecord } from "@/lib/funding-data";
import { usd } from "@/lib/money";
import { requireOfficerProfile } from "@/lib/officer";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Funding request - Officer console" };

export default async function OfficerFundingRequestPage({ params }: PageProps<"/officer/funding/[id]">) {
  const [officer, { id }] = await Promise.all([requireOfficerProfile(), params]);
  const [data, list, pots] = await Promise.all([fundingRecord(id), fundingList(), createClient().then((db) => db.from("funding_pots").select("half_year, amount"))]);
  const { request: r, lines, spending } = data;
  const pot = pots.data?.find((p) => p.half_year === r.half_year);
  const left = pot ? Number(pot.amount) - givenIn(list, r.half_year) : null;
  const day = new Date();
  day.setFullYear(day.getFullYear() - 1);
  const yearAgo = day.toISOString().slice(0, 10);
  const before = list.filter((x) => x.committee_id === r.committee_id && x.id !== r.id && x.approved !== null && x.programme_on >= yearAgo);
  const late = list.filter((x) => x.committee_id === r.committee_id && x.id !== r.id && reportIsLate(x));
  const own = officer.id === r.author_id || officer.id === r.sent_by;
  const name = (r.committees?.name ?? "the committee").replace(/ Student Committee$/, "");
  const got = arrived(r);
  const spent = spending.reduce((n, s) => n + s.amount, 0);
  const over = Math.max(0, Math.round((got - spent) * 100) / 100);
  const hidden = <><input type="hidden" name="requestId" value={id} /><input type="hidden" name="seen" value={r.updated_at} /></>;

  let next: ReactNode = null;
  if (own && ["sent", "question", "reported"].includes(r.status)) next = <Section id="next" title="Another officer decides" description="You wrote or sent this one yourself." ><p className="text-sm text-ink-2">Ask a colleague to open it.</p></Section>;
  else if (r.status === "sent" || r.status === "question")
    next = (
      <Section id="next" title={r.status === "question" ? "Waiting for their answer" : "Your decision"} description={r.status === "question" ? "You asked a question. You can add to it, or decide without waiting." : r.needed_by ? `They need an answer by ${longDate(r.needed_by)}.` : undefined}>
        {left === null ? <p role="note" className="rounded-control bg-warn-tint px-3 py-2.5 text-sm text-ink">{`Set the funds for ${halfLabel(r.half_year)} before you approve. `}<ButtonLink href={`/officer/funding?half=${r.half_year}`} size="sm" variant="secondary" className="mt-2">Set the funds</ButtonLink></p> : null}
        <DecisionForm key={r.updated_at} requestId={id} seen={r.updated_at} lines={lines} ownShare={r.own_share} asked={r.asked} left={left} half={halfLabel(r.half_year)} />
      </Section>
    );
  else if (r.status === "reported")
    next = (
      <Section id="next" title="Check the report" description={`${usd(spent)} spent of ${usd(got)} that arrived.${got < (r.approved ?? 0) ? ` ${usd(r.approved ?? 0)} was approved.` : ""}`}>
        <ActionForm action={reviewFundingReport} className="grid gap-3">
          {hidden}
          {over ? <Field id="returned" label="Sent back to IOU, USD" hint={`${usd(over)} was left over. What comes back can be given again.`} className="sm:max-w-72"><Input id="returned" name="returned" inputMode="decimal" autoComplete="off" defaultValue={over} /></Field> : null}
          <Field id="note" label="Note to the committee" hint="Needed if you send it back."><Textarea id="note" name="note" rows={2} maxLength={4000} /></Field>
          <div className="flex flex-wrap gap-2"><WButton type="submit" name="accept" value="yes">Accept the report</WButton><WButton type="submit" name="accept" value="no" variant="secondary">Ask for more</WButton></div>
        </ActionForm>
      </Section>
    );
  else if ((r.status === "approved" || r.status === "declined") && !own)
    next = (
      <Section id="next" title={r.status === "approved" ? "Approved" : "Declined"} description={r.status === "approved" ? "IOU sends the money outside SCOS. The committee confirms here when it arrives." : "The committee has been told why."}>
        <details className="text-sm text-ink-2"><summary className="cursor-pointer">Change this decision</summary><ActionForm action={decideFunding} className="mt-3 grid gap-3">{hidden}<Field id="note" label="Why?"><Textarea id="note" name="note" rows={2} required maxLength={4000} /></Field><WButton type="submit" name="to" value="reopen" variant="secondary" size="sm" className="justify-self-start">Open it again</WButton></ActionForm></details>
      </Section>
    );

  return (
    <>
      <PageHeader back={{ href: "/officer/funding", label: "Funding" }} title={r.title} description={`${name}. Prepared by ${r.author_name}.`} actions={<StatusChip {...(reportIsLate(r) ? { label: "Report late", tone: "neg" as const } : officerStatus(r.status))} />} />
      <FundingRecord
        data={data}
        officer
        me={officer.id}
        next={next}
        side={
          <Section id="background" title="Before you decide">
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2.5 text-sm">
              <dt className="text-ink-2">{`Left to give, ${halfLabel(r.half_year)}`}</dt><dd className="num text-right text-ink">{left === null ? "Not set" : usd(left)}</dd>
              <dt className="text-ink-2">{`${name} had in the past year`}</dt><dd className="num text-right text-ink">{usd(before.reduce((n, x) => n + taken(x), 0))}<span className="block text-xs text-ink-3">{plural(before.length, "programme")}</span></dd>
              <dt className="text-ink-2">Reports they still owe</dt><dd className={cn("text-right", late.length ? "text-neg" : "text-ink")}>{late.length ? plural(late.length, "late report") : "None"}</dd>
            </dl>
          </Section>
        }
      />
    </>
  );
}
