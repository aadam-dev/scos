"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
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
  const password = randomBytes(24).toString("base64url");
  let userId = await findUserId(admin, persona.email);

  if (!userId) {
    const { data, error } = await admin.auth.admin.createUser({
      email: persona.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: persona.name },
    });
    if (error || !data.user) {
      throw new Error(error?.message ?? "Could not create the demo account.");
    }
    userId = data.user.id;
  } else {
    const { error } = await admin.auth.admin.updateUserById(userId, {
      password,
      email_confirm: true,
      user_metadata: { full_name: persona.name },
    });
    if (error) throw new Error(error.message);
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
    },
    { onConflict: "id" },
  );
  if (profileError) throw new Error(profileError.message);

  return { email: persona.email, password, href: persona.href };
}

/** Sign in as a seeded demo persona. Refuses when the live-data switch is on. */
export async function signInAsPersona(formData: FormData) {
  if (!personaSignInEnabled()) {
    redirect("/login?message=Demo sign-in is off. Use your committee Google account.");
  }

  const persona = personaByKey(String(formData.get("persona") || ""));
  if (!persona) redirect("/login?message=That demo role is not available.");

  let session: { email: string; password: string; href: string };
  try {
    session = await ensurePersona(persona);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Could not prepare the demo account.";
    redirect(`/login?message=${encodeURIComponent(detail)}`);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: session.email,
    password: session.password,
  });
  if (error) redirect("/login?message=Demo sign-in did not complete. Try again.");

  redirect(session.href);
}
