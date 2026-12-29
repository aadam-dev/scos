"use server";

import { localInputToUtc } from "@/lib/meetings/time";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionResult } from "@/lib/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireAdminProfile, requireProfile } from "@/lib/profile";
import { academyQuiz, QUIZ_PASS_PERCENT } from "@/content/academy/quiz";
import { Resend } from "resend";
import { allowPublicSubmission } from "@/lib/security/rate-limit";
import { checkUpload, looksLike, WRONG_CONTENT } from "@/lib/security/uploads";

async function notifyCommitteeAdmins(committeeId: string, subject: string, body: string) {
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) return;
  const supabase = createAdminClient();
  const { data: admins } = await supabase
    .from("profiles")
    .select("email")
    .eq("committee_id", committeeId)
    .in("role", ["chair", "secretary"])
    .eq("membership_status", "active");

  if (!admins?.length) return;
  const resend = new Resend(process.env.RESEND_API_KEY);
  await resend.emails.send({
    from: process.env.RESEND_FROM_EMAIL,
    to: admins.map((a) => a.email).filter(Boolean),
    subject,
    text: body,
  });
}

const internshipSchema = z.object({
  fullName: z.string().trim().min(2, "Write your full name.").max(120, "That name is too long."),
  email: z.email("Check your email address. It should look like name@example.com.").max(254, "That email address is too long."),
  phone: z.string().max(40, "That phone number is too long.").optional(),
  schoolProgram: z.string().max(200, "Shorten the name of your school or programme.").optional(),
  track: z.enum(["local_internship", "volunteer"]),
  availability: z.string().max(500, "Shorten your availability to 500 letters.").optional(),
  motivation: z.string().trim().min(20, "Tell us a little more about why: at least 20 letters.").max(4000, "Shorten your reason to 4,000 letters."),
  website: z.string().max(500).optional(), // honeypot
});

export async function submitInternshipApplication(formData: FormData): Promise<ActionResult> {
  const parsed = internshipSchema.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    phone: formData.get("phone") || undefined,
    schoolProgram: formData.get("schoolProgram") || undefined,
    track: formData.get("track") || "local_internship",
    availability: formData.get("availability") || undefined,
    motivation: formData.get("motivation"),
    website: formData.get("website") || undefined,
  });

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  if (parsed.data.website) {
    return { ok: true, message: "Thanks. We received your interest." };
  }
  if (!(await allowPublicSubmission("internship", parsed.data.email))) {
    return { ok: false, message: "We've had several forms from you already. Try again in an hour." };
  }

  const supabase = createAdminClient();
  const { data: committee } = await supabase
    .from("committees")
    .select("id, name")
    .or("slug.eq.accra,name.ilike.%Accra%")
    .order("created_at")
    .limit(1)
    .maybeSingle();

  if (!committee) {
    return { ok: false, message: "Committee is not ready to receive applications yet." };
  }

  const { error } = await supabase.from("internship_applications").insert({
    committee_id: committee.id,
    full_name: parsed.data.fullName,
    email: parsed.data.email,
    phone: parsed.data.phone || null,
    school_program: parsed.data.schoolProgram || null,
    track: parsed.data.track,
    availability: parsed.data.availability || null,
    motivation: parsed.data.motivation,
  });

  if (error) {
    return { ok: false, message: "Could not submit. Please try again shortly." };
  }

  await notifyCommitteeAdmins(
    committee.id,
    `New internship interest: ${parsed.data.fullName}`,
    `A new internship/volunteer interest form was submitted for ${committee.name}.

Name: ${parsed.data.fullName}
Email: ${parsed.data.email}
Track: ${parsed.data.track}

Review it in SCOS Admin > Intake.`,
  );

  return { ok: true, message: "Thanks. The Accra committee will read this and contact you." };
}

const outreachSignupSchema = z.object({
  opportunityId: z.string().uuid(),
  fullName: z.string().trim().min(2, "Write your full name.").max(120, "That name is too long."),
  email: z.email("Check your email address. It should look like name@example.com.").max(254, "That email address is too long."),
  phone: z.string().max(40, "That phone number is too long.").optional(),
  note: z.string().max(2000, "Shorten your note to 2,000 letters.").optional(),
  website: z.string().max(500).optional(),
});

