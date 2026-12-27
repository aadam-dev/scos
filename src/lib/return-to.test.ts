import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
import { safePath } from "./return-to";

describe("going back to where you were after signing in", () => {
  it("keeps a page inside SCOS, with its query", () => expect(safePath("/meetings/live?code=AB12")).toBe("/meetings/live?code=AB12"));
  it.each(["//evil.test", "https://evil.test", "/\\evil.test", "/login", "/auth/callback?code=1", "/api/documents/1", "", null, "/a\nb"])("refuses %s", (v) => expect(safePath(v)).toBeNull());
});
