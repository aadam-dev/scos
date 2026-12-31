"use client";

import { Lock, Phone, Plus, Send, Share2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import { WButton } from "@/components/workspace/button";
import { DEFAULT_PRIZES, optionsText, optionText } from "@/lib/awareness/prizes";
import { exercise, Spot, type Story } from "./engine";
import { Choices, DemoText, Facts, SampleFile, Sheet, Suggest, Tick } from "./parts";

// ── Follow up when someone stops coming ────────────────────────────────────────────

const callInTime = exercise<{ why: boolean; called: boolean; note: string; noted: boolean }>({
  screen: "Member engagement",
  initial: () => ({ why: false, called: false, note: "", noted: false }),
  steps: [
    { key: "why", say: "SCOS says Yusuf is at risk of dropping out. See why.", done: (s) => s.why, auto: (s) => ({ ...s, why: true }) },
    { key: "call", say: "Two missed meetings is a good time to call. Call Yusuf.", done: (s) => s.called, auto: (s) => ({ ...s, called: true }) },
    { key: "note", say: "Write what Yusuf said, so the secretary doesn't call too.", done: (s) => s.noted, auto: (s) => ({ ...s, note: "Exams until the 20th, then back.", noted: true }) },
  ],
  Screen: ({ s, set }) => (
    <Sheet title="To follow up" actions={<StatusChip label={s.noted ? "At risk, contacted" : "At risk"} tone="warn" />}>
      <div>
        <p className="font-medium text-ink">Yusuf Rahman</p>
        <p className="text-sm text-ink-3">Member since March</p>
      </div>
      {s.why ? (
        <div className="step-in grid gap-2 text-sm">
          <div className="flex gap-1.5" role="img" aria-label="The last five meetings: came, excused, came, missed, missed">
            {["Came", "Excused", "Came", "Missed", "Missed"].map((m, i) => (
              <span key={i} className={`grid h-11 flex-1 place-items-center rounded-[10px] text-xs ${m === "Came" ? "bg-pos-soft text-ink" : m === "Missed" ? "bg-warn-soft text-ink" : "bg-surface-2 text-ink-3"}`}>{m}</span>
            ))}
          </div>
          <p className="text-ink-2">Missed the last 2 meetings. The excused one doesn&apos;t count.</p>
        </div>
      ) : (
        <Spot name="why" className="w-fit"><WButton type="button" variant="secondary" onClick={() => set({ why: true })}>Why does it say this?</WButton></Spot>
      )}
      {s.why && !s.called ? <Spot name="call" className="w-fit"><WButton type="button" size="lg" onClick={() => set({ called: true })}><Phone aria-hidden /> Call Yusuf</WButton></Spot> : null}
      {s.called && !s.noted ? (
        <Spot name="note" className="step-in grid gap-3">
          <Field id="demo-call" label="What did Yusuf say?">
            <DemoText id="demo-call" value={s.note} onChange={(note) => set({ note })} onDone={() => undefined} />
            <Suggest label="Example" items={["Exams until the 20th, then back."]} onPick={(note) => set({ note })} />
          </Field>
          <WButton type="button" size="lg" className="w-fit" disabled={s.note.trim().length < 3} onClick={() => set({ noted: true })}>Save the note</WButton>
        </Spot>
      ) : null}
      {s.noted ? <Alert variant="success"><span className="font-medium">You got in touch today:</span> {s.note} <span className="block text-ink-2">Only you and the secretary can read this.</span></Alert> : null}
    </Sheet>
  ),
});

// ── Check logs and send them to IOU ──────────────────────────────────────────

interface SendState {
  log: NonNullable<Story["log"]>;
  seen: boolean;
  picked: string[];
  sent: boolean;
  asked: boolean;
}

const send = exercise<SendState>({
  screen: "Review logs",
  initial: (story) => ({ log: story.log ?? { title: "Info booth after Friday prayer", kind: "Jummah booth", hours: 3 }, seen: false, picked: [], sent: false, asked: false }),
  steps: [
    { key: "see", say: "Open the photo on Amina's log to check it.", done: (s) => s.seen, auto: (s) => ({ ...s, seen: true }) },
    { key: "pick", say: "Choose the two logs that have proof.", done: (s) => s.picked.length === 2 || s.sent, auto: (s) => ({ ...s, picked: ["amina", "nana"] }) },
    { key: "send", say: "Mark them as sent to IOU.", done: (s) => s.sent, auto: (s) => ({ ...s, sent: true }) },
    { key: "ask", say: "Ibrahim's log has no proof. Ask Ibrahim for it.", done: (s) => s.asked, auto: (s) => ({ ...s, asked: true }) },
  ],
  Screen: ({ s, set }) => {
    const toggle = (id: string, on: boolean) => set({ picked: on ? [...s.picked, id] : s.picked.filter((x) => x !== id) });
    const row = (id: string, title: string, meta: string) => (
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Tick checked={s.sent || s.picked.includes(id)} disabled={s.sent} onChange={(on) => toggle(id, on)}>
          <span className="block font-medium text-ink">{title}</span>
          <span className="block text-xs text-ink-3">{meta}</span>
        </Tick>
        <StatusChip label={s.sent ? "Sent to IOU" : "Has a photo"} tone={s.sent ? "warn" : "pos"} />
      </div>
    );
    return (
      <Sheet title="Waiting for you">
        <Spot name="pick" className="grid gap-3">
          {row("amina", s.log.title, `Amina Mensah · ${s.log.kind} · ${s.log.hours} h`)}
          <Spot name="see">
            {s.seen ? (
              <SampleFile name="booth-by-the-gate.jpg, people in it agreed" />
            ) : (
              <WButton type="button" size="sm" variant="secondary" onClick={() => set({ seen: true })}>Open the photo</WButton>
            )}
          </Spot>
          {row("nana", "Tutoring at the community centre", "Nana Adjei · Other on-ground event · 2 h")}
        </Spot>
        <Spot name="send" className="w-fit">
          <WButton type="button" size="lg" disabled={s.picked.length < 2 || s.sent} onClick={() => set({ sent: true })}>
            <Send aria-hidden /> {s.sent ? "Sent to IOU" : `Mark ${s.picked.length || ""} as sent to IOU`.replace("  ", " ")}
          </WButton>
        </Spot>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <div>
            <p className="text-sm font-medium text-ink">Handed out flyers</p>
            <p className="text-xs text-ink-3">Ibrahim Owusu · Flyer drop · 2 h</p>
          </div>
          <Spot name="ask">
            {s.asked ? <StatusChip label="Asked for proof" tone="brand" /> : <WButton type="button" variant="secondary" onClick={() => set({ asked: true })}>Ask for evidence</WButton>}
          </Spot>
        </div>
      </Sheet>
    );
  },
});

// ── Schedule a meeting ───────────────────────────────────────────────────────

const schedule = exercise<{ title: string; titleDone: boolean; when: string | null; agenda: string[]; sent: boolean }>({
  screen: "Schedule a meeting",
  initial: () => ({ title: "", titleDone: false, when: null, agenda: [], sent: false }),
  steps: [
    { key: "title", say: "Name the meeting.", done: (s) => s.titleDone, auto: (s) => ({ ...s, title: "Planning for Awareness Month", titleDone: true }) },
    { key: "when", say: "Choose a day.", done: (s) => s.when !== null, auto: (s) => ({ ...s, when: "thu" }) },
    { key: "agenda", say: "Add at least one thing to talk about.", done: (s) => s.agenda.length > 0, auto: (s) => ({ ...s, agenda: ["Choose our activities"] }) },
    { key: "send", say: "Schedule it and invite everyone.", done: (s) => s.sent, auto: (s) => ({ ...s, sent: true }) },
  ],
  Screen: ({ s, set }) =>
    s.sent ? (
      <Sheet title={s.title} actions={<StatusChip label="Scheduled" tone="brand" />}>
        <Facts items={[["When", s.when === "sat" ? "Saturday, 4:00 pm" : "Thursday, 7:00 pm"], ["Agenda", s.agenda.join(", ")], ["Invited", "14 people"], ["Coming", "None yet. Answers appear here."]]} />
      </Sheet>
    ) : (
      <Sheet>
        <Spot name="title">
          <Field id="demo-meeting" label="What is it?">
            <DemoText id="demo-meeting" value={s.title} maxLength={80} onChange={(title) => set({ title, titleDone: s.titleDone && title.trim().length > 2 })} onDone={() => set({ titleDone: s.title.trim().length > 2 })} />
            <Suggest label="Examples" items={["Planning for Awareness Month", "Monthly general meeting"]} onPick={(title) => set({ title, titleDone: true })} />
          </Field>
        </Spot>
        <Spot name="when">
          <Choices name="demo-when" legend="When" value={s.when} options={[{ value: "thu", label: "Thursday, 7:00 pm" }, { value: "sat", label: "Saturday, 4:00 pm" }]} onPick={(when) => set({ when })} />
        </Spot>
        <Spot name="agenda" className="grid gap-2">
          <p className="text-[0.8125rem] font-medium text-ink-2">Agenda</p>
          {s.agenda.length ? <ol className="list-decimal pl-5 text-sm">{s.agenda.map((a) => <li key={a} className="py-0.5">{a}</li>)}</ol> : null}
          <div className="flex flex-wrap gap-1.5">
            {["Choose our activities", "Budget and flyers", "Who does what"].filter((a) => !s.agenda.includes(a)).map((a) => (
              <WButton key={a} type="button" size="sm" variant="secondary" onClick={() => set({ agenda: [...s.agenda, a] })}><Plus aria-hidden /> {a}</WButton>
            ))}
          </div>
        </Spot>
        <Spot name="send" className="w-fit">
          <WButton type="button" size="lg" disabled={!s.titleDone || !s.when || !s.agenda.length} onClick={() => set({ sent: true })}>Schedule and invite 14 people</WButton>
        </Spot>
      </Sheet>
    ),
});

// ── Write the minutes ────────────────────────────────────────────────────────

const minutes = exercise<{ said: string; saidDone: boolean; decision: string | null; who: string; published: boolean }>({
  screen: "Minutes",
  initial: () => ({ said: "", saidDone: false, decision: null, who: "", published: false }),
  steps: [
    { key: "said", say: "Note what was said about the first agenda item.", done: (s) => s.saidDone, auto: (s) => ({ ...s, said: "Two schools have agreed to host a stall.", saidDone: true }) },
    { key: "decision", say: "Record what was decided.", done: (s) => s.decision !== null, auto: (s) => ({ ...s, decision: "stalls" }) },
    { key: "who", say: "Give the action to someone, so it gets done.", done: (s) => s.who !== "", auto: (s) => ({ ...s, who: "Amina Mensah" }) },
    { key: "publish", say: "Publish the minutes.", done: (s) => s.published, auto: (s) => ({ ...s, published: true }) },
  ],
  Screen: ({ s, set }) =>
    s.published ? (
      <Sheet title="Planning for Awareness Month" actions={<StatusChip label="Published" tone="pos" />}>
        <Facts items={[["Discussed", s.said], ["Decided", s.decision === "stalls" ? "Run stalls at both schools" : "Run one stall, then review"], ["Action", `Print 200 flyers. ${s.who}, by Friday`], ["Present", "11 of 14"]]} />
      </Sheet>
    ) : (
      <Sheet title="1. Choose our activities">
        <Spot name="said">
          <Field id="demo-said" label="What was said">
            <DemoText id="demo-said" value={s.said} maxLength={200} onChange={(said) => set({ said, saidDone: s.saidDone && said.trim().length > 4 })} onDone={() => set({ saidDone: s.said.trim().length > 4 })} />
            <Suggest label="Examples" items={["Two schools have agreed to host a stall.", "Friday is the busiest day at the masjid."]} onPick={(said) => set({ said, saidDone: true })} />
          </Field>
        </Spot>
        <Spot name="decision">
          <Choices name="demo-decision" legend="Decision" columns={1} value={s.decision} options={[{ value: "stalls", label: "Run stalls at both schools" }, { value: "one", label: "Run one stall, then review" }]} onPick={(decision) => set({ decision })} />
        </Spot>
        <Spot name="who">
          <Field id="demo-who" label="Action: print 200 flyers by Friday" hint="It is added to the planning board.">
            <Select id="demo-who" value={s.who} onChange={(e) => set({ who: e.target.value })}>
              <option value="">Who will do it?</option>
              {["Amina Mensah", "Ibrahim Owusu", "Nana Adjei"].map((n) => <option key={n}>{n}</option>)}
            </Select>
          </Field>
        </Spot>
        <Spot name="publish" className="w-fit">
          <WButton type="button" size="lg" disabled={!s.saidDone || !s.decision || !s.who} onClick={() => set({ published: true })}>Publish minutes</WButton>
        </Spot>
      </Sheet>
    ),
});

// ── Publish an event ─────────────────────────────────────────────────────────

const publish = exercise<{ title: string; titleDone: boolean; who: string | null; live: boolean; shared: boolean }>({
  screen: "New event",
  initial: () => ({ title: "", titleDone: false, who: null, live: false, shared: false }),
  ending: (s) => (s.who === "members" ? { text: "Only your committee's members can see it, once they sign in. You see who is coming as they answer." } : {}),
  steps: [
    { key: "title", say: "Give the event a name people will understand.", done: (s) => s.titleDone, auto: (s) => ({ ...s, title: "Book drive for Madina schools", titleDone: true }) },
    { key: "who", say: "Choose who can see it.", done: (s) => s.who !== null, auto: (s) => ({ ...s, who: "everyone" }) },
    { key: "live", say: "Publish it.", done: (s) => s.live, auto: (s) => ({ ...s, live: true }) },
    { key: "share", say: "Share it. SCOS writes the message for you.", done: (s) => s.shared, auto: (s) => ({ ...s, shared: true }) },
  ],
  Screen: ({ s, set }) =>
    s.live ? (
      <Sheet title={s.title} actions={<StatusChip label="Published" tone="pos" />}>
        <Facts items={[["When", "Saturday 20 March, 9:00 am"], ["Who can see it", s.who === "everyone" ? "Anyone with the link" : "Our members"], ["Going", "None yet"]]} />
        <Spot name="share" className={s.shared ? undefined : "w-fit"}>
          {s.shared ? (
            <div className="step-in grid gap-1 rounded-[14px] rounded-tl-[4px] bg-pos-soft px-4 py-3 text-sm text-ink">
              <span className="text-xs text-ink-2">The message, ready to send on WhatsApp</span>
              <span>*{s.title}*<br />Saturday 20 March, 9:00 am, Madina<br />Details and replies: scos/events/book-drive</span>
            </div>
          ) : (
            <WButton type="button" size="lg" variant="secondary" onClick={() => set({ shared: true })}><Share2 aria-hidden /> Share</WButton>
          )}
        </Spot>
      </Sheet>
    ) : (
      <Sheet>
        <Spot name="title">
          <Field id="demo-event" label="Name of the event">
            <DemoText id="demo-event" value={s.title} maxLength={80} onChange={(title) => set({ title, titleDone: s.titleDone && title.trim().length > 2 })} onDone={() => set({ titleDone: s.title.trim().length > 2 })} />
            <Suggest label="Examples" items={["Book drive for Madina schools", "Open evening: study with IOU"]} onPick={(title) => set({ title, titleDone: true })} />
          </Field>
        </Spot>
        <Facts items={[["When", "Saturday 20 March, 9:00 am"], ["Where", "Madina"]]} />
        <Spot name="who">
          <Choices name="demo-audience" legend="Who can see it" value={s.who} options={[{ value: "everyone", label: "Everyone" }, { value: "members", label: "Our members" }]} onPick={(who) => set({ who })} />
        </Spot>
        <Spot name="live" className="w-fit">
          <WButton type="button" size="lg" disabled={!s.titleDone || !s.who} onClick={() => set({ live: true })}>Publish event</WButton>
        </Spot>
      </Sheet>
    ),
});

// ── Record a visit and follow up ─────────────────────────────────────────────

const visit = exercise<{ name: string; nameDone: boolean; interest: string; consent: boolean; added: boolean; called: string | null; next: boolean }>({
  screen: "Visit: Friday booth, Madina",
  initial: () => ({ name: "", nameDone: false, interest: "", consent: false, added: false, called: null, next: false }),
  steps: [
    { key: "name", say: "Someone at the booth wants to study with IOU. Write their name. Use a made-up one.", done: (s) => s.nameDone, auto: (s) => ({ ...s, name: "Zainab T.", interest: "Diploma courses", nameDone: true }) },
    { key: "consent", say: "Confirm they agreed to be contacted. SCOS won't keep their details without it.", done: (s) => s.consent, auto: (s) => ({ ...s, consent: true }) },
    { key: "add", say: "Add them to the list.", done: (s) => s.added, auto: (s) => ({ ...s, added: true }) },
    { key: "called", say: "Two days later you call them. Note how it went.", done: (s) => s.called !== null, auto: (s) => ({ ...s, called: "interested" }) },
    { key: "next", say: "Set the next follow-up.", done: (s) => s.next, auto: (s) => ({ ...s, next: true }) },
  ],
  Screen: ({ s, set }) =>
    s.added ? (
      <Sheet title={s.name} actions={<StatusChip label={s.next ? "Follow up on Thursday" : s.called ? "Contacted" : "New"} tone={s.next ? "warn" : "brand"} />}>
        <Facts items={[["Interested in", s.interest || "Studying with IOU"], ["Phone", "020 555 0134 (made up)"], ["Followed up by", "Kwame Boateng"]]} />
        <Spot name="called">
          <Choices name="demo-called" legend="You called. How did it go?" columns={3} value={s.called} options={[{ value: "interested", label: "Interested" }, { value: "later", label: "Call later" }, { value: "none", label: "No answer" }]} onPick={(called) => set({ called })} />
        </Spot>
        {s.called ? (
          <Spot name="next" className="step-in w-fit">
            <WButton type="button" size="lg" disabled={s.next} onClick={() => set({ next: true })}><Phone aria-hidden /> {s.next ? "Reminder set for Thursday" : "Remind me on Thursday"}</WButton>
          </Spot>
        ) : null}
      </Sheet>
    ) : (
      <Sheet title="People you met">
        <Spot name="name" className="grid gap-4 sm:grid-cols-2">
          <Field id="demo-person" label="Name">
            <DemoText id="demo-person" value={s.name} maxLength={60} onChange={(name) => set({ name, nameDone: s.nameDone && name.trim().length > 1 })} onDone={() => set({ nameDone: s.name.trim().length > 1 })} />
            <Suggest label="Example" items={["Zainab T."]} onPick={(name) => set({ name, interest: s.interest || "Diploma courses", nameDone: true })} />
          </Field>
          <Field id="demo-interest" label="Interested in (optional here)">
            <DemoText id="demo-interest" value={s.interest} maxLength={80} onChange={(interest) => set({ interest })} onDone={() => undefined} />
          </Field>
        </Spot>
        <Spot name="consent">
          <Tick checked={s.consent} onChange={(consent) => set({ consent })}>They agreed to be contacted about IOU</Tick>
        </Spot>
        <Spot name="add" className="w-fit">
          <WButton type="button" size="lg" disabled={!s.nameDone || !s.consent} onClick={() => set({ added: true })}>Add to the list</WButton>
        </Spot>
      </Sheet>
    ),
});

// ── Awareness Month report ───────────────────────────────────────────────────

const EVIDENCE = [
  { id: "log", label: "Info booth, Madina" },
  { id: "school", label: "Stall at two schools" },
  { id: "post", label: "WhatsApp campaign, 420 views" },
];

const awareness = exercise<{ picked: string[]; story: string; storyDone: boolean; checked: boolean; submitted: boolean }>({
  screen: "Our Awareness Month report",
  initial: () => ({ picked: [], story: "", storyDone: false, checked: false, submitted: false }),
  steps: [
    { key: "pick", say: "Members added this evidence during the month. Choose at least two for the report.", done: (s) => s.picked.length >= 2, auto: (s) => ({ ...s, picked: ["log", "school"] }) },
    { key: "story", say: "Say what changed because of your work.", done: (s) => s.storyDone, auto: (s) => ({ ...s, story: "Thirty students asked how to join a course.", storyDone: true }) },
    { key: "check", say: "Let SCOS check that nothing is missing.", done: (s) => s.checked, auto: (s) => ({ ...s, checked: true }) },
    { key: "submit", say: "Submit it before the deadline.", done: (s) => s.submitted, auto: (s) => ({ ...s, submitted: true }) },
  ],
  Screen: ({ s, set }) => (
    <Sheet title="Accra Student Committee" actions={<StatusChip label={s.submitted ? "Submitted on time" : "Draft, due in 6 days"} tone={s.submitted ? "pos" : "warn"} />}>
      <Spot name="pick">
        <p className="text-[0.8125rem] font-medium text-ink-2">Evidence from the month</p>
        {EVIDENCE.map((e) => (
          <Tick key={e.id} disabled={s.submitted} checked={s.picked.includes(e.id)} onChange={(on) => set({ picked: on ? [...s.picked, e.id] : s.picked.filter((x) => x !== e.id), checked: false })}>{e.label}</Tick>
        ))}
      </Spot>
      <Spot name="story">
        <Field id="demo-story" label="What changed for people">
          <DemoText id="demo-story" disabled={s.submitted} value={s.story} maxLength={200} onChange={(story) => set({ story, storyDone: s.storyDone && story.trim().length > 4 })} onDone={() => set({ storyDone: s.story.trim().length > 4 })} />
          {s.submitted ? null : <Suggest label="Examples" items={["Thirty students asked how to join a course.", "Two schools want us back next term."]} onPick={(story) => set({ story, storyDone: true })} />}
        </Field>
      </Spot>
      {s.checked && s.picked.length >= 2 ? <Alert variant="success">Everything needed is here. {s.picked.length} pieces of evidence are included.</Alert> : null}
      {s.submitted ? null : (
        <div className="flex flex-wrap gap-2">
          <Spot name="check"><WButton type="button" size="lg" variant="secondary" disabled={s.picked.length < 2 || s.story.trim().length < 5} onClick={() => set({ storyDone: true, checked: true })}>Check the report</WButton></Spot>
          <Spot name="submit"><WButton type="button" size="lg" disabled={!s.checked || s.picked.length < 2 || !s.storyDone} onClick={() => set({ submitted: true })}>Submit report</WButton></Spot>
        </div>
      )}
    </Sheet>
  ),
});

// ── Close the semester ───────────────────────────────────────────────────────

const close = exercise<{ minutes: boolean; sure: boolean; closed: boolean }>({
  screen: "Close the semester",
  initial: () => ({ minutes: false, sure: false, closed: false }),
  steps: [
    { key: "minutes", say: "One meeting has no published minutes. Deal with it first.", done: (s) => s.minutes, auto: (s) => ({ ...s, minutes: true }) },
    { key: "sure", say: "Confirm that you understand what closing does.", done: (s) => s.sure, auto: (s) => ({ ...s, sure: true }) },
    { key: "close", say: "Close the semester.", done: (s) => s.closed, auto: (s) => ({ ...s, closed: true }) },
  ],
  Screen: ({ s, set }) => (
    <Sheet title="Spring semester" actions={<StatusChip label={s.closed ? "Closed" : "Open"} tone={s.closed ? "neutral" : "brand"} icon={s.closed ? Lock : undefined} />}>
      <ul className="divide-y divide-line text-sm">
        <li className="flex flex-wrap items-center justify-between gap-2 py-2.5"><span>62 logs, all sent to IOU</span><StatusChip label="Ready" tone="pos" /></li>
        <li className="flex flex-wrap items-center justify-between gap-2 py-2.5"><span>Awareness Month report</span><StatusChip label="Accepted" tone="pos" /></li>
        <li className="flex flex-wrap items-center justify-between gap-2 py-2.5">
          <span>Minutes of 10 meetings</span>
          <Spot name="minutes">{s.minutes ? <StatusChip label="Ready" tone="pos" /> : <WButton type="button" size="sm" variant="secondary" onClick={() => set({ minutes: true })}>Publish the last one</WButton>}</Spot>
        </li>
      </ul>
      {s.closed ? (
        <SampleFile kind="paper" name="Accra, spring semester, full record.pdf" />
      ) : (
        <>
          <Spot name="sure">
            <Tick checked={s.sure} onChange={(sure) => set({ sure })}>I understand that logs, hours and attendance can&apos;t be changed after this</Tick>
          </Spot>
          <Spot name="close" className="w-fit">
            <WButton type="button" size="lg" disabled={!s.minutes || !s.sure} onClick={() => set({ closed: true })}><Lock aria-hidden /> Close the semester</WButton>
          </Spot>
        </>
      )}
    </Sheet>
  ),
});

const REQUESTS = { speaker: "Approve a speaker", issue: "A student's issue", idea: "An idea" } as const;
const ask = exercise<{ kind: keyof typeof REQUESTS | null; title: string; titled: boolean; when: string | null; sent: boolean }>({
  screen: "Requests",
  initial: () => ({ kind: null, title: "", titled: false, when: null, sent: false }),
  steps: [
    { key: "kind", say: "You'd like to invite a guest speaker. Choose what to ask for.", done: (s) => s.kind !== null, auto: (s) => ({ ...s, kind: "speaker" }) },
    { key: "title", say: "Say it in a few words.", done: (s) => s.titled, auto: (s) => ({ ...s, title: "Guest speaker on studying while working", titled: true }) },
    { key: "when", say: "Say when you need an answer.", done: (s) => s.when !== null, auto: (s) => ({ ...s, when: "In two weeks" }) },
    { key: "send", say: "Send it.", done: (s) => s.sent, auto: (s) => ({ ...s, sent: true }) },
  ],
  Screen: ({ s, set }) =>
    s.sent ? (
      <Sheet title="Your committee's requests" className="step-in">
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span>{s.title}<span className="mt-0.5 block text-[0.8125rem] text-ink-3">{REQUESTS[s.kind ?? "speaker"]}. Answer needed {(s.when ?? "").toLowerCase()}.</span></span>
          <StatusChip label="Waiting" tone="warn" />
        </div>
      </Sheet>
    ) : (
      <Sheet title="Ask the SC Officers">
        <Spot name="kind">
          <Choices name="demo-request" legend="What is it about?" value={s.kind} options={(Object.keys(REQUESTS) as (keyof typeof REQUESTS)[]).map((v) => ({ value: v, label: REQUESTS[v] }))} onPick={(kind) => set({ kind })} />
        </Spot>
        <Spot name="title">
          <Field id="demo-request-title" label="In a few words">
            <DemoText id="demo-request-title" value={s.title} maxLength={80} placeholder="Guest speaker on studying while working" onChange={(title) => set({ title, titled: s.titled && title.trim().length > 3 })} onDone={() => set({ titled: s.title.trim().length > 3 })} />
            <Suggest label="Example" items={["Guest speaker on studying while working"]} onPick={(title) => set({ title, titled: true })} />
          </Field>
        </Spot>
        <Spot name="when">
          <Choices name="demo-request-when" legend="Answer needed" columns={3} value={s.when} options={["This week", "In two weeks", "No hurry"].map((v) => ({ value: v, label: v }))} onPick={(when) => set({ when })} />
        </Spot>
        <Spot name="send" className="w-fit">
          <WButton type="button" size="lg" disabled={!s.kind || !s.titled || !s.when} onClick={() => set({ sent: true })}>Send to the SC Officers</WButton>
        </Spot>
      </Sheet>
    ),
});

const TEAM = ["Amina Mensah", "Salma Osei", "Yusuf Rahman", "Rukaya Lawal", "Ibrahim Tetteh", "Fatima Diallo"];
const FIRST = DEFAULT_PRIZES[0]!;
const prizes = exercise<{ own: string | null; members: string[]; saved: boolean }>({
  screen: "Awareness results",
  initial: () => ({ own: null, members: [], saved: false }),
  steps: [
    { key: "own", say: "Your committee came 1st. Pick your own prize as chair.", done: (s) => s.own !== null, auto: (s) => ({ ...s, own: FIRST.chair[0]! }) },
    { key: "members", say: "Choose the four members who did the most.", done: (s) => s.members.length === FIRST.members.count, auto: (s) => ({ ...s, members: TEAM.slice(0, FIRST.members.count) }) },
    { key: "save", say: "Save the names.", done: (s) => s.saved, auto: (s) => ({ ...s, saved: true }) },
  ],
  Screen: ({ s, set }) => (
    <>
      <Sheet title="1st place" actions={<StatusChip label="Awareness Month, spring" tone="brand" />}>
        <Spot name="own">
          <Choices name="demo-own-prize" legend="Your prize" value={s.own} options={FIRST.chair.map((v) => ({ value: v as string, label: optionText(v) }))} onPick={(own) => set({ own })} />
        </Spot>
      </Sheet>
      <Sheet title={`${FIRST.members.count} active members`} className="mt-4">
        <p className="text-sm text-ink-2">Each picks one: {optionsText(FIRST.members.options)}.</p>
        {s.saved ? (
          <ul className="step-in grid gap-2 text-sm">
            {s.members.map((m) => <li key={m} className="flex items-center justify-between gap-3">{m}<StatusChip label="Choosing" tone="warn" /></li>)}
          </ul>
        ) : (
          <>
            <Spot name="members">
              <fieldset className="grid gap-x-6 sm:grid-cols-2">
                <legend className="mb-1 text-[0.8125rem] font-medium text-ink-2">{s.members.length} of {FIRST.members.count} chosen</legend>
                {TEAM.map((m) => (
                  <Tick key={m} checked={s.members.includes(m)} disabled={!s.members.includes(m) && s.members.length >= FIRST.members.count} onChange={(on) => set({ members: on ? [...s.members, m] : s.members.filter((x) => x !== m) })}>{m}</Tick>
                ))}
              </fieldset>
            </Spot>
            <Spot name="save" className="w-fit">
              <WButton type="button" size="lg" disabled={!s.own || s.members.length !== FIRST.members.count} onClick={() => set({ saved: true })}>Save the names</WButton>
            </Spot>
          </>
        )}
      </Sheet>
    </>
  ),
});

export const EXERCISES = {
  "call-in-time": callInTime,
  "ask-the-officers": ask,
  "name-prize-winners": prizes,
  "send-logs-to-iou": send,
  "schedule-a-meeting": schedule,
  "write-the-minutes": minutes,
  "publish-an-event": publish,
  "record-a-visit": visit,
  "awareness-report": awareness,
  "close-the-semester": close,
};
