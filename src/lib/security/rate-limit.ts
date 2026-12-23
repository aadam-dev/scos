import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

/** The caller's IP as Vercel reports it. Falls back to "unknown" locally. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/**
 * Count a hit and say whether it is allowed (fixed window, `public.hit_rate_limit`).
 * If the limiter itself is unavailable the request is allowed, so a database hiccup
 * never blocks a real person; the failure shows up in the server logs.
 */
export async function allowRequest(bucket: string, maxHits: number, windowSeconds: number): Promise<boolean> {
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase.rpc("hit_rate_limit", {
      bucket,
      max_hits: maxHits,
      window_seconds: windowSeconds,
    });
    if (error) {
      console.error("rate limit unavailable", error.message);
      return true;
    }
    return data !== false;
  } catch (error) {
    console.error("rate limit unavailable", error);
    return true;
  }
}

/** Public forms: five submissions per IP and three per email address each hour. */
export async function allowPublicSubmission(form: string, email: string): Promise<boolean> {
  const ip = await clientIp();
  const [byIp, byEmail] = await Promise.all([
    allowRequest(`public:${form}:ip:${ip}`, 5, 3600),
    allowRequest(`public:${form}:email:${email.trim().toLowerCase()}`, 3, 3600),
  ]);
  return byIp && byEmail;
}
