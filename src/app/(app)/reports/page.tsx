import { Award, FileSpreadsheet, FileText } from "lucide-react";
import { ButtonLink, DataTable, Metric, MetricGroup, PageHeader, Section, TwoColumn } from "@/components/workspace";
import { getMySemesterStats } from "@/lib/data";
import { hours, shortDate } from "@/lib/dates";
import { myCertificate } from "@/lib/certificate";
import { myLogs } from "@/lib/home";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "My reports | SCOS" };

export default async function ReportsPage() {
  const profile = await requireProfile();
  const [stats, logs, certificate] = await Promise.all([getMySemesterStats(), myLogs(profile.id), createClient().then((s) => myCertificate(s, profile))]);
  const files = [
    { icon: <FileText />, title: "Community service report", text: "Your logbook on letterhead, with a running total and lines for the chair and secretary to sign.", href: `/api/reports/${profile.id}`, label: "Download PDF", check: null },
    { icon: <Award />, title: "Certificate", text: certificate.text, href: certificate.ready ? "/api/exports/certificate" : null, label: "Download PDF", check: certificate.code },
    { icon: <FileSpreadsheet />, title: "Logbook spreadsheet", text: "Every entry in Excel, for your own records.", href: "/api/exports/individual-logbook", label: "Download Excel", check: null },
  ];
  return (
    <>
      <PageHeader title="My reports" description="Your service on paper, ready to send. IOU gives the final word on hours, outside SCOS." />
      <TwoColumn
        sideFirstOnMobile
        main={
          <Section id="preview" title="What goes in" description="The same entries, in the same order, as the report">
            <MetricGroup>
              <Metric label="Hours claimed" value={Number(stats.total_hours).toLocaleString("en-GB", { maximumFractionDigits: 1 })} context="This semester" />
              <Metric label="Attendance" value={Math.round(Number(stats.attendance_rate))} unit="%" />
              <Metric label="Entries" value={logs.length} />
            </MetricGroup>
            <DataTable
              caption="Entries in your report"
              minWidth="30rem"
              empty="Nothing logged yet. Your report fills up as you log activities."
              columns={[{ label: "Activity" }, { label: "Date" }, { label: "Category", hideBelow: "lg" }, { label: "Hours", align: "right" }]}
              rows={logs.map((l) => ({ key: l.id, cells: [l.title, shortDate(l.date), l.category, hours(l.minutes)] }))}
              footer={logs.length ? ["Total", "", "", hours(logs.reduce((n, l) => n + l.minutes, 0))] : undefined}
            />
          </Section>
        }
        side={
          <Section id="download" title="Download">
            <ul role="list" className="grid divide-y divide-line">
              {files.map((f) => (
                <li key={f.title} className="grid gap-3 py-4 first:pt-0 last:pb-0">
                  <div className="flex gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-brand-soft text-brand [&_svg]:size-5" aria-hidden>
                      {f.icon}
                    </span>
                    <div className="grid gap-0.5">
                      <h3 className="text-sm font-medium">{f.title}</h3>
                      <p className="text-[0.8125rem] text-ink-3">{f.text}</p>
                    </div>
                  </div>
                  {f.href ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <ButtonLink href={f.href} prefetch={false} variant="secondary" size="sm">
                        {f.label}
                      </ButtonLink>
                      {f.check ? (
                        <ButtonLink href={`/verify/${f.check}`} variant="quiet" size="sm">
                          See its check page
                        </ButtonLink>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          </Section>
        }
      />
    </>
  );
}
