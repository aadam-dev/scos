import type { Metadata } from "next";
import Link from "next/link";
import { FilmPlayer } from "@/components/demo/film";
import { RolePicker } from "@/components/demo/role-picker";
import { buttonClass } from "@/components/workspace/button";
import { USE_CASES } from "@/content/demo/use-cases";
import { filmBySlug, OVERVIEW } from "@/content/films";

export const metadata: Metadata = {
  title: "Try SCOS | Student Committee Operating System",
  description: "See how SCOS helps Student Committees, then try each task yourself. No account, and nothing is saved.",
};

const FLOWS: { title: string; steps: [string, string][] }[] = [
  {
    title: "From an afternoon's work to a certificate",
    steps: [
      ["Log it", "A member writes down what they did and adds proof."],
      ["Check it", "The chair or secretary looks at the proof."],
      ["Send it", "The logbook goes to IOU. SCOS records that it was sent."],
      ["IOU decides", "The committee notes IOU's answer beside each log."],
      ["Certificate", "It counts only reviewed hours, and anyone can check its code."],
    ],
  },
  {
    title: "Awareness Month, from first activity to results",
    steps: [
      ["Collect", "Members add evidence as they go."],
      ["Report", "Each committee submits one report before the deadline."],
      ["Review", "SC Officers accept it, or return it with a note."],
      ["Judge", "A panel scores every accepted report on the same questions."],
      ["Results", "The all-rep meeting agrees the ranking, then it is published."],
    ],
  },
];

const QUESTIONS: [string, string][] = [
  ["Does SCOS approve service hours?", "No. Members claim hours, committees check the proof, and IOU decides. Certificates count only hours marked as reviewed by IOU."],
  ["Is this an IOU product?", "No. It is an independent project built for Student Committees, and its documents say so."],
  ["Who can see a member's records?", "Their own committee can see their logs. Only the member, the chair and the secretary see the proof, and SC Officers do once a log has been sent to IOU. Public pages never name members."],
  ["Can someone change the record?", "A log can be corrected before it is sent. Every change stays in the history, which nobody can edit. A closed semester can only be reopened by an SC Officer, with a reason."],
  ["What happens when a chair leaves?", "The record stays with the committee. The outgoing chair closes the semester, and the next one starts with everything in place."],
  ["Do judges need an account?", "No. An SC Officer sends each judge a private link. It opens only the reports they are judging, and it can be cancelled."],
  ["Does it work on a phone?", "Yes, everything does. If you lose your connection while writing a log, it is kept on the phone and sent later."],
  ["Which languages?", "The menus have English, French and Arabic. The rest is in English for now."],
];

export default function DemoPage() {
  const overview = filmBySlug(OVERVIEW);
  return (
    <div className="bg-bg text-ink">
      <section className="mx-auto max-w-6xl px-4 pt-14 pb-12 sm:px-6 sm:pt-20 lg:px-8">
        <div className="grid items-end gap-x-12 gap-y-6 lg:grid-cols-[1.25fr_0.75fr]">
          <h1 className="heading-hero max-w-[14ch]">Try SCOS before you use it</h1>
          <div className="grid gap-5 lg:pb-2">
            <p className="max-w-[46ch] text-lg leading-relaxed text-ink-2">
              SCOS keeps a Student Committee&apos;s hours, meetings, events and Awareness Month in one place. Watch how it works, then do it yourself. No account, and nothing is saved.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <a href="#try" className={buttonClass("primary", "lg", "bg-[var(--iou-deep)]! text-white!")}>Try it yourself</a>
              <Link href="/contact" className={buttonClass("secondary", "lg")}>Ask a question</Link>
            </div>
          </div>
        </div>
        {overview ? <FilmPlayer film={overview} className="mt-10" /> : null}
      </section>

      <section id="try" aria-labelledby="try-title" className="scroll-mt-16 border-t border-line bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <h2 id="try-title" className="font-display text-[clamp(1.875rem,4vw,2.75rem)] leading-tight text-balance">Which one are you?</h2>
          <p className="mt-3 mb-7 max-w-[60ch] text-ink-2">{USE_CASES.length} short exercises, one or two minutes each. Each shows you what to press, or does it for you.</p>
          <RolePicker />
        </div>
      </section>

      <section aria-labelledby="flow-title" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
        <h2 id="flow-title" className="font-display text-[clamp(1.875rem,4vw,2.75rem)] leading-tight text-balance">How it fits together</h2>
        <div className="mt-8 grid gap-12">
          {FLOWS.map((f) => (
            <div key={f.title}>
              <h3 className="text-[1.0625rem] font-medium">{f.title}</h3>
              <ol className="mt-5 grid gap-5 md:grid-cols-5 md:gap-4">
                {f.steps.map(([name, text], i) => (
                  <li key={name} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 md:grid-cols-1 md:gap-y-3">
                    <span aria-hidden className="num grid size-8 place-items-center rounded-full bg-brand-soft text-sm font-medium text-brand-strong">{i + 1}</span>
                    <span className="grid content-start gap-1"><span className="font-medium">{name}</span><span className="text-sm text-ink-2">{text}</span></span>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="questions-title" className="border-t border-line bg-surface">
        <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-6 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[0.7fr_1.3fr] lg:px-8">
          <div>
            <h2 id="questions-title" className="font-display text-[clamp(1.875rem,4vw,2.75rem)] leading-tight text-balance">Questions people ask</h2>
            <p className="mt-3 text-ink-2">Something else? <Link href="/contact" className="underline underline-offset-2 hover:text-ink">Write to us</Link>.</p>
          </div>
          <div className="border-t border-line">
            {QUESTIONS.map(([q, a]) => (
              <details key={q} className="group border-b border-line">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-3.5 font-medium outline-offset-4 [&::-webkit-details-marker]:hidden">
                  {q}
                  <span aria-hidden className="text-xl font-light text-ink-3 transition-transform duration-150 group-open:rotate-45">+</span>
                </summary>
                <p className="max-w-[68ch] pb-5 text-ink-2">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
