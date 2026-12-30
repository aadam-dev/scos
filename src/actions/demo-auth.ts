"use server";

import { roleKey } from "@/content/duties";
import { takeReturnPath } from "@/lib/return-to";
import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { allowRequest, clientIp } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { personaByKey, personaSignInEnabled, type DemoPersona } from "@/lib/demo-personas";

async function findUserId(admin: ReturnType<typeof createAdminClient>, email: string) {
  const { data: profile } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
  if (profile?.id) return profile.id as string;

  for (let page = 1; page <= 5; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((user) => user.email?.toLowerCase() === email);
    if (hit) return hit.id;
    if (data.users.length < 200) break;
  }
  return null;
}

async function ensurePersona(persona: DemoPersona) {
  const admin = createAdminClient();
  let userId = await findUserId(admin, persona.email);

  if (!userId) {
    const { data, error } = await admin.auth.admin.createUser({
      email: persona.email,
      password: randomBytes(24).toString("base64url"),
      email_confirm: true,
      user_metadata: { full_name: persona.name },
    });
    if (error || !data.user) {
      throw new Error(error?.message ?? "Could not create the demo account.");
    }
    userId = data.user.id;
  }

  const { data: committee } = await admin
    .from("committees")
    .select("id")
    .eq("slug", "accra-sc")
    .maybeSingle();

  const { error: profileError } = await admin.from("profiles").upsert(
    {
      id: userId,
      email: persona.email,
      full_name: persona.name,
      role: persona.role,
      position: persona.position,
      platform_role: persona.platformRole,
      committee_id: committee?.id ?? null,
      membership_status: "active",
      joined_date: "2026-01-15",
      orientation_completed_at: new Date().toISOString(),
      details_confirmed_at: new Date().toISOString(),
      role_read: roleKey({ role: persona.role, position: persona.position, platform_role: persona.platformRole }),
    },
    { onConflict: "id" },
  );
  if (profileError) throw new Error(profileError.message);

  // A one-time token, never a password reset: resetting signs out everyone else
  // who is looking round as the same person.
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: persona.email });
  if (linkError || !link.properties) throw new Error(linkError?.message ?? "Could not prepare the demo account.");

  return { token: link.properties.hashed_token, href: persona.href };
}

/** Sign in as a seeded demo persona. Refuses when the live-data switch is on. */
export async function signInAsPersona(formData: FormData) {
  if (!personaSignInEnabled()) {
    redirect("/login?message=Demo sign-in is off. Use your committee Google account.");
  }

  const persona = personaByKey(String(formData.get("persona") || ""));
  if (!persona) redirect("/login?message=That demo role is not available.");

  if (!(await allowRequest(`demo:ip:${await clientIp()}`, 120, 600))) redirect("/login?message=Too many tries. Wait a few minutes, then try again.");

  const supabase = await createClient();
  let href: string | null = null;
  // Asking for a token cancels the one before it, so two people opening the same
  // person in the same moment can trip each other. Ask again, a little apart.
  for (let attempt = 0; attempt < 4 && !href; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 150 + Math.random() * 450));
    let session: { token: string; href: string };
    try {
      session = await ensurePersona(persona);
    } catch (error) {
      console.error("[demo sign-in]", error);
      redirect("/login?message=Demo sign-in did not complete. Try again.");
    }
    const { error } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: session.token });
    if (!error) href = session.href;
  }
  if (!href) redirect("/login?message=Demo sign-in did not complete. Try again.");

  redirect((await takeReturnPath()) ?? href);
}
