"use client";

import { QrCard } from "@/components/qr/qr-card";
import { CalendarPlus, Camera, Download, MapPin } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { StatusChip } from "@/components/ui/status-chip";
import { Textarea } from "@/components/ui/textarea";
import { WButton } from "@/components/workspace/button";
import { DEMO_CODE } from "./codes";
import { exercise, Spot } from "./engine";
import { Choices, DemoText, Facts, SampleFile, Sheet, Suggest, Tick } from "./parts";

const h = (n: number) => `${n} ${n === 1 ? "hour" : "hours"}`;
const HOURS = [1, 2, 3, 4];
const kindFor = (title: string) => (/flyer|leaflet/i.test(title) ? "Flyer drop" : /booth|table|jummah/i.test(title) ? "Jummah booth" : /school/i.test(title) ? "Presentation about IOU" : "Other on-ground event");

// ── Log your service hours ───────────────────────────────────────────────────

interface LogState {
  title: string;
  titleDone: boolean;
  hours: number | null;
  note: string;
  photo: boolean;
  agreed: boolean;
  saved: boolean;
}

const log = exercise<LogState>({
  screen: "Log an activity",
  initial: () => ({ title: "", titleDone: false, hours: null, note: "", photo: false, agreed: false, saved: false }),
  steps: [
    { key: "title", say: "Say what you did. Type it, or tap one of the examples.", done: (s) => s.titleDone, auto: (s) => ({ ...s, title: "Info booth after Friday prayer", titleDone: true }) },
    { key: "hours", say: "Choose how long it took.", done: (s) => s.hours !== null, auto: (s) => ({ ...s, hours: 3 }) },
    { key: "photo", say: "Add a photo as proof. This one is a sample, so nothing leaves your device.", done: (s) => s.photo, auto: (s) => ({ ...s, photo: true }) },
    { key: "agreed", say: "People can be recognised in it, so confirm that they agreed.", done: (s) => s.agreed, auto: (s) => ({ ...s, agreed: true }) },
    { key: "save", say: "Save it to your logbook.", done: (s) => s.saved, auto: (s) => ({ ...s, saved: true }) },
  ],
  remember: (s) => ({ log: { title: s.title, kind: kindFor(s.title), hours: s.hours ?? 3 } }),
  Screen: ({ s, set }) =>
    s.saved ? (
      <Sheet title="My logs">
        <Alert variant="success">Saved to your logbook.</Alert>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid gap-0.5">
            <p className="font-medium text-ink">{s.title}</p>
            <p className="text-xs text-ink-3">Today · {kindFor(s.title)} · {h(s.hours ?? 0)} · 1 photo</p>
          </div>
          <StatusChip label="Logged" tone="brand" />
        </div>
      </Sheet>
    ) : (
      <Sheet>
        <Spot name="title">
          <Field id="demo-title" label="In a few words">
            <DemoText id="demo-title" value={s.title} maxLength={80} placeholder="Info booth at the Friday prayer" onChange={(title) => set({ title, titleDone: s.titleDone && title.trim().length > 2 })} onDone={() => set({ titleDone: s.title.trim().length > 2 })} />
            <Suggest label="Examples" items={["Info booth after Friday prayer", "Visited an Islamic school", "Handed out flyers at the masjid"]} onPick={(title) => set({ title, titleDone: true })} />
          </Field>
        </Spot>
        <Spot name="hours">
          <Choices name="demo-hours" legend="How long" value={s.hours === null ? null : String(s.hours)} options={HOURS.map((n) => ({ value: String(n), label: h(n) }))} onPick={(v) => set({ hours: Number(v) })} />
        </Spot>
        <Field id="demo-note" label="What happened (optional here)">
          <Textarea id="demo-note" rows={2} value={s.note} onChange={(e) => set({ note: e.target.value })} />
        </Field>
        <Spot name="photo">
          {s.photo ? (
            <SampleFile name="booth-by-the-gate.jpg" />
          ) : (
            <WButton type="button" variant="secondary" size="lg" className="w-full" onClick={() => set({ photo: true })}>
              <Camera aria-hidden /> Add the sample photo
            </WButton>
          )}
        </Spot>
        {s.photo ? (
          <Spot name="agreed" className="step-in">
            <Tick checked={s.agreed} onChange={(agreed) => set({ agreed })}>
              The people in it agreed to it being used as evidence
            </Tick>
          </Spot>
        ) : null}
        <Spot name="save" className="w-fit">
          <WButton type="button" size="lg" disabled={!s.titleDone || s.hours === null || !s.photo || !s.agreed} onClick={() => set({ saved: true })}>
            Save to my logbook
          </WButton>
        </Spot>
      </Sheet>
    ),
});

