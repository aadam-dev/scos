"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

/** A device that wants phone alerts. The database accepts only the browsers' own push services. */
const device = z.object({ endpoint: z.url().max(1000), p256dh: z.string().regex(/^[\w-]{60,120}$/), auth: z.string().regex(/^[\w-]{16,40}$/) });

export async function savePushDevice(input: unknown): Promise<ActionResult> {
  const d = device.safeParse(input);
  if (!d.success) return { ok: false, message: "This browser sent something SCOS doesn't recognise." };
  const { error } = await (await createClient()).rpc("save_push_device", { p_endpoint: d.data.endpoint, p_p256dh: d.data.p256dh, p_auth: d.data.auth });
  return error ? { ok: false, message: "Alerts couldn't be switched on. Try again." } : { ok: true, message: "Alerts are on for this device." };
}

export async function dropPushDevice(endpoint: string): Promise<void> {
  if (!z.url().max(1000).safeParse(endpoint).success) return;
  await (await createClient()).rpc("drop_push_device", { p_endpoint: endpoint });
}
