import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn());
const undone = vi.hoisted(() => [] as string[][]);
const queue = vi.hoisted(() => [] as unknown[][]);
vi.mock("web-push", () => ({ sendNotification: send }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async () => ({ data: queue.shift() ?? [], error: null }),
    from: (table: string) => ({ delete: () => ({ in: async () => ({}) }), update: () => ({ in: async (_: string, ids: string[]) => void (table === "notifications" && undone.push(ids)) }) }),
  }),
}));

import { sendPushes } from "@/lib/push";

const to = (device: string, tag: string) => ({ device, tag, endpoint: `https://push.example/${device}`, p256dh: "p", auth: "a", title: "Hello", body: null, href: null, unread: 1 });

describe("phone alerts that don't go out", () => {
  beforeEach(() => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "x"); vi.stubEnv("VAPID_PRIVATE_KEY", "y"); vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "z");
    undone.length = 0; queue.length = 0; send.mockReset(); vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  it("are offered again when none of the person's devices got them", async () => {
    queue.push([to("phone", "n1"), to("laptop", "n1"), to("other", "n2")]);
    send.mockImplementation(async (s: { endpoint: string }) => { if (!s.endpoint.endsWith("laptop")) throw Object.assign(new Error("busy"), { statusCode: 503 }); });
    expect(await sendPushes()).toBe(1);
    expect(undone).toEqual([["n2"]]);
  });
  it("are not repeated to a device that is gone", async () => {
    queue.push([to("old", "n3")]);
    send.mockRejectedValue(Object.assign(new Error("gone"), { statusCode: 410 }));
    await sendPushes();
    expect(undone).toEqual([]);
  });
});
