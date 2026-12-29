import { describe, expect, it } from "vitest";
import { fileSlug, firstName } from "@/lib/utils";

describe("names", () => {
  it.each([
    ["Amina Yusuf", "Amina"],
    ["Sister Noor Hassan", "Noor"],
    ["Abdul Karim Mensah", "Abdul Karim"],
    ["Abd al Rahman Issa", "Abd al Rahman"],
    ["عبد الرحمن محمد", "عبد الرحمن"],
    ["", ""],
  ])("%s is called %s", (full, short) => expect(firstName(full)).toBe(short));
  it("keeps a download name to letters every header can carry", () => {
    expect(fileSlug("scos-logbook", "عبد الرحمن")).toBe("scos-logbook");
  });
});