// ── Add your Awareness Month work ────────────────────────────────────────────

const evidence = exercise<{ title: string; titleDone: boolean; photo: boolean; caption: string; captionDone: boolean; mate: boolean; saved: boolean }>({
  screen: "My evidence",
  initial: () => ({ title: "", titleDone: false, photo: false, caption: "", captionDone: false, mate: false, saved: false }),
  steps: [
    { key: "title", say: "Say what your team did. Type it, or tap an example.", done: (s) => s.titleDone, auto: (s) => ({ ...s, title: "School visit: caring for our neighbours", titleDone: true }) },
    { key: "photo", say: "Add a photo as proof. This one is a sample, so nothing leaves your device.", done: (s) => s.photo, auto: (s) => ({ ...s, photo: true }) },
    { key: "caption", say: "Give it a caption: who, where, what. The report prints it under the photo.", done: (s) => s.captionDone, auto: (s) => ({ ...s, caption: "Our team with Class 5 at the school, Madina", captionDone: true }) },
    { key: "mate", say: "Tag who took part with you. Yusuf will be asked to confirm.", done: (s) => s.mate, auto: (s) => ({ ...s, mate: true }) },
    { key: "save", say: "Save it. It goes into your committee's report.", done: (s) => s.saved, auto: (s) => ({ ...s, saved: true }) },
  ],
  Screen: ({ s, set }) =>
    s.saved ? (
      <Sheet title="Our report: Team activities" actions={<StatusChip label="In the report" tone="pos" />}>
        <p className="font-medium text-ink">{s.title}</p>
        <SampleFile name={s.caption} />
        <Facts items={[["Added by", "Amina Mensah"], ["Took part", "Yusuf Rahman, waiting for him to confirm"]]} />
      </Sheet>
    ) : (
      <Sheet title="Team activity">
        <Spot name="title">
          <Field id="demo-evidence" label="What you did">
            <DemoText id="demo-evidence" value={s.title} maxLength={80} placeholder="School visit" onChange={(title) => set({ title, titleDone: s.titleDone && title.trim().length > 2 })} onDone={() => set({ titleDone: s.title.trim().length > 2 })} />
            <Suggest label="Examples" items={["School visit: caring for our neighbours", "Information stall at the masjid", "Talk for parents"]} onPick={(title) => set({ title, titleDone: true })} />
          </Field>
        </Spot>
        <Spot name="photo">
          {s.photo ? <SampleFile name="visit.jpg" /> : <WButton type="button" variant="secondary" size="lg" className="w-full" onClick={() => set({ photo: true })}><Camera aria-hidden /> Add the sample photo</WButton>}
        </Spot>
        {s.photo ? (
          <Spot name="caption" className="step-in">
            <Field id="demo-caption" label="Caption">
              <DemoText id="demo-caption" value={s.caption} maxLength={90} placeholder="Who, where, what" onChange={(caption) => set({ caption, captionDone: s.captionDone && caption.trim().length > 2 })} onDone={() => set({ captionDone: s.caption.trim().length > 2 })} />
              <Suggest label="Example" items={["Our team at the event, Madina"]} onPick={(caption) => set({ caption, captionDone: true })} />
            </Field>
          </Spot>
        ) : null}
        <Spot name="mate"><Tick checked={s.mate} onChange={(mate) => set({ mate })}>Yusuf Rahman took part with me</Tick></Spot>
        <Spot name="save" className="w-fit"><WButton type="button" size="lg" disabled={!s.titleDone || !s.captionDone || !s.mate} onClick={() => set({ saved: true })}>Save and mark ready</WButton></Spot>
      </Sheet>
    ),
});

