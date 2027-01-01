"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthProfileState } from "@/lib/profile";

const HOME: Record<string, string> = {
  member: "/dashboard",
  chair: "/admin",
  secretary: "/admin",
  treasurer: "/finance",
  officer: "/officer",
};

async function call(fn: "enter_sandbox" | "reset_sandbox" | "leave_sandbox" | "switch_sandbox_role", view?: string) {
  const { user, profile } = await getAuthProfileState();
  if (!user || !profile) redirect("/login");
  const supabase = await createClient();
  const { error } = view ? await supabase.rpc(fn, { p_view: view }) : await supabase.rpc(fn);
  if (error) {
    const back = profile.sandbox_view ? "/dashboard" : "/membership";
    redirect(`${back}?message=${encodeURIComponent(error.message)}`);
  }
}

export async function enterSandbox() {
  await call("enter_sandbox");
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function switchSandboxRole(formData: FormData) {
  const view = String(formData.get("view") ?? "");
  if (!HOME[view]) redirect("/dashboard");
  await call("switch_sandbox_role", view);
  revalidatePath("/", "layout");
  redirect(HOME[view]!);
}

export async function resetSandbox() {
  await call("reset_sandbox");
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function leaveSandbox() {
  await call("leave_sandbox");
  revalidatePath("/", "layout");
  redirect("/membership");
}
