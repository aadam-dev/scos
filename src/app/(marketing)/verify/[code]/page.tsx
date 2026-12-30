import type { Metadata } from "next";
import { BadgeCheck, CircleAlert, CircleX, SearchX, WifiOff } from "lucide-react";
import { CheckForm, CheckShell } from "@/components/certificates/check";
import { readCode, showCode, type CheckedCertificate, type Standing } from "@/lib/certificate";
import { hours, plainDate } from "@/lib/dates";
import { allowRequest, clientIp } from "@/lib/security/rate-limit";
import { exactHours } from "@/lib/service-form";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// A certificate names a person, so none of these pages belong in a search engine.
export const metadata: Metadata = { title: "Certificate check | SCOS", robots: { index: false, follow: false } };

const SAY: Record<Standing, { title: string; text: string }> = {
  valid: { title: "This certificate is genuine", text: "It was issued by SCOS, and the record behind it still holds." },
  changed: {
    title: "The record has changed since",
    text: "SCOS issued this certificate, but some of the hours on it are no longer on the member's record. Ask for a newer one.",
  },
  withdrawn: { title: "This certificate was withdrawn", text: "SCOS issued it, but it no longer stands. Please don't rely on it." },
};

export default async function CertificatePage({ params }: PageProps<"/verify/[code]">) {
  const typed = plain((await params).code);
  const code = readCode(typed);
  let found: CheckedCertificate | null = null;
  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("check_certificate", { p_code: code });
    if (error) {
      console.error("[certificate] check failed", error.message);
      return (
        <CheckShell>
          <Heading icon={<WifiOff />} title="The check couldn't be made" text="This says nothing about the certificate. Try again in a minute." />
          <CheckForm given={showCode(code)} className="mt-10" />
        </CheckShell>
      );
    }
    found = data as CheckedCertificate | null;
    if (!found) {
      const { data: signed } = (await allowRequest(`verify:${await clientIp()}`, 60, 3600)) ? await createAdminClient().rpc("check_service_form", { p_code: code }) : { data: null };
      const form = (signed as CheckedForm[] | null)?.[0];
      if (form) return <SignedForm form={form} code={code} />;
    }
  }

  if (!found) {
    return (
      <CheckShell>
        <Heading
          icon={<SearchX />}
          title="Nothing has this code"
          text="Compare it with the code on the paper. If they match, it did not come from SCOS, or it no longer stands."
        />
        <CheckForm given={code ? showCode(code) : typed.slice(0, 40)} className="mt-10" />
      </CheckShell>
    );
  }

  const say = SAY[found.standing];
  const good = found.standing === "valid";
  const facts: [string, string][] = [
    ["Committee", found.committee_name],
    ["Semester", `${plainDate(found.period_start)} to ${plainDate(found.period_end)}`],
    ["Issued", plainDate(found.issued_at)],
    ...(found.withdrawn_at ? [["Withdrawn", plainDate(found.withdrawn_at)] as [string, string]] : []),
    ["Code", showCode(code!)],
  ];
  return (
    <CheckShell>
      <Heading
        icon={good ? <BadgeCheck /> : found.standing === "withdrawn" ? <CircleX /> : <CircleAlert />}
        tone={good ? "brass" : found.standing === "withdrawn" ? "neg" : "warn"}
        title={say.title}
        text={say.text}
      />
      <section aria-label="What the certificate says" className="mt-10 overflow-hidden rounded-[20px] bg-surface shadow-[var(--shadow-window)]">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-6 p-6 sm:p-9">
          <div className="min-w-0">
            <p className="text-sm text-ink-3">Certificate of service for</p>
            <p dir="auto" className="mt-1.5 font-display text-[clamp(1.75rem,5vw,2.5rem)] leading-tight break-words text-ink">
              {found.member_name}
            </p>
          </div>
          <p className={good ? "text-ink" : "text-ink-3 line-through decoration-1"}>
            <span className="num text-[3.25rem] leading-none font-light">{hours(found.minutes)}</span>
            <span className="ml-2 text-sm">{found.minutes === 60 ? "hour" : "hours"} marked as reviewed by IOU</span>
          </p>
        </div>
        <dl className="grid gap-px border-t border-line bg-line sm:grid-cols-2">
          {facts.map(([label, value]) => (
            <div key={label} className="bg-surface px-6 py-4 last:odd:sm:col-span-2 sm:px-9">
              <dt className="text-[0.8125rem] text-ink-3">{label}</dt>
              <dd className={label === "Code" ? "mt-0.5 font-mono text-[0.9375rem] text-ink" : "mt-0.5 text-[0.9375rem] text-ink"}>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      {found.newer ? <p className="mt-5 text-[0.9375rem] text-ink-2">The member has a newer certificate for this semester, with their latest hours.</p> : null}
      <p className="mt-5 max-w-[62ch] text-[0.9375rem] leading-relaxed text-ink-2">
        Check that the name and hours here match the certificate in front of you. This is the committee&apos;s own record, kept in SCOS. Decisions on community service credit are made by the university.
      </p>
      <CheckForm className="mt-12 border-t border-line pt-8" label="Check another certificate" />
    </CheckShell>
  );
}

interface CheckedForm { student_name: string; organisation: string; starts_on: string; ends_on: string; minutes: number; supervisor_name: string; signed_at: string }

/** A supervisor form, for whoever at IOU holds the paper. */
function SignedForm({ form, code }: { form: CheckedForm; code: string }) {
  const facts = [["Organisation", form.organisation], ["Dates", `${plainDate(form.starts_on)} to ${plainDate(form.ends_on)}`], ["Signed by", form.supervisor_name], ["Signed on", plainDate(form.signed_at)], ["Code", showCode(code)]];
  return (
    <CheckShell>
      <Heading icon={<BadgeCheck />} tone="brass" title="This form was signed in SCOS" text="Check that the details here match the supervisor form in front of you." />
      <section aria-label="What the form says" className="mt-10 overflow-hidden rounded-[20px] bg-surface shadow-[var(--shadow-window)]">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-6 p-6 sm:p-9">
          <div className="min-w-0"><p className="text-sm text-ink-3">Supervisor evaluation form for</p><p dir="auto" className="mt-1.5 font-display text-[clamp(1.75rem,5vw,2.5rem)] leading-tight break-words text-ink">{form.student_name}</p></div>
          <p className="text-ink"><span className="num text-[3.25rem] leading-none font-light">{exactHours(form.minutes)}</span><span className="ml-2 text-sm">hours worked</span></p>
        </div>
        <dl className="grid gap-px border-t border-line bg-line sm:grid-cols-2">
          {facts.map(([label, value]) => <div key={label} className="bg-surface px-6 py-4 last:odd:sm:col-span-2 sm:px-9"><dt className="text-[0.8125rem] text-ink-3">{label}</dt><dd dir="auto" className={label === "Code" ? "mt-0.5 font-mono text-[0.9375rem] text-ink" : "mt-0.5 text-[0.9375rem] break-words text-ink"}>{value}</dd></div>)}
        </dl>
      </section>
      <CheckForm className="mt-12 border-t border-line pt-8" label="Check another code" />
    </CheckShell>
  );
}

/** The address as typed. A garbled one is simply not a code, never an error. */
function plain(part: string) {
  try {
    return decodeURIComponent(part);
  } catch {
    return "";
  }
}

function Heading({ icon, title, text, tone = "ink" }: { icon: React.ReactNode; title: string; text: string; tone?: "brass" | "neg" | "warn" | "ink" }) {
  const ink = { brass: "bg-brass text-white", neg: "bg-neg text-white", warn: "bg-warn text-white", ink: "bg-ink text-bg" }[tone];
  return (
    <div className="flex flex-col items-start gap-5 sm:flex-row sm:gap-6">
      <span className={`grid size-14 shrink-0 place-items-center rounded-full [&_svg]:size-7 ${ink}`} aria-hidden>
        {icon}
      </span>
      <div>
        <h1 className="font-display text-[clamp(2rem,5vw,3rem)] leading-[1.08] text-balance text-ink">{title}</h1>
        <p className="mt-3 max-w-[52ch] text-[1.0625rem] leading-relaxed text-ink-2">{text}</p>
      </div>
    </div>
  );
}