// ── Check in ─────────────────────────────────────────────────────────────────

const CODE = "482 915";
const digits = (v: string) => v.replace(/\D/g, "");

const checkIn = exercise<{ open: boolean; code: string; codeDone: boolean; in: boolean }>({
  screen: "Meetings",
  initial: () => ({ open: false, code: "", codeDone: false, in: false }),
  steps: [
    { key: "open", say: "The meeting has started. Open it.", done: (s) => s.open, auto: (s) => ({ ...s, open: true }) },
    { key: "code", say: `Type the code on the screen in the room: ${CODE}. At a real meeting you can scan its QR code instead.`, done: (s) => s.codeDone, auto: (s) => ({ ...s, code: CODE, codeDone: true }) },
    { key: "in", say: "Check in.", done: (s) => s.in, auto: (s) => ({ ...s, in: true }) },
  ],
  Screen: ({ s, set }) => (
    <Sheet title="General meeting" actions={<StatusChip label={s.in ? "You're present" : "Check-in is open"} tone={s.in ? "pos" : "warn"} />}>
      <Facts items={[["When", "Today, 6:00 pm"], ["Where", "Community hall, Accra"], ["Agenda", "Awareness Month plan, book drive, any other business"]]} />
      {!s.open ? (
        <Spot name="open" className="w-fit">
          <WButton type="button" size="lg" onClick={() => set({ open: true })}>Open the meeting</WButton>
        </Spot>
      ) : s.in ? (
        <Alert variant="success">You checked in at 6:02 pm. Your attendance this semester is now 9 of 10 meetings.</Alert>
      ) : (
        <div className="step-in grid gap-4">
          <div aria-label="The screen in the meeting room" role="img" className="feature-card grid justify-items-center gap-1 rounded-card px-4 py-6">
            <span className="text-[0.8125rem] opacity-80">On the screen in the room</span>
            <span className="num text-[2.25rem] leading-tight font-medium tracking-[0.12em]">{CODE}</span>
          </div>
          <Spot name="code">
            <Field id="demo-code" label="Meeting code">
              <DemoText
                id="demo-code"
                inputMode="numeric"
                maxLength={7}
                className="num text-lg tracking-[0.1em]"
                value={s.code}
                onChange={(code) => set({ code, codeDone: digits(code) === digits(CODE) })}
                onDone={() => set({ codeDone: digits(s.code) === digits(CODE) })}
              />
              {digits(s.code).length === 6 && !s.codeDone ? <p role="alert" className="text-xs text-neg">That isn&apos;t the code on the screen. It is {CODE}.</p> : null}
            </Field>
          </Spot>
          <Spot name="in" className="w-fit">
            <WButton type="button" size="lg" disabled={!s.codeDone} onClick={() => set({ in: true })}>Check in</WButton>
          </Spot>
        </div>
      )}
    </Sheet>
  ),
});

// ── Reply to an event ────────────────────────────────────────────────────────