export async function submitOutreachSignup(formData: FormData): Promise<ActionResult> {
  const parsed = outreachSignupSchema.safeParse({
    opportunityId: formData.get("opportunityId"),
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    phone: formData.get("phone") || undefined,
    note: formData.get("note") || undefined,
    website: formData.get("website") || undefined,
  });

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  if (parsed.data.website) {
    return { ok: true, message: "Thanks. We received your signup." };
  }
  if (!(await allowPublicSubmission("outreach", parsed.data.email))) {
    return { ok: false, message: "We've had several signups from you already. Try again in an hour." };
  }

  const supabase = createAdminClient();
  const { data: opportunity } = await supabase
    .from("outreach_opportunities")
    .select("id, committee_id, title, published")
    .eq("id", parsed.data.opportunityId)
    .eq("published", true)
    .single();

  if (!opportunity) {
    return { ok: false, message: "That opportunity is no longer open." };
  }

  const { error } = await supabase.from("outreach_signups").insert({
    opportunity_id: opportunity.id,
    committee_id: opportunity.committee_id,
    full_name: parsed.data.fullName,
    email: parsed.data.email,
    phone: parsed.data.phone || null,
    note: parsed.data.note || null,
  });

  if (error) {
    return { ok: false, message: "Could not submit signup. Try again shortly." };
  }

  await notifyCommitteeAdmins(
    opportunity.committee_id,
    `Outreach signup: ${opportunity.title}`,
    `${parsed.data.fullName} (${parsed.data.email}) signed up for ${opportunity.title}.

Review in SCOS Admin > Intake.`,
  );

  return { ok: true, message: "Thanks. The committee will contact you about next steps." };
}

export async function submitAcademyQuiz(formData: FormData) {
  const profile = await requireProfile();
  let correct = 0;
  for (const question of academyQuiz) {
    const answer = Number(formData.get(question.id));
    if (answer === question.correctIndex) correct += 1;
  }
  const score = Math.round((correct / academyQuiz.length) * 100);
  const passed = score >= QUIZ_PASS_PERCENT;

  const supabase = await createClient();
  if (passed) {
    await supabase
      .from("profiles")
      .update({
        academy_quiz_passed_at: new Date().toISOString(),
        academy_quiz_score: score,
      })
      .eq("id", profile.id);
    return redirect(`/academy?message=Passed with ${score}%. Roles unlocked.`);
  }

  await supabase
    .from("profiles")
    .update({ academy_quiz_score: score })
    .eq("id", profile.id);

  return redirect(
    `/academy?message=Score ${score}%. You need ${QUIZ_PASS_PERCENT}% to pass. Review the roles and retry.`,
  );
}

export async function updateIntakeStatus(formData: FormData) {
  const admin = await requireAdminProfile();
  const kind = String(formData.get("kind") || "");
  const id = String(formData.get("id") || "");
  const status = String(formData.get("status") || "");
  if (!["new", "contacted", "accepted", "declined"].includes(status)) {
    return redirect("/admin/intake?message=Invalid status.");
  }

  const supabase = await createClient();
  const table = kind === "internship" ? "internship_applications" : "outreach_signups";
  const { data, error } = await supabase
    .from(table)
    .update({ status })
    .eq("id", id)
    .eq("committee_id", admin.committee_id)
    .select("id");
  if (error) return redirect("/admin/intake?message=Could not update status.");
  if (!data?.length) return redirect("/admin/intake?message=That request isn't in your committee.");
  return redirect("/admin/intake?message=Status updated.");
}

const outreachOpportunitySchema = z.object({
  title: z.string().trim().min(3).max(200),
  summary: z.string().min(10).max(4000),
  location: z.string().max(300).optional(),
  hoursEstimate: z.coerce.number().optional(),
  startsOn: z.string().optional(),
  endsOn: z.string().optional(),
  published: z.boolean(),
});

