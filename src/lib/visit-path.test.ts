import { describe, expect, it } from "vitest";
import { visitPath } from "./visit-path";

describe("visitPath", () => {
  it("keeps the names of public pages", () => {
    for (const p of ["/", "/demo", "/demo/add-your-evidence", "/committees/accra-sc", "/admin/service-forms"]) expect(visitPath(p)).toBe(p);
  });
  it("never lets a judge's link, a signing link or a certificate code out", () => {
    expect(visitPath("/judge/kf8s-aaaa/8f3c5a8e-0f0b-4a59-9c2a-5d4f0f1c2b3a")).toBe("/judge");
    expect(visitPath("/sign/abcdefgh")).toBe("/sign");
    expect(visitPath("/verify/SCOS-7H2K")).toBe("/verify");
  });
  it("takes record ids out of the rest", () => {
    expect(visitPath("/visits/people/8f3c5a8e-0f0b-4a59-9c2a-5d4f0f1c2b3a")).toBe("/visits/people/:id");
    expect(visitPath("/admin/meetings/8f3c5a8e-0f0b-4a59-9c2a-5d4f0f1c2b3a/check-in")).toBe("/admin/meetings/:id/check-in");
  });
});
