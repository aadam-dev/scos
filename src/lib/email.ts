import { Resend } from "resend";
import { createAdminClient } from "@/lib/supabase/admin";

type QueueCommitteeEmailInput = {
  committeeId: string;
  subject: string;
  template: string;
  payload?: Record<string, unknown>;
};

export async function queueCommitteeEmail({
  committeeId,
  subject,
  template,
  payload = {},
}: QueueCommitteeEmailInput) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return;
  }

  const supabase = createAdminClient();
  const { data: committee } = await supabase.from("committees").select("is_sandbox").eq("id", committeeId).maybeSingle();
  if (committee?.is_sandbox) return;

  const { data: members } = await supabase
    .from("profiles")
    .select("id, email")
    .eq("committee_id", committeeId)
    .eq("membership_status", "active");

  if (!members?.length) return;

  await supabase.from("email_events").insert(
    members.map((member) => ({
      committee_id: committeeId,
      recipient_id: member.id,
      to_email: member.email,
      subject,
      template,
      payload,
      status: "queued",
    })),
  );
}

export async function sendEmailEvent(eventId: string) {
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
    throw new Error("Resend is not configured.");
  }

  const supabase = createAdminClient();
  const { data: event } = await supabase
    .from("email_events")
    .select("*")
    .eq("id", eventId)
    .single();

  if (!event || event.status !== "queued") return;

  if (String(event.to_email ?? "").endsWith("@sandbox.scos.invalid") || (event.committee_id && (await supabase.from("committees").select("is_sandbox").eq("id", event.committee_id).maybeSingle()).data?.is_sandbox)) {
    await supabase.from("email_events").update({ status: "failed", error_message: "Practice committees do not send email.", sent_at: new Date().toISOString() }).eq("id", eventId);
    return;
  }

  const resend = new Resend(process.env.RESEND_API_KEY);
  const result = await resend.emails.send({
    from: process.env.RESEND_FROM_EMAIL,
    to: event.to_email,
    subject: event.subject,
    text: renderPlainTextEmail(event.template, event.payload as Record<string, unknown>),
  });

  await supabase
    .from("email_events")
    .update({
      status: result.error ? "failed" : "sent",
      resend_message_id: result.data?.id ?? null,
      error_message: result.error?.message ?? null,
      sent_at: result.error ? null : new Date().toISOString(),
    })
    .eq("id", eventId);
}

function siteUrl() {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}

function absolute(href: unknown) {
  // Only ever a page of SCOS: an email from us must not carry somebody else's link.
  const path = typeof href === "string" && /^\/(?![/\\])/.test(href) ? href : "/notifications";
  return `${siteUrl()}${path}`;
}

const SIGN_OFF = `

You can choose which SCOS emails you receive in Profile → Notifications.`;

/**
 * The daily digest: every queued notification email for one person, sent as a
 * single message. Marks each event sent or failed.
 */
export async function sendDigest(toEmail: string, eventIds: string[]) {
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
    throw new Error("Resend is not configured.");
  }
  const supabase = createAdminClient();
  const { data: events } = await supabase
    .from("email_events")
    .select("id, payload, status")
    .in("id", eventIds)
    .eq("status", "queued");
  if (!events?.length) return;

  const lines = events.map((event) => {
    const payload = (event.payload ?? {}) as Record<string, unknown>;
    return `• ${String(payload.title ?? "SCOS update")}\n  ${String(payload.body ?? "")}\n  ${absolute(payload.href)}`;
  });

  const resend = new Resend(process.env.RESEND_API_KEY);
  const result = await resend.emails.send({
    from: process.env.RESEND_FROM_EMAIL,
    to: toEmail,
    subject: `SCOS: ${events.length} update${events.length === 1 ? "" : "s"} for you`,
    text: `Assalamu alaikum,

Here is what happened in SCOS since your last summary.

${lines.join("\n\n")}${SIGN_OFF}`,
  });

  await supabase
    .from("email_events")
    .update({
      status: result.error ? "failed" : "sent",
      resend_message_id: result.data?.id ?? null,
      error_message: result.error?.message ?? null,
      sent_at: result.error ? null : new Date().toISOString(),
    })
    .in(
      "id",
      events.map((e) => e.id),
    );
}

function renderPlainTextEmail(template: string, payload: Record<string, unknown>) {
  if (template === "notification") {
    return `Assalamu alaikum,

${String(payload.title ?? "You have a new SCOS update.")}

${String(payload.body ?? "")}

Open in SCOS: ${absolute(payload.href)}${SIGN_OFF}`;
  }

  if (template === "planned_activity_created") {
    return `Assalamu alaikum,

A new Student Committee activity has been planned.

Title: ${String(payload.title ?? "Planned activity")}
Date: ${String(payload.date ?? "To be confirmed")}
Location: ${String(payload.location ?? "To be confirmed")}

Please check SCOS for details.`;
  }

  if (template === "meeting_minutes_reminder") {
    return `Assalamu alaikum,

Meeting minutes are still pending publication.

Meeting: ${String(payload.title ?? "Committee meeting")}
Link: ${String(payload.href ?? "/admin/meetings")}

Please sign in to SCOS and publish structured minutes for the committee record.`;
  }

  return `Assalamu alaikum,

You have a new SCOS notification.

Please sign in to SCOS for details.`;
}