export async function upsertOutreachOpportunity(formData: FormData) {
  const profile = await requireAdminProfile();
  const parsed = outreachOpportunitySchema.safeParse({
    title: formData.get("title"),
    summary: formData.get("summary"),
    location: formData.get("location") || undefined,
    hoursEstimate: formData.get("hoursEstimate") || undefined,
    startsOn: formData.get("startsOn") || undefined,
    endsOn: formData.get("endsOn") || undefined,
    published: formData.get("published") === "on",
  });
  if (!parsed.success) {
    return redirect("/admin/outreach?message=Check the opportunity fields.");
  }

  const supabase = await createClient();
  const id = String(formData.get("id") || "");
  const payload = {
    committee_id: profile.committee_id,
    title: parsed.data.title,
    summary: parsed.data.summary,
    location: parsed.data.location || null,
    hours_estimate: parsed.data.hoursEstimate ?? null,
    starts_on: parsed.data.startsOn || null,
    ends_on: parsed.data.endsOn || null,
    published: parsed.data.published,
    created_by: profile.id,
  };

  const { error } = id
    ? await supabase.from("outreach_opportunities").update(payload).eq("id", id)
    : await supabase.from("outreach_opportunities").insert(payload);

  if (error) return redirect("/admin/outreach?message=Could not save opportunity.");
  return redirect("/admin/outreach?message=Opportunity saved.");
}

/** http or https only: a "javascript:" address would run in the reader's browser. */
const webLink = z.url({ protocol: /^https?$/ }).max(1000);

const webinarSchema = z.object({
  title: z.string().trim().min(3).max(200),
  summary: z.string().min(10).max(4000),
  hostLabel: z.string().max(200).optional(),
  startsAt: z.string().min(1),
  endsAt: z.string().optional(),
  timezone: z.string().default("Africa/Accra"),
  format: z.string().default("webinar"),
  joinUrl: webLink,
  registrationUrl: webLink.optional().or(z.literal("")),
  location: z.string().max(300).optional(),
  audience: z.string().max(300).optional(),
  contactEmail: z.string().email().optional().or(z.literal("")),
  published: z.boolean(),
});

export async function upsertWebinar(formData: FormData) {
  const profile = await requireAdminProfile();
  const parsed = webinarSchema.safeParse({
    title: formData.get("title"),
    summary: formData.get("summary"),
    hostLabel: formData.get("hostLabel") || undefined,
    startsAt: formData.get("startsAt"),
    endsAt: formData.get("endsAt") || undefined,
    timezone: formData.get("timezone") || "Africa/Accra",
    format: formData.get("format") || "webinar",
    joinUrl: formData.get("joinUrl"),
    registrationUrl: formData.get("registrationUrl") || "",
    location: formData.get("location") || undefined,
    audience: formData.get("audience") || undefined,
    contactEmail: formData.get("contactEmail") || "",
    published: formData.get("published") === "on",
  });

  if (!parsed.success) {
    return { ok: false, message: "Check the webinar: it needs a name, what it is about, a start and a full joining link." };
  }

  let startsAt: string | null = null;
  let endsAt: string | null = null;
  try {
    startsAt = localInputToUtc(parsed.data.startsAt, parsed.data.timezone);
    endsAt = parsed.data.endsAt ? localInputToUtc(parsed.data.endsAt, parsed.data.timezone) : null;
  } catch {
    return { ok: false, message: "That time zone isn't recognised. Try one like Africa/Accra." };
  }
  if (!startsAt) return { ok: false, message: "Choose when it starts." };
  if (endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) return { ok: false, message: "It has to end after it starts." };

  const supabase = await createClient();
  const id = String(formData.get("id") || "");
  const payload = {
    committee_id: profile.committee_id,
    title: parsed.data.title,
    summary: parsed.data.summary,
    host_label: parsed.data.hostLabel || null,
    starts_at: startsAt,
    ends_at: endsAt,
    timezone: parsed.data.timezone,
    format: parsed.data.format,
    join_url: parsed.data.joinUrl,
    registration_url: parsed.data.registrationUrl || null,
    location: parsed.data.location || null,
    audience: parsed.data.audience || null,
    contact_email: parsed.data.contactEmail || null,
    published: parsed.data.published,
    created_by: profile.id,
  };

  const { error } = id
    ? await supabase.from("sc_webinars").update(payload).eq("id", id)
    : await supabase.from("sc_webinars").insert(payload);

  if (error) return redirect("/admin/webinars?message=Could not save webinar.");
  return redirect("/admin/webinars?message=Webinar saved.");
}

