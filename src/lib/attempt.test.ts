import { describe, expect, it, vi } from "vitest";
import { attempt, fitFiles, NOT_SENT, send } from "@/lib/attempt";

describe("sending a form", () => {
  it("turns a lost connection into a message", async () => {
    await expect(attempt(() => Promise.reject(new TypeError("Failed to fetch")))).resolves.toEqual({ ok: false, message: NOT_SENT });
  });
  it("lets a redirect carry on", async () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/planning;307;" });
    await expect(attempt(() => Promise.reject(redirect))).rejects.toBe(redirect);
  });
  it("says a file is too big instead of sending it", async () => {
    const form = new FormData();
    form.set("file", new File([new Uint8Array(4 * 1024 * 1024)], "scan.pdf", { type: "application/pdf" }));
    const action = vi.fn();
    expect(await send(action, form)).toMatchObject({ ok: false, message: expect.stringContaining("over 4 MB") });
    expect(action).not.toHaveBeenCalled();
  });
  it("keeps the words and an empty file field as they were", async () => {
    const form = new FormData();
    form.append("tags", "a");
    form.append("tags", "b");
    form.set("file", new File([], ""));
    expect(await fitFiles(form)).toBeNull();
    expect(form.getAll("tags")).toEqual(["a", "b"]);
  });
});
