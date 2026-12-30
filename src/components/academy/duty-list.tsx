import { BellRing } from "lucide-react";
import { Section } from "@/components/workspace";
import Link from "@/components/workspace/link";
import { WHENS, type Job } from "@/content/duties";

/** One job: what to do, how often, and which parts SCOS will remind them about. */
export function DutyList({ job, links = true }: { job: Job; links?: boolean }) {
  return (
    <Section id={`job-${job.key}`} title={job.key === "member" ? "Yours as a member" : `Yours as ${job.title}`} description={job.purpose}>
      <div className="grid gap-3">
        {WHENS.map((when) => {
          const duties = job.duties.filter((d) => d.when === when);
          if (!duties.length) return null;
          return (
            <div key={when} className="grid gap-1 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
              <h3 className="pt-2 text-[0.8125rem] font-medium text-ink-3">{when}</h3>
              <ul className="grid divide-y divide-line">
                {duties.map((d) => (
                  <li key={d.title} className="grid gap-0.5 py-2.5">
                    <h4 className="flex items-start justify-between gap-3 text-[0.9375rem] font-medium">
                      {d.href && links ? <Link href={d.href} className="text-brand hover:underline">{d.title}</Link> : d.title}
                      {d.prompted ? (
                        <span className="mt-1 shrink-0 text-ink-3" title="SCOS reminds you">
                          <BellRing className="size-4" aria-hidden />
                          <span className="sr-only">SCOS reminds you</span>
                        </span>
                      ) : null}
                    </h4>
                    <p className="max-w-[65ch] text-[0.875rem] text-ink-2">{d.text}</p>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <div className="grid gap-1.5 border-t border-line pt-4">
        <h3 className="text-[0.8125rem] font-medium text-ink">Good to know</h3>
        <ul className="grid max-w-[65ch] list-disc gap-1 pl-4 text-[0.875rem] text-ink-2 marker:text-ink-3">
          {job.limits.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