export async function deleteWebinar(formData: FormData) {
  const profile = await requireAdminProfile();
  const id = String(formData.get("id") || "");
  const supabase = await createClient();
  const { data } = await supabase
    .from("sc_webinars")
    .delete()
    .eq("id", id)
    .eq("committee_id", profile.committee_id)
    .select("id");
  if (!data?.length) return redirect("/admin/webinars?message=That webinar isn't in your committee.");
  return redirect("/admin/webinars?message=Webinar removed.");
}

const assetSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().max(2000).optional(),
  category: z.enum(["branding", "template", "project", "photo", "report", "other"]),
  yearTerm: z.string().optional(),
  tags: z.string().max(300).optional(),
});

export async function uploadCommitteeAsset(formData: FormData) {
  const profile = await requireAdminProfile();
  const parsed = assetSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description") || undefined,
    category: formData.get("category") || "other",
    yearTerm: formData.get("yearTerm") || undefined,
    tags: formData.get("tags") || undefined,
  });
  const file = formData.get("file");
  if (!parsed.success || !(file instanceof File) || file.size === 0) {
    return redirect("/admin/archive?message=Title and file are required.");
  }
  // Archive files: documents, images and zip bundles, with the extension taken from the
  // checked type rather than the file name (gap G-05).
  const isZip = file.type === "application/zip" || file.type === "application/x-zip-compressed";
  const checked = isZip
    ? file.size <= 25 * 1024 * 1024
      ? ({ ok: true, ext: "zip", mime: "application/zip" } as const)
      : ({ ok: false, message: "That file is over 25 MB." } as const)
    : checkUpload(file, "document");
  if (!checked.ok) {
    return redirect(`/admin/archive?message=${encodeURIComponent(checked.message)}`);
  }

  const supabase = await createClient();
  const ext = checked.ext;
  const path = `${profile.committee_id}/${crypto.randomUUID()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  if (!looksLike(buffer, checked.mime)) return redirect(`/admin/archive?message=${encodeURIComponent(WRONG_CONTENT)}`);
  const { error: uploadError } = await supabase.storage
    .from("committee-assets")
    .upload(path, buffer, { contentType: checked.mime });

  if (uploadError) {
    return redirect("/admin/archive?message=Upload failed.");
  }

  const { error } = await supabase.from("committee_assets").insert({
    committee_id: profile.committee_id,
    title: parsed.data.title,
    description: parsed.data.description || null,
    category: parsed.data.category,
    year_term: parsed.data.yearTerm || null,
    tags: parsed.data.tags
      ? parsed.data.tags.split(",").map((t) => t.trim()).filter(Boolean)
      : [],
    storage_path: path,
    mime_type: checked.mime,
    file_size: file.size,
    uploaded_by: profile.id,
  });

  if (error) return redirect("/admin/archive?message=Could not save asset record.");
  return redirect("/admin/archive?message=Asset uploaded.");
}

export async function archiveCommitteeAsset(formData: FormData) {
  const profile = await requireAdminProfile();
  const id = String(formData.get("id") || "");
  const supabase = await createClient();
  const { data } = await supabase
    .from("committee_assets")
    .update({ archived: true })
    .eq("id", id)
    .eq("committee_id", profile.committee_id)
    .select("id");
  if (!data?.length) return redirect("/admin/archive?message=That file isn't in your committee.");
  return redirect("/admin/archive?message=Asset archived.");
}
