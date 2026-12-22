import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/security/compare";
import { createAdminClient } from "@/lib/supabase/admin";
import { processMeetingMinutesReminders } from "@/lib/cron/meeting-minutes-reminders";
import { sendDigest, sendEmailEvent } from "@/lib/email";

const authorized = cronAuthorized;

export async function GET(request: Request) {
  return POST(request);
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  }

  const supabase = createAdminClient();
  const { data: events } = await supabase
    .from("email_events")
    .select("id, template, to_email")
    .eq("status", "queued")
    .lte("scheduled_for", new Date().toISOString())
    .order("scheduled_for", { ascending: true })
    .limit(200);

  // Notification emails for the same person go out as one digest.
  const digests = new Map<string, string[]>();
  let failed = 0;
  for (const event of events ?? []) {
    if (event.template === "notification" && event.to_email) {
      digests.set(event.to_email, [...(digests.get(event.to_email) ?? []), event.id]);
      continue;
    }
    try {
      await sendEmailEvent(event.id);
    } catch {
      failed += 1;
    }
  }
  for (const [to, ids] of digests) {
    try {
      if (ids.length === 1) await sendEmailEvent(ids[0]);
      else await sendDigest(to, ids);
    } catch {
      failed += 1;
    }
  }

  const minutesReminders = await processMeetingMinutesReminders();

  return NextResponse.json({
    processed: events?.length ?? 0,
    digests: digests.size,
    failed,
    minutesReminders,
  });
}