const reply = exercise<{ open: boolean; answer: "going" | "maybe" | "no" | null; calendar: boolean }>({
  screen: "Events",
  initial: () => ({ open: false, answer: null, calendar: false }),
  ending: (s) =>
    s.answer === "no"
      ? { title: "They know you can't come", text: "The organisers see your answer, so nobody waits for you. You can change it until the event starts." }
      : s.answer === "maybe"
        ? { title: "You might be going", text: "The organisers see your maybe. The event is in your events, and in your phone's calendar if you added it. Change your answer once you know." }
        : {},
  steps: [
    { key: "open", say: "Open the event to see the details.", done: (s) => s.open, auto: (s) => ({ ...s, open: true }) },
    { key: "answer", say: "Tell them whether you're coming. Any answer helps the organisers.", done: (s) => s.answer !== null, auto: (s) => ({ ...s, answer: "going" }) },
    { key: "calendar", say: "Put it in your phone's calendar.", done: (s) => s.calendar || s.answer === "no", auto: (s) => ({ ...s, calendar: true }) },
  ],
  Screen: ({ s, set }) => (
    <Sheet title="Book drive for Madina schools" actions={<StatusChip label="Outreach" tone="brand" />}>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2">
        <span>Saturday 20 March, 9:00 am</span>
        <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" aria-hidden /> Madina</span>
      </p>
      {!s.open ? (
        <Spot name="open" className="w-fit">
          <WButton type="button" size="lg" variant="secondary" onClick={() => set({ open: true })}>See details</WButton>
        </Spot>
      ) : (
        <div className="step-in grid gap-4">
          <p className="max-w-[60ch] text-sm text-ink-2">We are collecting school books and sorting them together. Bring any you can spare. {s.answer === "going" ? 12 : 11} people are going.</p>
          <Spot name="answer">
            <Choices name="demo-rsvp" legend="Are you coming?" columns={3} value={s.answer} options={[{ value: "going", label: "Going" }, { value: "maybe", label: "Maybe" }, { value: "no", label: "Can't come" }]} onPick={(answer) => set({ answer })} />
          </Spot>
          {s.answer === "no" ? <Alert>Thanks for saying. You won&apos;t get a reminder.</Alert> : null}
          {s.answer && s.answer !== "no" ? (
            <Spot name="calendar" className="step-in w-fit">
              {s.calendar ? (
                <StatusChip label="In your calendar" tone="pos" />
              ) : (
                <WButton type="button" size="lg" variant="secondary" onClick={() => set({ calendar: true })}>
                  <CalendarPlus aria-hidden /> Add to my calendar
                </WButton>
              )}
            </Spot>
          ) : null}
        </div>
      )}
    </Sheet>
  ),
});

// ── Get a certificate ────────────────────────────────────────────────────────

const certificate = exercise<{ hours: boolean; made: boolean; checked: boolean }>({
  screen: "My reports",
  initial: () => ({ hours: false, made: false, checked: false }),
  steps: [
    { key: "hours", say: "Two of your logs are still with IOU. See which hours count.", done: (s) => s.hours, auto: (s) => ({ ...s, hours: true }) },
    { key: "make", say: "Download your certificate.", done: (s) => s.made, auto: (s) => ({ ...s, made: true }) },
    { key: "check", say: "Now check it the way an employer would, with the code printed on it.", done: (s) => s.checked, auto: (s) => ({ ...s, checked: true }) },
  ],
  Screen: ({ s, set }) => (
    <>
      <Sheet title="This semester">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <p>
            <span className="num text-[2.75rem] leading-none font-light text-ink">14</span> <span className="text-sm text-ink-3">hours reviewed by IOU</span>
          </p>
          <Spot name="hours">
            <WButton type="button" variant="secondary" onClick={() => set({ hours: true })}>What counts?</WButton>
          </Spot>
        </div>
        {s.hours ? (
          <ul className="step-in divide-y divide-line text-sm">
            {[["Jummah booth, school visit and 3 more", "14 h", "Reviewed by IOU", "pos"], ["Campus call night, book sorting", "5 h", "Sent to IOU", "warn"]].map(([what, time, label, tone]) => (
              <li key={what} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span>{what}</span>
                <span className="flex items-center gap-3"><span className="num text-ink-2">{time}</span><StatusChip label={label!} tone={tone as "pos" | "warn"} /></span>
              </li>
            ))}
          </ul>
        ) : null}
        <Spot name="make" className="w-fit">
          <WButton type="button" size="lg" onClick={() => set({ made: true })}><Download aria-hidden /> Download certificate</WButton>
        </Spot>
      </Sheet>
      {s.made ? (
        <Sheet className="step-in mt-4">
          <div className="grid justify-items-center gap-2 rounded-[12px] border border-line px-4 py-7 text-center">
            <p className="text-xs text-ink-3">Certificate of service</p>
            <p className="font-display text-[1.75rem] leading-tight text-ink">Amina Mensah</p>
            <p className="max-w-[40ch] text-sm text-ink-2">gave 14 hours of community service with the Accra Student Committee this semester, reviewed by IOU.</p>
            <p className="mt-2 font-mono text-[0.8125rem] tracking-wide text-ink">{DEMO_CODE}</p>
          </div>
          <Spot name="check" className="w-fit">
            <WButton type="button" size="lg" variant="secondary" onClick={() => set({ checked: true })}>Check this code</WButton>
          </Spot>
          {s.checked ? <Alert variant="success">This certificate is real and still stands: Amina Mensah, Accra Student Committee, 14 hours.</Alert> : null}
        </Sheet>
      ) : null}
    </>
  ),
});

