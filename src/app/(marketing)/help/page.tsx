import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ButtonLink } from "@/components/workspace/button";
import { USE_CASES } from "@/content/demo/use-cases";

export const metadata: Metadata = {
  title: "Help | SCOS",
  description: "Short answers, and a practice run for each job in SCOS.",
};

const TOPICS: { title: string; slugs: string[] }[] = [
  { title: "Your hours", slugs: ["log-your-hours", "get-a-certificate", "earn-your-rewards"] },
  { title: "Meetings and events", slugs: ["check-in", "reply-to-an-event", "schedule-a-meeting", "write-the-minutes", "publish-an-event"] },
  { title: "Running a committee", slugs: ["send-logs-to-iou", "record-a-visit", "awareness-report", "ask-the-officers", "close-the-semester"] },
  { title: "Money", slugs: ["record-an-expense", "ask-for-funding"] },
];

const ANSWERS: [string, string][] = [
  ["I can't sign in with Google", "Use the Google account your committee has on its list. If Google shows an error, close the window and try again, or open SCOS in Chrome or Safari instead of inside WhatsApp."],
  ["I signed in, but I only see a page about joining", "Your account isn't linked to a committee yet. Choose your committee and ask to join. The chair or secretary approves you."],
  ["A photo or file won't upload", "Check that it is a photo or a PDF and not too large. A screenshot of the photo is usually small enough. What you typed stays on the page."],
  ["I wrote a log with no internet", "It waits on your phone and is sent when you are back online. Open SCOS once you have a connection."],
  ["Something is missing or wrong", "Tell your chair or secretary first: they can correct most records. If it still isn't right, contact us."],
];

export default function HelpPage() {
  const byslug = new Map(USE_CASES.map((u) => [u.slug as string, u]));
  return (
    <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:py-20">
      <h1 className="text-4xl font-semibold tracking-tight text-ink">Help</h1>
      <p className="mt-3 max-w-[60ch] text-lg text-ink-2">Try a job for yourself with made-up records, or find a quick answer below. Inside SCOS, the Guide button walks you through each page.</p>

      <div className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
        {TOPICS.map((t) => (
          <section key={t.title} aria-label={t.title}>
            <h2 className="text-lg font-semibold text-ink">{t.title}</h2>
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {t.slugs.map((slug) => (
                <li key={slug}>
                  <Link href={`/demo/${slug}`} className="flex min-h-11 items-center justify-between gap-3 py-2 text-ink-2 hover:text-ink">
                    {byslug.get(slug)?.title} <ArrowRight className="size-4 shrink-0 text-ink-3" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <section className="mt-14" aria-labelledby="answers">
        <h2 id="answers" className="text-2xl font-semibold tracking-tight text-ink">Quick answers</h2>
        <div className="mt-4 divide-y divide-line border-y border-line">
          {ANSWERS.map(([q, a]) => (
            <details key={q} className="group py-1">
              <summary className="flex min-h-11 cursor-pointer items-center font-medium text-ink">{q}</summary>
              <p className="max-w-[68ch] pb-4 text-ink-2">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <div className="mt-12 flex flex-wrap items-center gap-4">
        <ButtonLink href="/contact" size="lg">Contact us</ButtonLink>
        <Link href="/demo" className="text-sm font-medium text-brand-strong underline underline-offset-4">See the whole demo</Link>
      </div>
    </div>
  );
}
