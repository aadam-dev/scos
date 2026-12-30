"use server";

import { roleKey } from "@/content/duties";
import { programmeHours } from "@/content/hours-guide";
import { nextStep } from "@/lib/next-step";
import { takeReturnPath } from "@/lib/return-to";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { allowRequest, clientIp } from "@/lib/security/rate-limit";
import { getAuthProfileState, isActiveMember } from "@/lib/profile";

const emailSchema = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(200),
});

const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  bio: z.string().max(2000).optional(),
  joinedDate: z.iso.date(),
  programType: z.string().max(120).optional(),
  location: z.string().max(160).optional(),
  phone: z.string().max(40).optional(),
  preferredPositions: z.string().max(300).optional(),
});

function siteUrl() {
  return process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
}

export async function signInWithGoogle() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${siteUrl()}/auth/callback`,
      queryParams: {
        prompt: "select_account",
      },
    },
  });

  if (error || !data.url) {
    return redirect("/login?message=Could not start Google sign-in.");
  }

  return redirect(data.url);
}

export async function signIn(formData: FormData) {
  const parsed = emailSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return redirect("/login?message=Enter a valid email and password.");
  }

  // Slows password guessing. Counted per person and place, so nobody can lock somebody else out.
  const ip = await clientIp();
  const [byBoth, byIp] = await Promise.all([
    allowRequest(`signin:${ip}:${parsed.data.email.toLowerCase()}`, 8, 900),
    allowRequest(`signin:ip:${ip}`, 60, 900),
  ]);
  if (!byBoth || !byIp) return redirect("/login?message=Too many tries. Wait a few minutes, then try again.");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error || !data.user) {
    return redirect("/login?message=That email or password isn't right.");
  }

  // Straight to the right page: going by way of another leaves the wrong address in the browser.
  const { data: profile } = await supabase
    .from("profiles")
    .select("membership_status, committee_id, orientation_completed_at, details_confirmed_at")
    .eq("id", data.user.id)
    .maybeSingle();
  return redirect(nextStep(profile) ?? (await takeReturnPath()) ?? "/dashboard");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  return redirect("/login");
}

export async function updateOnboardingProfile(formData: FormData) {
  const parsed = profileSchema.safeParse({
    fullName: formData.get("fullName"),
    bio: formData.get("bio"),
    joinedDate: formData.get("joinedDate"),
    programType: formData.get("programType") || undefined,
    location: formData.get("location") || undefined,
    phone: formData.get("phone") || undefined,
    preferredPositions: formData.get("preferredPositions") || undefined,
  });

  if (!parsed.success) {
    return redirect("/onboarding?message=Complete all required fields.");
  }

  const supabase = await createClient();
  const { profile } = await getAuthProfileState();

  if (!profile || !isActiveMember(profile)) {
    return redirect("/membership");
  }

  const { error } = await supabase
    .from("profiles")
    .update({
      // Given once; after that the chair or secretary corrects them.
      ...(profile.details_confirmed_at ? {} : { full_name: parsed.data.fullName, joined_date: parsed.data.joinedDate, details_confirmed_at: new Date().toISOString() }),
      bio: parsed.data.bio || null,
      program_type: parsed.data.programType || null,
      target_hours: programmeHours(parsed.data.programType),
      location: parsed.data.location || null,
      phone: parsed.data.phone || null,
      preferred_positions: parsed.data.preferredPositions
        ? parsed.data.preferredPositions.split(",").map((item) => item.trim()).filter(Boolean)
        : [],
    })
    .eq("id", profile.id);

  if (error) {
    return redirect("/onboarding?message=Could not save profile.");
  }

  return redirect("/");
}

/** They have read what their job asks of them. Home asks again when the job changes. */
export async function markRoleRead() {
  const { profile } = await getAuthProfileState();
  if (!profile || !isActiveMember(profile)) return redirect("/membership");
  const { error } = await (await createClient()).from("profiles").update({ role_read: roleKey(profile) }).eq("id", profile.id);
  if (error) return redirect("/your-role?message=That couldn't be saved. Try again.");
  return redirect("/dashboard");
}

export async function completeOrientationChecklist(formData: FormData) {
  const acknowledged = formData.get("acknowledged") === "on";
  if (!acknowledged) {
    return redirect("/orientation?message=Confirm all checklist items before continuing.");
  }

  const supabase = await createClient();
  const { profile } = await getAuthProfileState();

  if (!profile || !isActiveMember(profile)) {
    return redirect("/membership");
  }

  await supabase
    .from("profiles")
    .update({ orientation_completed_at: new Date().toISOString(), role_read: roleKey(profile) })
    .eq("id", profile.id);

  if (profile.details_confirmed_at) return redirect("/dashboard");
  return redirect("/onboarding?message=Orientation complete. Finish your profile next.");
}