const LEFT = [
  ["Every committee meeting, or a reason given for up to 3", "6 held, 1 with a reason"],
  ["Both All Rep meetings", "2 of 2"],
  ["Took part in Awareness Month", "Confirmed by your chair"],
  ["Carried out your role", "Confirmed by your chair"],
] as const;
const rewards = exercise<{ seen: boolean; hours: boolean; reward: string | null; asked: boolean }>({
  screen: "My rewards",
  initial: () => ({ seen: false, hours: false, reward: null, asked: false }),
  steps: [
    { key: "list", say: "Open the list of what IOU asks for.", done: (s) => s.seen, auto: (s) => ({ ...s, seen: true }) },
    { key: "hours", say: "One thing is still open. See if IOU has reviewed your last log.", done: (s) => s.hours, auto: (s) => ({ ...s, hours: true }) },
    { key: "reward", say: "Everything is done. Choose a reward.", done: (s) => s.reward !== null, auto: (s) => ({ ...s, reward: "Office 365 for a year" }) },
    { key: "ask", say: "Ask for it.", done: (s) => s.asked, auto: (s) => ({ ...s, asked: true }) },
  ],
  Screen: ({ s, set }) => (
    <>
      <Sheet title="Your first six months" actions={<StatusChip label={s.hours ? "All done" : "One left"} tone={s.hours ? "pos" : "warn"} />}>
        {s.seen ? (
          <ul className="step-in grid gap-3 text-sm">
            {LEFT.map(([label, have]) => (
              <li key={label} className="flex justify-between gap-4"><span>{label}</span><span className="shrink-0 text-right text-pos">{have}</span></li>
            ))}
            <li>
              <Spot name="hours">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span>36 hours reviewed by IOU</span>
                  {s.hours ? <span className="num text-pos">37 of 36</span> : <span className="flex items-center gap-3"><span className="num text-warn">34 of 36</span><WButton type="button" variant="secondary" onClick={() => set({ hours: true })}>Check again</WButton></span>}
                </div>
              </Spot>
            </li>
          </ul>
        ) : (
          <Spot name="list" className="w-fit"><WButton type="button" variant="secondary" size="lg" onClick={() => set({ seen: true })}>Show what is needed</WButton></Spot>
        )}
      </Sheet>
      {s.hours ? (
        <Sheet title="Rewards" className="step-in mt-4">
          <Spot name="reward">
            <Choices name="demo-reward" legend="You can ask for" value={s.reward} options={["Office 365 for a year", "Student Committee ID card", "Skills workshops", "Dawah training"].map((v) => ({ value: v, label: v }))} onPick={(reward) => set({ reward })} />
          </Spot>
          <Spot name="ask" className="w-fit">
            {s.asked ? <StatusChip label="With the SC Officers" tone="warn" /> : <WButton type="button" size="lg" disabled={!s.reward} onClick={() => set({ asked: true })}>Ask for this reward</WButton>}
          </Spot>
        </Sheet>
      ) : null}
    </>
  ),
});

