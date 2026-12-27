import { notFound } from "next/navigation";
import { CheckInScreen } from "@/components/meetings/check-in-screen";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ButtonLink, EmptyState, PageHeader, Section, WButton } from "@/components/workspace";
import { requireProfile } from "@/lib/profile";
import { qrPath } from "@/lib/qr";
import { meetingCodeMatches } from "@/lib/security/compare";
import { siteUrl } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Check-in screen | SCOS" };

/** What goes on the projector, or on a sheet by the door: a QR code that opens check-in with the code filled in. */
export default async function CheckInScreenPage({ params, searchParams }: PageProps<"/admin/meetings/[id]/check-in">) {
  const [{ id }, query] = await Promise.all([params, searchParams, requireProfile()]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: manage }, { data: meeting }] = await Promise.all([
    supabase.rpc("can_manage_meeting", { p_meeting: id }),
    supabase.from("meetings").select("id, title, location, opened_at, closed_at, session_expires_at, attendance_mode, session_code_hash").eq("id", id).maybeSingle(),
  ]);
  if (!manage || !meeting) notFound();

  const back = { href: `/meetings/${id}`, label: meeting.title };
  const code = typeof query.code === "string" ? query.code.trim().toUpperCase().slice(0, 40) : "";
  const needsCode = meeting.attendance_mode === "code";
  const known = !needsCode || (code !== "" && [code, String(query.code).trim()].some((c) => meetingCodeMatches(id, c, meeting.session_code_hash)));

  if (!meeting.opened_at || meeting.closed_at) {
    return (
      <>
        <PageHeader title="Check-in screen" back={back} />
        <Section title={meeting.title}>
          <EmptyState title={meeting.closed_at ? "This meeting is over" : "Check-in is not open yet"} action={<ButtonLink href={back.href} variant="secondary" size="sm">Go to the meeting</ButtonLink>}>
            {meeting.closed_at ? "You can still correct the register from the meeting." : "Open check-in from the meeting, then come back for the QR code."}
          </EmptyState>
        </Section>
      </>
    );
  }
  if (!known) {
    return (
      <>
        <PageHeader title="Check-in screen" back={back} />
        <Section title="Which code did you choose?" description="SCOS keeps it scrambled, so type it once to put it on the screen." className="max-w-xl">
          <form className="grid gap-4">
            <Field id="code" label="Code">
              <Input id="code" name="code" required autoComplete="off" defaultValue={code} aria-invalid={code ? true : undefined} />
            </Field>
            {code ? <p role="alert" className="text-[0.8125rem] text-neg">That is not this meeting&apos;s code.</p> : null}
            <WButton type="submit" className="justify-self-start">Show the screen</WButton>
          </form>
        </Section>
      </>
    );
  }
  const shown = needsCode ? String(query.code).trim() : null;
  const url = siteUrl(`/meetings/live${shown ? `?${new URLSearchParams({ code: shown })}` : ""}`);
  const until = meeting.session_expires_at ? new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" }).format(new Date(meeting.session_expires_at)) : null;
  return (
    <>
      <PageHeader title="Check-in screen" description="Put this on the projector, or print it for the door." back={back} />
      <CheckInScreen title={meeting.title} place={meeting.location} code={shown} until={until} qr={qrPath(url)} address={siteUrl("/meetings/live").replace(/^https?:\/\//, "")} />
    </>
  );
}
