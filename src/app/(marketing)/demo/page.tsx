import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Play } from "lucide-react";
import { ChapterFilm } from "@/components/demo/chapters";
import { Flow } from "@/components/demo/flow";
import { Journey } from "@/components/demo/journey";
import { RolePicker } from "@/components/demo/role-picker";
import { SectionNav } from "@/components/demo/section-nav";
import { buttonClass } from "@/components/workspace/button";
import { ASK, FOR_YOU, PROBLEMS, QUESTIONS, SECTIONS, TRUST } from "@/content/demo/case";
import { USE_CASES } from "@/content/demo/use-cases";
import { filmBySlug, OVERVIEW } from "@/content/films";

export const metadata: Metadata = {
  title: "What SCOS does | Student Committee Operating System",
  description: "One structured place for the Student Committees' work, and one dashboard for the SC Officers. Watch it, then try it. No account needed.",
};

const wrap = "mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8";
const h2 = "font-display text-[clamp(1.875rem,4vw,2.75rem)] leading-tight text-balance";
const lead = "mt-3 max-w-[60ch] text-[1.0625rem] text-ink-2";
const deep = "bg-[var(--iou-deep)]! text-white!";

export default function DemoPage() {
  const overview = filmBySlug(OVERVIEW)!;
  return (
    <div className="bg-bg text-ink">
      <section className="mx-auto max-w-6xl px-4 pt-12 pb-12 sm:px-6 sm:pt-16 lg:px-8">
        <div className="grid items-end gap-x-12 gap-y-6 lg:grid-cols-[1.25fr_0.75fr]">
          <h1 className="heading-hero max-w-[15ch]">Every committee&apos;s work, in one place</h1>
          <div className="grid gap-5 lg:pb-2">
            <p className="max-w-[46ch] text-lg leading-relaxed text-ink-2">
              The Student Committee Operating System (SCOS) gives IOU&apos;s Student Committees one structured way to record, report and follow up their work, and gives SC Officers one dashboard to see it all.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <a href="#film" className={buttonClass("primary", "lg", deep)}><Play aria-hidden className="fill-current" /> Watch the video</a>
              <a href="#try" className={buttonClass("secondary", "lg")}>Try it yourself</a>
            </div>
          </div>
        </div>
        <div className="mt-10"><ChapterFilm film={overview} /></div>
      </section>

      <SectionNav items={SECTIONS} />

      <section id="why" aria-labelledby="why-title" className={`${wrap} scroll-mt-28`}>
        <div className="grid items-start gap-x-12 gap-y-8 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <h2 id="why-title" className={h2}>The work gets done. Collecting it is the hard part</h2>
            <p className={lead}>In Awareness Month, members send photos and updates to WhatsApp. Someone has to find them, ask for what is missing, and turn it all into a report.</p>
            <p className={lead}>WhatsApp is good for talking. It was never made to collect work, track it or report on it.</p>
          </div>
          <Flow />
        </div>
        <h3 className="mt-16 font-display text-[1.75rem] leading-tight">The rest of the committee&apos;s work, in the same place</h3>
        <dl className="mt-6 border-t border-line">
          {PROBLEMS.map((p) => (
            <div key={p.what} className="grid gap-x-8 gap-y-2.5 border-b border-line py-5 md:grid-cols-[0.55fr_1fr_1fr]">
              <dt className="text-[1.0625rem] font-medium">{p.what}</dt>
              <dd className="text-ink-2"><span className="block text-xs text-ink-3">Today</span>{p.today}</dd>
              <dd><span className="block text-xs font-medium text-brand-strong">With SCOS</span>{p.scos}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="how" aria-labelledby="how-title" className="scroll-mt-28 border-t border-line">
        <div className={wrap}>
          <h2 id="how-title" className={h2}>Put in once, followed to the end</h2>
          <p className={`${lead} mb-9`}>Follow one activity, from a member&apos;s phone to the published result.</p>
          <Journey />
        </div>
      </section>

      <section id="for-you" aria-labelledby="for-you-title" className="scroll-mt-28 border-t border-line bg-surface">
        <div className={wrap}>
          <h2 id="for-you-title" className={h2}>What you would get</h2>
          <div className="mt-10 grid gap-14 sm:gap-20">
            {FOR_YOU.map((r, i) => (
              <article key={r.role} className="grid items-center gap-x-12 gap-y-6 lg:grid-cols-2">
                <div className={i % 2 ? "lg:order-2" : undefined}>
                  <h3 className="font-display text-[1.75rem] leading-tight">{r.title}</h3>
                  <ul className="mt-4 grid gap-3">
                    {r.points.map((p) => <li key={p} className="grid grid-cols-[0.5rem_minmax(0,1fr)] gap-3 text-ink-2"><span aria-hidden className="mt-[0.6em] size-1.5 rounded-full bg-brand" />{p}</li>)}
                  </ul>
                  <Link href={`/demo/${r.first}`} className={buttonClass(i ? "secondary" : "primary", "lg", i ? "mt-6" : `mt-6 ${deep}`)}>{r.go} <ArrowRight aria-hidden /></Link>
                </div>
                <Image src={`/demo/${r.picture}.jpg`} alt={r.alt} width={1200} height={800} sizes="(min-width: 1024px) 34rem, 100vw" className="h-auto w-full rounded-[18px] max-sm:aspect-[8/7] max-sm:object-cover max-sm:object-left-top border border-line shadow-[0_24px_60px_-40px_oklch(0.2_0.04_265)]" />
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="trust" aria-labelledby="trust-title" className={`${wrap} scroll-mt-28`}>
        <div className="grid gap-x-12 gap-y-9 lg:grid-cols-[1.2fr_0.8fr]">
          <div>
            <h2 id="trust-title" className={h2}>Can it be trusted?</h2>
            <dl className="mt-7 border-t border-line">
              {TRUST.map((t) => <div key={t.title} className="border-b border-line py-4.5"><dt className="font-medium">{t.title}</dt><dd className="mt-1 max-w-[60ch] text-ink-2">{t.text}</dd></div>)}
            </dl>
          </div>
          <div className="grid content-start gap-5">
            <div className="rounded-panel bg-[var(--iou-deep)] p-6 text-white">
              <h3 className="text-[1.0625rem] font-medium">Where it stands today</h3>
              <p className="mt-2 text-white/90">SCOS is built and tested. No committee uses it yet. We want your view first.</p>
            </div>
          </div>
        </div>
      </section>

      <section id="try" aria-labelledby="try-title" className="scroll-mt-28 border-t border-line bg-surface">
        <div className={wrap}>
          <h2 id="try-title" className={h2}>Now try it. Which one are you?</h2>
          <p className={`${lead} mb-7`}>{USE_CASES.length} short exercises, one or two minutes each. Each one shows you what to press, or does it for you. No account, and nothing is saved.</p>
          <p className="mb-7 max-w-[60ch] text-ink-2">To use the real screens, <Link href="/login" className="font-medium text-ink underline-offset-4 hover:underline">sign in with Google</Link>. If you are not on a committee list yet, you can open a practice committee and switch between the jobs.</p>
          <RolePicker />
        </div>
      </section>

      <section id="questions" aria-labelledby="questions-title" className="scroll-mt-28 border-t border-line">
        <div className={`${wrap} grid gap-x-12 gap-y-6 lg:grid-cols-[0.7fr_1.3fr]`}>
          <h2 id="questions-title" className={h2}>Questions people ask</h2>
          <div className="border-t border-line">
            {QUESTIONS.map(([q, a]) => (
              <details key={q} className="group border-b border-line">
                <summary data-visit="scos.question" data-visit-detail={q} className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-3.5 font-medium outline-offset-4 [&::-webkit-details-marker]:hidden">
                  {q}
                  <span aria-hidden className="text-xl font-light text-ink-3 transition-transform duration-150 group-open:rotate-45">+</span>
                </summary>
                <p className="max-w-[68ch] pb-5 text-ink-2">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="ask-title" className="bg-[var(--iou-deep)] text-white">
        <div className={wrap}>
          <h2 id="ask-title" className={h2}>What we are asking of you</h2>
          <ol className="mt-8 grid gap-6 md:grid-cols-3 md:gap-8">
            {ASK.map(([name, text], i) => (
              <li key={name} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3">
                <span aria-hidden className="num grid size-8 place-items-center rounded-full bg-white/15 text-sm font-medium">{i + 1}</span>
                <span className="grid content-start gap-1"><span className="text-[1.0625rem] font-medium">{name}</span><span className="text-white/85">{text}</span></span>
              </li>
            ))}
          </ol>
          <div className="mt-9 flex flex-wrap gap-2.5">
            <Link href="/contact" data-visit="scos.contact" data-visit-detail="from the demo page" className={buttonClass("secondary", "lg", "border-transparent! bg-white! text-[#0d1b3d]!")}>Tell us what you think</Link>
            <a href="#try" className={buttonClass("quiet", "lg", "border border-white/40! text-white! hover:bg-white/10!")}>Try it first</a>
          </div>
        </div>
      </section>
    </div>
  );
}