const REFERRAL = "https://example.org/join?ref=accra";
const qrCode = exercise<{ link: string; label: string; worded: boolean; got: boolean }>({
  screen: "QR codes",
  initial: () => ({ link: "", label: "", worded: false, got: false }),
  steps: [
    { key: "link", say: "Pick the committee's referral link. Your chair saved it here.", done: (s) => s.link !== "", auto: (s) => ({ ...s, link: REFERRAL }) },
    { key: "words", say: "Add the words to go under the code.", done: (s) => s.worded, auto: (s) => ({ ...s, label: "Study with IOU", worded: true }) },
    { key: "get", say: "Download it for the flyer.", done: (s) => s.got, auto: (s) => ({ ...s, got: true }) },
  ],
  Screen: ({ s, set }) => (
    <Sheet>
      <Spot name="link" className="grid gap-1.5">
        <p className="text-[0.8125rem] font-medium text-ink-3">Your committee&apos;s saved links</p>
        <button type="button" aria-pressed={s.link !== ""} onClick={() => set({ link: REFERRAL })} className="press grid rounded-control border border-line px-3 py-2 text-left aria-pressed:border-brand aria-pressed:bg-brand-tint">
          <span className="text-sm font-medium">Accra referral link</span>
          <span className="text-xs text-ink-3">{REFERRAL.replace("https://", "")}</span>
        </button>
      </Spot>
      {s.link ? (
        <div className="step-in grid gap-4">
          <Spot name="words">
            <Field id="demo-qr-words" label="Words under the code">
              <DemoText id="demo-qr-words" value={s.label} maxLength={40} onChange={(label) => set({ label })} onDone={() => set({ worded: s.label.trim().length > 2 })} />
              <Suggest label="Words to use" items={["Study with IOU", "Scan to join us"]} onPick={(label) => set({ label, worded: true })} />
            </Field>
          </Spot>
          <QrCard link={s.link} label={s.label} ink="blue" />
          <Spot name="get" className="w-fit justify-self-center"><WButton type="button" size="lg" disabled={!s.worded} onClick={() => set({ got: true })}>{s.got ? "Downloaded" : "Picture (PNG)"}</WButton></Spot>
        </div>
      ) : null}
    </Sheet>
  ),
});

const answer = exercise<{ read: boolean; reply: string | null }>({
  screen: "Announcements",
  initial: () => ({ read: false, reply: null }),
  ending: (s) => ({
    text: `You won't be reminded about these again. You can still change your reply until the webinar starts${s.reply === "No" ? "." : ", and it is in your calendar link."}`,
    told: `The officers see that you confirmed, and that you ${s.reply === "No" ? "can't come" : s.reply === "Maybe" ? "might come" : "are coming"}.`,
  }),
  steps: [
    { key: "read", say: "This one is urgent. Read it, then confirm.", done: (s) => s.read, auto: (s) => ({ ...s, read: true }) },
    { key: "reply", say: "Now the invitation. Can you come?", done: (s) => s.reply !== null, auto: (s) => ({ ...s, reply: "Yes" }) },
  ],
  Screen: ({ s, set }) => (
    <>
      <Sheet title="The evidence rules change on Monday" actions={<StatusChip label={s.read ? "Confirmed" : "Urgent"} tone={s.read ? "pos" : "neg"} />}>
        <p className="text-sm text-ink-2">From Monday, every log needs a photo or a file before it goes to IOU.</p>
        <Spot name="read" className="w-fit">{s.read ? <p className="step-in text-sm text-ink-2">You confirmed that you&apos;ve read this.</p> : <WButton type="button" size="lg" onClick={() => set({ read: true })}>I&apos;ve read this</WButton>}</Spot>
      </Sheet>
      <Sheet title="Webinar: writing a strong report" actions={<StatusChip label={s.reply ? `You said ${s.reply.toLowerCase()}` : "Reply needed"} tone={s.reply ? "pos" : "warn"} />}>
        <p className="text-sm text-ink-2">Thursday, 17:00 GMT. Forty minutes, with time for questions.</p>
        <Spot name="reply">
          <div role="group" aria-label="Can you come?" className="grid grid-cols-3 gap-2">{["Yes", "Maybe", "No"].map((r) => <WButton key={r} type="button" size="lg" variant={s.reply === r ? "primary" : "secondary"} aria-pressed={s.reply === r} onClick={() => set({ reply: r })}>{r}</WButton>)}</div>
        </Spot>
      </Sheet>
    </>
  ),
});

export const EXERCISES = {
  "add-your-evidence": evidence,
  "answer-a-message": answer,
  "make-a-qr-code": qrCode,
  "earn-your-rewards": rewards, "log-your-hours": log, "check-in": checkIn, "reply-to-an-event": reply, "get-a-certificate": certificate };
