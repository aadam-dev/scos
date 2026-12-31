import { sendNotification } from "web-push";
import { siteUrl } from "@/lib/site-url";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Phone alerts. `claim_pushes` hands every fresh notification out once, however
 * many requests ask together; each goes to all of that person's devices. The
 * payload is encrypted for the device, so the browser's push service can't read it.
 */
type Claimed = { device: string; endpoint: string; p256dh: string; auth: string; title: string; body: string | null; href: string | null; tag: string; unread: number };

export const pushReady = () => Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY);
export const pushKey = () => (pushReady() ? process.env.VAPID_PUBLIC_KEY! : null);

export function pushPayload(n: Pick<Claimed, "title" | "body" | "href" | "tag" | "unread">) {
  const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
  // Only ever a page of SCOS.
  const href = n.href && /^\/(?![/\\])/.test(n.href) ? n.href : "/notifications";
  return JSON.stringify({ title: cut(n.title, 120), body: cut(n.body ?? "", 240), href, tag: n.tag, unread: Number(n.unread) });
}

export async function sendPushes(): Promise<number> {
  if (!pushReady()) return 0;
  const db = createAdminClient();
  const vapidDetails = { subject: siteUrl("/").startsWith("https://") ? siteUrl("/") : "https://scos.invalid", publicKey: process.env.VAPID_PUBLIC_KEY!, privateKey: process.env.VAPID_PRIVATE_KEY! };
  let sent = 0;
  const missed = new Set<string>();
  const reached = new Set<string>();
  // One that reached none of a person's devices is offered again to the next run, for up to an hour.
  const finish = async () => {
    const again = [...missed].filter((id) => !reached.has(id));
    if (again.length) await db.from("notifications").update({ pushed_at: null }).in("id", again);
    return sent;
  };
  for (let round = 0; round < 25; round++) {
    const { data, error } = await db.rpc("claim_pushes", { p_limit: 200 });
    if (error) {
      console.error("[push] claim failed:", error.message);
      return finish();
    }
    const batch = (data ?? []) as Claimed[];
    if (!batch.length) return finish();
    const gone: string[] = [];
    for (let i = 0; i < batch.length; i += 20) {
      await Promise.all(
        batch.slice(i, i + 20).map(async (n) => {
          try {
            await sendNotification({ endpoint: n.endpoint, keys: { p256dh: n.p256dh, auth: n.auth } }, pushPayload(n), { vapidDetails, TTL: 86_400, urgency: "high", timeout: 10_000 });
            sent += 1;
            reached.add(n.tag);
          } catch (e) {
            const status = (e as { statusCode?: number }).statusCode;
            // The person switched alerts off or removed the app.
            if (status === 404 || status === 410) gone.push(n.device);
            else {
              missed.add(n.tag);
              console.error("[push] send failed:", status ?? (e instanceof Error ? e.message : "unknown"));
            }
          }
        }),
      );
    }
    if (gone.length) await db.from("push_devices").delete().in("id", gone);
  }
  return finish();
}
