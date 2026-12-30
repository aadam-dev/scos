"use client";

import { ArrowRight, Award, Download } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import { Textarea } from "@/components/ui/textarea";
import { WButton } from "@/components/workspace/button";
import { STANDING_RULES } from "@/lib/standing";
import { PART_RULES } from "@/lib/taking-part";
import { exercise, Spot } from "./engine";
import { Choices, Facts, SampleFile, Sheet, Suggest } from "./parts";

// ── Which committees need a word ─────────────────────────────────────────────

const COMMITTEES = [
  { name: "Cairo", tone: "neg", status: "Gone quiet", members: 9, hours: 11, reasons: ["No meeting for 52 days", "No service logged for 49 days"] },
  { name: "Dakar", tone: "warn", status: "Needs a word", members: 12, hours: 38, reasons: ["Attendance 54%", "Evidence on 61% of logs"] },
  { name: "Accra", tone: "pos", status: "Going well", members: 14, hours: 126, reasons: [] },
  { name: "Nairobi", tone: "pos", status: "Going well", members: 17, hours: 141, reasons: [] },
] as const;

const compare = exercise<{ help: boolean; open: string | null; rules: boolean }>({
  screen: "Committees",
  initial: () => ({ help: false, open: null, rules: false }),
  steps: [
    { key: "help", say: "Show only the committees that need help.", done: (s) => s.help, auto: (s) => ({ ...s, help: true }) },
    { key: "open", say: "Open Cairo to see why.", done: (s) => s.open === "Cairo", auto: (s) => ({ ...s, open: "Cairo" }) },
    { key: "rules", say: "See the rules every committee is measured by.", done: (s) => s.rules, auto: (s) => ({ ...s, rules: true }) },
  ],
  Screen: ({ s, set }) => (
    <Sheet
      title="Committees compared"
      actions={
        <Spot name="help">
          <WButton type="button" size="sm" variant={s.help ? "primary" : "secondary"} aria-pressed={s.help} onClick={() => set({ help: !s.help })}>Needs help</WButton>
        </Spot>
      }
    >
      <ul className="divide-y divide-line">
        {COMMITTEES.filter((c) => !s.help || c.tone !== "pos").map((c) => {
          const button = (
            <button type="button" aria-expanded={s.open === c.name} onClick={() => set({ open: s.open === c.name ? null : c.name })} className="press flex min-h-12 w-full flex-wrap items-center justify-between gap-2 rounded-[12px] px-1 py-2 text-left">
              <span><span className="block font-medium text-ink">{c.name}</span><span className="num block text-xs text-ink-3">{c.members} members · {c.hours} h this semester</span></span>
              <StatusChip label={c.status} tone={c.tone} />
            </button>
          );
          return (
            <li key={c.name} className="py-1">
              {c.name === "Cairo" ? <Spot name="open">{button}</Spot> : button}
              {s.open === c.name ? <p className="step-in px-1 pb-3 text-sm text-ink-2">{c.reasons.length ? `${c.reasons.join(". ")}.` : "Every rule is met."}</p> : null}
            </li>
          );
        })}
      </ul>
      <Spot name="rules">
        <WButton type="button" variant="secondary" aria-expanded={s.rules} onClick={() => set({ rules: !s.rules })}>How is this worked out?</WButton>
        {s.rules ? <ul className="step-in mt-3 list-disc space-y-1 pl-5 text-sm text-ink-2">{STANDING_RULES.map((r) => <li key={r}>{r}</li>)}</ul> : null}
      </Spot>
    </Sheet>
  ),
});

// ── Who is falling away ──────────────────────────────────────────────────────

const FALLING = [
  { name: "Dhaka", falling: "1 fallen away", members: 5 },
  { name: "Jakarta", falling: "3 slipping", members: 9 },
  { name: "Accra", falling: "2 slipping", members: 15 },
  { name: "Lagos", falling: null, members: 12 },
] as const;

