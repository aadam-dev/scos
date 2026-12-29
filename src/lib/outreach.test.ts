import { describe, expect, it } from "vitest";
import { EMPTY_ROW, isBlank, isOutreachLead, pasteInto, whatsappNumber } from "./outreach";

describe("the outreach sheet", () => {
  it("lays pasted cells over the rows and adds rows as needed", () => {
    const rows = pasteInto([{ ...EMPTY_ROW }], "Ama\t+233 20 000 0001\ta@x.org\tTutoring\nKofi\t020\r\n", 0, 0);
    expect(rows).toEqual([
      { name: "Ama", phone: "+233 20 000 0001", email: "a@x.org", interest: "Tutoring" },
      { name: "Kofi", phone: "020", email: "", interest: "" },
    ]);
  });
  it("starts at the cell pasted into, keeps what is outside it, and stops at the limit", () => {
    const rows = pasteInto([{ ...EMPTY_ROW, name: "Ama" }], "1\t2\t3\t4\t5", 0, 1);
    expect(rows[0]).toEqual({ name: "Ama", phone: "1", email: "2", interest: "3" });
    expect(pasteInto([{ ...EMPTY_ROW }], "a\nb\nc", 0, 0, 2)).toHaveLength(2);
  });
  it("leaves out the heading row, but never a person", () => {
    expect(pasteInto([{ ...EMPTY_ROW }], "Name\tPhone number\tEmail\nAma\t1\ta@x.org", 0, 0)).toEqual([{ name: "Ama", phone: "1", email: "a@x.org", interest: "" }]);
    expect(pasteInto([{ ...EMPTY_ROW }], "Name\t020\nAma\t1", 0, 0)).toHaveLength(2);
  });
  it("knows an empty row", () => {
    expect(isBlank({ ...EMPTY_ROW, name: "  " })).toBe(true);
    expect(isBlank({ ...EMPTY_ROW, phone: "1" })).toBe(false);
  });
  it("only offers WhatsApp for a number with its country code", () => {
    expect(whatsappNumber("+233 20-000 0001")).toBe("233200000001");
    expect(whatsappNumber("00233200000001")).toBe("233200000001");
    expect(whatsappNumber("020 000 0001")).toBeNull();
    expect(whatsappNumber(null)).toBeNull();
  });
  it("is led by the chair, the secretary or the outreach lead", () => {
    expect(isOutreachLead({ role: "chair", position: "none" })).toBe(true);
    expect(isOutreachLead({ role: "member", position: "outreach" })).toBe(true);
    expect(isOutreachLead({ role: "member", position: "treasurer" })).toBe(false);
  });
});
