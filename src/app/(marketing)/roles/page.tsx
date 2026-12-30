import type { Metadata } from "next";
import Link from "next/link";
import { JOBS } from "@/content/duties";

export const metadata: Metadata = {
  title: "Who does what in a Student Committee",
  description: "Every role in an IOU Student Committee, and what each one is responsible for.",
};

export default function RolesPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
      <div className="max-w-2xl">
        <h1 className="text-4xl font-semibold tracking-[-0.02em] text-balance text-ink md:text-5xl">Who does what in a Student Committee</h1>
        <p className="mt-4 text-lg leading-relaxed text-ink-2">
          Each job has its own list, so nothing is left for someone else to remember. In SCOS, people see their own list and are reminded about most of it.
        </p>
      </div>
      <div className="mt-12 border-t border-line">
        {JOBS.map((job) => (
          <article key={job.key} id={job.key.replaceAll("_", "-")} className="grid scroll-mt-24 gap-x-10 gap-y-5 border-b border-line py-10 md:grid-cols-[16rem_minmax(0,1fr)]">
            <div>
              <h2 className="text-2xl font-semibold tracking-[-0.015em] text-ink">{job.title}</h2>
              <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-2">{job.purpose}</p>
            </div>
            <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
              {job.duties.map((d) => (
                <li key={d.title}>
                  <h3 className="text-[0.9375rem] font-medium text-ink">{d.title}</h3>
                  <p className="mt-0.5 text-sm leading-relaxed text-ink-2">{d.text}</p>
                  <p className="mt-0.5 text-[0.8125rem] text-ink-3">{d.when}</p>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
      <p className="mt-10 text-[0.9375rem] text-ink-2">
        Try each role without an account on the <Link href="/demo" className="font-medium text-brand-strong underline underline-offset-4">demo page</Link>.
      </p>
    </div>
  );
}