const falling = exercise<{ open: string | null; rules: boolean; talk: boolean }>({
  screen: "Committees",
  initial: () => ({ open: null, rules: false, talk: false }),
  steps: [
    { key: "open", say: "One member in Dhaka has fallen away. Open Dhaka to see who.", done: (s) => s.open === "Dhaka", auto: (s) => ({ ...s, open: "Dhaka" }) },
    { key: "rules", say: "Check the rule. It is the same for every member of every committee.", done: (s) => s.rules, auto: (s) => ({ ...s, rules: true }) },
    { key: "talk", say: "See who to talk to in Dhaka.", done: (s) => s.talk, auto: (s) => ({ ...s, talk: true }) },
  ],
  Screen: ({ s, set }) => (
    <Sheet title="Members falling away">
      <ul className="divide-y divide-line">
        {FALLING.map((c) => {
          const button = (
            <button type="button" aria-expanded={s.open === c.name} onClick={() => set({ open: s.open === c.name ? null : c.name })} className="press flex min-h-12 w-full flex-wrap items-center justify-between gap-2 rounded-[12px] px-1 py-2 text-left">
              <span><span className="block font-medium text-ink">{c.name}</span><span className="num block text-xs text-ink-3">{c.members} members</span></span>
              <span className={c.falling ? "text-sm text-ink" : "text-sm text-ink-3"}>{c.falling ?? "Nobody"}</span>
            </button>
          );
          return (
            <li key={c.name} className="py-1">
              {c.name === "Dhaka" ? <Spot name="open">{button}</Spot> : button}
              {s.open === c.name ? (
                c.name === "Dhaka" ? (
                  <div className="step-in grid gap-3 px-1 pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm text-ink-2"><span className="block font-medium text-ink">Halima Osei</span>Missed the last 3 meetings. No service for 66 days.</p>
                      <StatusChip label="Fallen away" tone="neg" />
                    </div>
                    <Spot name="talk">
                      <WButton type="button" size="sm" variant="secondary" aria-expanded={s.talk} onClick={() => set({ talk: !s.talk })}>Who to talk to</WButton>
                      {s.talk ? <p className="step-in mt-2.5 text-sm text-ink-2"><span className="font-medium text-ink">Rukaya Ansah</span>, chair. Her email is here, and her phone number if she gave one.</p> : null}
                    </Spot>
                  </div>
                ) : <p className="step-in px-1 pb-3 text-sm text-ink-2">{c.falling ? "Their names and the reasons show here, as they do for Dhaka." : "Everyone has been to a recent meeting or done some service."}</p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <Spot name="rules">
        <WButton type="button" variant="secondary" aria-expanded={s.rules} onClick={() => set({ rules: !s.rules })}>How is this worked out?</WButton>
        {s.rules ? <dl className="step-in mt-3 grid gap-2 text-sm">{PART_RULES.map((r) => <div key={r.label}><dt className="font-medium text-ink">{r.label}</dt><dd className="text-ink-2">{r.text}</dd></div>)}</dl> : null}
      </Spot>
    </Sheet>
  ),
});

// ── Return a report ──────────────────────────────────────────────────────────

const giveBack = exercise<{ open: boolean; note: string; noteDone: boolean; returned: boolean }>({
  screen: "Awareness Month reports",
  initial: () => ({ open: false, note: "", noteDone: false, returned: false }),
  steps: [
    { key: "open", say: "Open the Lagos report, which is waiting for you.", done: (s) => s.open, auto: (s) => ({ ...s, open: true }) },
    { key: "note", say: "It doesn't say how many people were reached. Write a short note.", done: (s) => s.noteDone, auto: (s) => ({ ...s, note: "Please add how many people each activity reached.", noteDone: true }) },
    { key: "return", say: "Return it with your note.", done: (s) => s.returned, auto: (s) => ({ ...s, returned: true }) },
  ],
  remember: (s) => ({ returned: s.note }),
  Screen: ({ s, set }) => (
    <Sheet title="Lagos" actions={<StatusChip label={s.returned ? "Returned" : "Waiting for review"} tone={s.returned ? "neg" : "warn"} />}>
      {!s.open ? (
        <Spot name="open" className="w-fit"><WButton type="button" size="lg" variant="secondary" onClick={() => set({ open: true })}>Read the report <ArrowRight aria-hidden /></WButton></Spot>
      ) : (
        <div className="step-in grid gap-4">
          <Facts items={[["Activities", "Two masjid booths, one radio talk, one campus stall"], ["Members taking part", "16 of 21"], ["People reached", <span key="r" className="text-neg">Not given</span>], ["Evidence", "9 photos with captions"]]} />
          {s.returned ? (
            <Alert variant="warning"><span className="font-medium">Your note:</span> {s.note}</Alert>
          ) : (
            <>
              <Spot name="note">
                <Field id="demo-return" label="Note to the committee">
                  <Textarea id="demo-return" rows={2} maxLength={300} value={s.note} onChange={(e) => set({ note: e.target.value, noteDone: s.noteDone && e.target.value.trim().length > 4 })} onBlur={() => set({ noteDone: s.note.trim().length > 4 })} />
                  <Suggest label="Example" items={["Please add how many people each activity reached."]} onPick={(note) => set({ note, noteDone: true })} />
                </Field>
              </Spot>
              <div className="flex flex-wrap gap-2">
                <Spot name="return"><WButton type="button" size="lg" disabled={s.note.trim().length < 5} onClick={() => set({ noteDone: true, returned: true })}>Return with this note</WButton></Spot>
              </div>
            </>
          )}
        </div>
      )}
    </Sheet>
  ),
});

// ── Agree the ranking ────────────────────────────────────────────────────────

const ranking = exercise<{ closed: boolean; first: "Accra" | "Nairobi" | null; honour: string; published: boolean }>({
  screen: "Judging",
  initial: () => ({ closed: false, first: null, honour: "", published: false }),
  steps: [
    { key: "close", say: "All the judges have finished. Close judging to see the ranking.", done: (s) => s.closed, auto: (s) => ({ ...s, closed: true }) },
    { key: "tie", say: "Two committees are exactly level. Agree in the meeting who comes first.", done: (s) => s.first !== null, auto: (s) => ({ ...s, first: "Accra" }) },
    { key: "honour", say: "Give an honourable mention to a committee outside the top places.", done: (s) => s.honour !== "", auto: (s) => ({ ...s, honour: "Dhaka" }) },
    { key: "publish", say: "Publish the results.", done: (s) => s.published, auto: (s) => ({ ...s, published: true }) },
  ],
  Screen: ({ s, set }) => {
    if (!s.closed)
      return (
        <Sheet title="Spring Awareness Month" actions={<StatusChip label="Scoring" tone="brand" />}>
          <Facts items={[["Reports", "12"], ["Judges", "4 of 4 finished"], ["Scores", "Hidden until judging closes"]]} />
          <Spot name="close" className="w-fit"><WButton type="button" size="lg" onClick={() => set({ closed: true })}>Close judging and see the ranking</WButton></Spot>
        </Sheet>
      );
    const second = s.first === "Nairobi" ? "Accra" : "Nairobi";
    const rows = [
      { place: s.first ? "1" : "=1", name: s.first ?? "Accra", mark: "26.5" },
      { place: s.first ? "2" : "=1", name: s.first ? second : "Nairobi", mark: "26.5" },
      { place: "3", name: "Lagos", mark: "24.8" },
      { place: "4", name: "Jakarta", mark: "23.3" },
    ];
    return (
      <Sheet title={s.published ? "Results" : "The ranking"} actions={<StatusChip label={s.published ? "Published" : "Only officers can see this"} tone={s.published ? "pos" : "neutral"} />}>
        <Spot name="tie" className="grid gap-3">
          <ol className="step-in divide-y divide-line">
            {rows.map((r) => (
              <li key={r.name} className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-2 py-2.5">
                <span className="num text-xl font-light">{r.place}</span>
                <span className="font-medium text-ink">{r.name}</span>
                <span className="num">{r.mark}<span className="text-xs text-ink-3"> / 30</span></span>
              </li>
            ))}
            <li className="py-2.5 text-xs text-ink-3">Six more in the top 10, and two below it</li>
          </ol>
          {s.published ? null : <Choices name="demo-tie" legend="Accra and Nairobi are level. Who comes first?" value={s.first} options={[{ value: "Accra", label: "Accra" }, { value: "Nairobi", label: "Nairobi" }]} onPick={(first) => set({ first })} />}
        </Spot>
        {s.published ? (
          <p className="flex items-center gap-2 text-sm"><Award className="size-4 text-brass" aria-hidden /> Honourable mention: {s.honour}</p>
        ) : (
          <>
            <Spot name="honour">
              <Field id="demo-honour" label="Honourable mention">
                <Select id="demo-honour" value={s.honour} onChange={(e) => set({ honour: e.target.value })}>
                  <option value="">Choose a committee</option>
                  <option value="Dhaka">Dhaka, 11th</option>
                  <option value="Dakar">Dakar, 12th</option>
                </Select>
              </Field>
            </Spot>
            <Spot name="publish" className="w-fit"><WButton type="button" size="lg" disabled={!s.first || !s.honour} onClick={() => set({ published: true })}>Publish results</WButton></Spot>
          </>
        )}
      </Sheet>
    );
  },
});

// ── The audit trail ──────────────────────────────────────────────────────────

const ENTRIES = [
  { id: "hours", area: "Logbook", where: "Accra", who: "Amina Mensah", did: "changed a log", when: "Tuesday, 14:02", from: "2 hours", to: "3 hours" },
  { id: "money", area: "Finance", where: "Accra", who: "Fatima Diallo", did: "recorded an expense", when: "Tuesday, 11:40", from: null, to: "USD 45.00, printing" },
  { id: "meeting", area: "Meetings", where: "Lagos", who: "Musa Bello", did: "moved a meeting", when: "Monday, 18:15", from: "Thursday", to: "Saturday" },
];

const audit = exercise<{ where: string; open: string | null }>({
  screen: "Audit trail",
  initial: () => ({ where: "", open: null }),
  steps: [
    { key: "where", say: "A member asks why their hours changed. Show only Accra.", done: (s) => s.where === "Accra", auto: (s) => ({ ...s, where: "Accra" }) },
    { key: "hours", say: "Open the change to Amina's log.", done: (s) => s.open === "hours", auto: (s) => ({ ...s, open: "hours" }) },
  ],
  Screen: ({ s, set }) => (
    <Sheet title="Every recorded change">
      <Spot name="where">
        <Field id="demo-where" label="Committee">
          <Select id="demo-where" value={s.where} onChange={(e) => set({ where: e.target.value })}>
            <option value="">All committees</option>
            <option>Accra</option>
            <option>Lagos</option>
          </Select>
        </Field>
      </Spot>
      <ul className="divide-y divide-line">
        {ENTRIES.filter((e) => !s.where || e.where === s.where).map((e) => {
          const button = (
            <button type="button" aria-expanded={s.open === e.id} onClick={() => set({ open: s.open === e.id ? null : e.id })} className="press flex min-h-12 w-full flex-wrap items-center justify-between gap-2 rounded-[12px] px-1 py-2 text-left text-sm">
              <span><span className="font-medium text-ink">{e.who}</span> {e.did}</span>
              <span className="num text-xs text-ink-3">{e.where} · {e.when}</span>
            </button>
          );
          return (
            <li key={e.id} className="py-1">
              {e.id === "hours" ? <Spot name="hours">{button}</Spot> : button}
              {s.open === e.id ? (
                <p className="step-in flex flex-wrap items-center gap-2 px-1 pb-3 text-sm">
                  {e.from ? <><span className="rounded-full bg-neg-soft px-2.5 py-0.5">{e.from}</span><ArrowRight className="size-3.5 text-ink-3" aria-label="became" /></> : null}
                  <span className="rounded-full bg-pos-soft px-2.5 py-0.5">{e.to}</span>
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Sheet>
  ),
});

// ── The report pack ──────────────────────────────────────────────────────────

const pack = exercise<{ period: string | null; made: string | null }>({
  screen: "Report pack",
  initial: () => ({ period: null, made: null }),
  steps: [
    { key: "period", say: "Choose the semester.", done: (s) => s.period !== null, auto: (s) => ({ ...s, period: "spring" }) },
    { key: "made", say: "Download it as a PDF or for Excel.", done: (s) => s.made !== null, auto: (s) => ({ ...s, made: "pdf" }) },
  ],
  Screen: ({ s, set }) => (
    <Sheet title="The whole programme, one semester">
      <Spot name="period">
        <Choices name="demo-period" legend="Semester" value={s.period} options={[{ value: "spring", label: "Spring, this one" }, { value: "autumn", label: "Autumn, last one" }]} onPick={(period) => set({ period, made: null })} />
      </Spot>
      {s.period ? (
        <dl className="step-in grid grid-cols-2 gap-4 sm:grid-cols-4">
          {(s.period === "spring" ? [["Committees", "9"], ["Active members", "118"], ["Hours claimed", "1,042"], ["Reports accepted", "8 of 9"]] : [["Committees", "7"], ["Active members", "96"], ["Hours claimed", "811"], ["Reports accepted", "5 of 7"]]).map(([label, value]) => (
            <div key={label}><dt className="text-xs text-ink-3">{label}</dt><dd className="num text-2xl font-light text-ink">{value}</dd></div>
          ))}
        </dl>
      ) : null}
      <Spot name="made" className="flex w-fit flex-wrap gap-2">
        <WButton type="button" size="lg" disabled={!s.period} onClick={() => set({ made: "pdf" })}><Download aria-hidden /> PDF</WButton>
        <WButton type="button" size="lg" variant="secondary" disabled={!s.period} onClick={() => set({ made: "xlsx" })}><Download aria-hidden /> Excel</WButton>
      </Spot>
      {s.made ? <SampleFile kind="paper" name={s.made === "pdf" ? "Semester report, 5 pages.pdf" : "Semester report.xlsx"} /> : null}
    </Sheet>
  ),
});

const allRep = exercise<{ when: string | null; planned: boolean; open: boolean }>({
  screen: "All Rep meetings",
  initial: () => ({ when: null, planned: false, open: false }),
  steps: [
    { key: "when", say: "Choose when every committee can meet.", done: (s) => s.when !== null, auto: (s) => ({ ...s, when: "Saturday, 14:00 GMT" }) },
    { key: "plan", say: "Plan it. Everyone is told.", done: (s) => s.planned, auto: (s) => ({ ...s, planned: true }) },
    { key: "open", say: "The meeting has started. Open check-in.", done: (s) => s.open, auto: (s) => ({ ...s, open: true }) },
  ],
  Screen: ({ s, set }) =>
    s.planned ? (
      <Sheet title="All Rep meeting" className="step-in" actions={<StatusChip label={s.open ? "Check-in is open" : "Planned"} tone={s.open ? "pos" : "brand"} />}>
        <p className="text-sm text-ink-2">{s.when}. Online, for every committee.</p>
        {s.open ? (
          <div className="step-in grid gap-1 border-t border-line pt-4" aria-live="polite">
            <p className="text-[0.8125rem] text-ink-3">Read this code out</p>
            <p className="num text-[2.5rem] leading-none font-light tracking-[0.12em] text-ink">4K7P XM2R</p>
            <p className="mt-2 text-sm text-ink-2">23 people from 9 committees have checked in.</p>
          </div>
        ) : null}
        <Spot name="open" className="w-fit">
          {s.open ? null : <WButton type="button" size="lg" onClick={() => set({ open: true })}>Open check-in</WButton>}
        </Spot>
      </Sheet>
    ) : (
      <Sheet title="Plan an All Rep meeting">
        <Spot name="when">
          <Choices name="demo-rep-when" legend="When" value={s.when} options={["Saturday, 14:00 GMT", "Sunday, 17:00 GMT"].map((v) => ({ value: v, label: v }))} onPick={(when) => set({ when })} />
        </Spot>
        <Spot name="plan" className="w-fit">
          <WButton type="button" size="lg" disabled={!s.when} onClick={() => set({ planned: true })}>Plan the meeting</WButton>
        </Spot>
      </Sheet>
    ),
});

const BUDGET = [{ item: "Hall hire", usd: 100 }, { item: "400 flyers", usd: 80 }];
const decide = exercise<{ looked: boolean; flyers: number | null; why: string | null; done: boolean }>({
  screen: "Funding",
  initial: () => ({ looked: false, flyers: null, why: null, done: false }),
  steps: [
    { key: "look", say: "See what this committee has had before.", done: (s) => s.looked, auto: (s) => ({ ...s, looked: true }) },
    { key: "flyers", say: "They still have flyers left. Lower that line.", done: (s) => s.flyers !== null, auto: (s) => ({ ...s, flyers: 40 }) },
    { key: "why", say: "Say why, so they can plan.", done: (s) => s.why !== null, auto: (s) => ({ ...s, why: "Use last term's flyers first" }) },
    { key: "approve", say: "Approve it.", done: (s) => s.done, auto: (s) => ({ ...s, done: true }) },
  ],
  Screen: ({ s, set }) => {
    const total = 100 + (s.flyers ?? 80);
    return (
      <Sheet title="Open day, Accra" actions={<StatusChip label={s.done ? "Approved" : "To decide"} tone={s.done ? "pos" : "warn"} />}>
        <Spot name="look">
          {s.looked ? (
            <dl className="step-in grid grid-cols-3 gap-4 text-sm">{[["Left to give", `USD ${(2500 - (s.done ? total : 0)).toLocaleString("en-GB")}`], ["Had this year", "USD 84"], ["Reports owed", "None"]].map(([k, v]) => <div key={k}><dt className="text-xs text-ink-3">{k}</dt><dd className="num text-ink">{v}</dd></div>)}</dl>
          ) : <WButton type="button" size="sm" variant="secondary" onClick={() => set({ looked: true })}>Before you decide</WButton>}
        </Spot>
        <ul className="divide-y divide-line border-y border-line text-sm">
          {BUDGET.map((l, i) => <li key={l.item} className="flex items-center justify-between gap-3 py-2.5"><span>{l.item}<span className="num block text-xs text-ink-3">Asked USD {l.usd}</span></span><span className="num text-ink">USD {i ? (s.flyers ?? l.usd) : l.usd}</span></li>)}
        </ul>
        {s.done ? null : (
          <>
            <Spot name="flyers"><Choices name="demo-flyers" legend="Approve for flyers" columns={3} value={s.flyers === null ? null : String(s.flyers)} options={["60", "40", "0"].map((v) => ({ value: v, label: `USD ${v}` }))} onPick={(v) => set({ flyers: Number(v) })} /></Spot>
            <Spot name="why"><Choices name="demo-why" legend="Note to the committee" value={s.why} options={["Use last term's flyers first", "Print fewer and share the link"].map((v) => ({ value: v, label: v }))} onPick={(why) => set({ why })} /></Spot>
          </>
        )}
        <Spot name="approve" className="w-fit">
          {s.done ? <p className="step-in text-sm text-ink-2">{`USD ${total} approved. “${s.why}”`}</p> : <WButton type="button" size="lg" disabled={s.flyers === null || !s.why} onClick={() => set({ done: true })}>{`Approve USD ${total}`}</WButton>}
        </Spot>
      </Sheet>
    );
  },
});

const issue = exercise<{ taken: boolean; reply: string | null; solved: boolean }>({
  screen: "Requests",
  initial: () => ({ taken: false, reply: null, solved: false }),
  steps: [
    { key: "take", say: "Nobody has this one. Take it.", done: (s) => s.taken, auto: (s) => ({ ...s, taken: true }) },
    { key: "reply", say: "Reply, so they know it is being looked at.", done: (s) => s.reply !== null, auto: (s) => ({ ...s, reply: "I have asked the finance team to match the payments." }) },
    { key: "solve", say: "The payments are matched. Mark it as solved.", done: (s) => s.solved, auto: (s) => ({ ...s, solved: true }) },
  ],
  Screen: ({ s, set }) => (
    <Sheet title="Two students can't open their course" actions={<StatusChip label={s.solved ? "Solved" : s.taken ? "Being looked at" : "Urgent"} tone={s.solved ? "pos" : s.taken ? "brand" : "neg"} />}>
      <p className="max-w-[88%] rounded-[16px] bg-surface-2 px-3.5 py-2.5 text-sm text-ink">They paid on time and still see the payment page. Exams start next week.<span className="mt-1 block text-xs text-ink-3">Nairobi, 3 days ago</span></p>
      {s.reply ? <p className="step-in max-w-[88%] justify-self-end rounded-[16px] bg-brand-tint px-3.5 py-2.5 text-sm text-ink">{s.reply}</p> : null}
      <Spot name="take" className="w-fit">{s.taken ? <p className="text-[0.8125rem] text-ink-3">You have this one.</p> : <WButton type="button" size="lg" onClick={() => set({ taken: true })}>I&apos;ll take it</WButton>}</Spot>
      {s.taken && !s.reply ? <Spot name="reply" className="step-in"><Choices name="demo-reply" legend="Your reply" value={s.reply} options={["I have asked the finance team to match the payments.", "Please send me the two receipt numbers."].map((v) => ({ value: v, label: v }))} onPick={(reply) => set({ reply })} /></Spot> : null}
      {s.reply ? <Spot name="solve" className="w-fit">{s.solved ? null : <WButton type="button" size="lg" onClick={() => set({ solved: true })}>Mark as solved</WButton>}</Spot> : null}
    </Sheet>
  ),
});

const REACHED = [{ name: "Accra", seen: 13, of: 14 }, { name: "Nairobi", seen: 9, of: 10 }, { name: "Cairo", seen: 2, of: 6 }];
const message = exercise<{ kind: string | null; who: string | null; sent: boolean; reminded: boolean }>({
  screen: "Messages",
  initial: () => ({ kind: null, who: null, sent: false, reminded: false }),
  steps: [
    { key: "kind", say: "You're holding a webinar. Pick what you need back.", done: (s) => s.kind !== null, auto: (s) => ({ ...s, kind: "coming" }) },
    { key: "who", say: "Choose who it is for.", done: (s) => s.who !== null, auto: (s) => ({ ...s, who: "everyone" }) },
    { key: "send", say: "Send it once.", done: (s) => s.sent, auto: (s) => ({ ...s, sent: true }) },
    { key: "remind", say: "A day has passed. Remind the people who haven't replied.", done: (s) => s.reminded, auto: (s) => ({ ...s, reminded: true }) },
  ],
  Screen: ({ s, set }) => {
    const people = s.who === "leads" ? 18 : 80;
    return s.sent ? (
      <Sheet title="Webinar: writing a strong report" className="step-in" actions={<StatusChip label={`Sent to ${people} people`} tone="pos" />}>
        <dl className="grid grid-cols-3 gap-4 text-sm">{[["Seen", "76%"], ["Coming", s.who === "leads" ? "9" : "38"], ["No reply yet", s.who === "leads" ? "6" : "27"]].map(([k, v]) => <div key={k}><dt className="text-xs text-ink-3">{k}</dt><dd className="num text-xl text-ink">{v}</dd></div>)}</dl>
        <ul className="divide-y divide-line border-y border-line text-sm">{REACHED.map((c) => <li key={c.name} className="flex items-center justify-between gap-3 py-2.5"><span>{c.name}</span><span className="num text-ink-2">{c.seen} of {c.of} have seen it</span></li>)}</ul>
        <Spot name="remind" className="w-fit">{s.reminded ? <p className="step-in text-sm text-ink-2">Only the people who hadn&apos;t replied were reminded.</p> : <WButton type="button" size="lg" onClick={() => set({ reminded: true })}>Remind the rest</WButton>}</Spot>
      </Sheet>
    ) : (
      <Sheet title="Write a message">
        <p className="text-sm text-ink-2">Webinar: writing a strong report. Thursday, 17:00 GMT.</p>
        <Spot name="kind"><Choices name="demo-kind" legend="What do you need back?" value={s.kind} options={[{ value: "coming", label: "Yes, maybe or no" }, { value: "confirm", label: "A tick that they read it" }]} onPick={(kind) => set({ kind })} /></Spot>
        <Spot name="who"><Choices name="demo-who" legend="Who is it for?" value={s.who} options={[{ value: "everyone", label: "Everyone, 80 people" }, { value: "leads", label: "Chairs and secretaries, 18" }]} onPick={(who) => set({ who })} /></Spot>
        <Spot name="send" className="w-fit"><WButton type="button" size="lg" disabled={!s.kind || !s.who} onClick={() => set({ sent: true })}>{s.who ? `Send to ${people} people` : "Send"}</WButton></Spot>
      </Sheet>
    );
  },
});

export const EXERCISES = {
  "see-who-is-falling-away": falling,
  "send-a-message": message,
  "decide-a-budget": decide, "answer-an-issue": issue,
  "all-rep-meeting": allRep, "compare-committees": compare, "return-a-report": giveBack, "agree-the-ranking": ranking, "read-the-audit-trail": audit, "download-the-report-pack": pack };
