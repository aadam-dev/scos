import { describe, expect, it } from "vitest";
import { disposition, fileSlug, firstName } from "@/lib/utils";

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

describe("download names", () => {
  it("keeps Arabic, with a plain name beside it", () => {
    const header = disposition("inline", "محضر.pdf");
    expect(header).toContain('filename="file.pdf"');
    expect(header).toContain(`filename*=UTF-8''${encodeURIComponent("محضر.pdf")}`);
    expect(() => new Headers({ "Content-Disposition": header })).not.toThrow();
  });
  it("can't be used to break out of the header", () => {
    expect(disposition("attachment", 'a"; x=1\r\nSet-Cookie: b.pdf')).not.toMatch(/[\r\n]|a"/);
  });
});
