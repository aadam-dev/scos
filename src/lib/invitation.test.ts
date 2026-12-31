import { describe, expect, it } from "vitest";
import { invitationEmail, placeTitle } from "@/lib/invitation";

const base = { name: "Amina Mensah", email: "amina@example.org", title: "Treasurer", committee: "Accra Student Committee", site: "https://scos.example" };

describe("the invitation email", () => {
  it("says who, what as, and which address to use", () => {
    const { subject, text } = invitationEmail(base);
    expect(subject).toBe("Your place on SCOS: Accra Student Committee");
    for (const part of ["Assalaamu alaikum Amina Mensah,", "as Treasurer.", "https://scos.example/login", "Choose this address: amina@example.org", "https://scos.example/demo"]) expect(text).toContain(part);
  });
  it("greets someone without a name, and keeps typed names on one line", () => {
    expect(invitationEmail({ ...base, name: null }).text).toMatch(/^Assalaamu alaikum,/);
    const odd = invitationEmail({ ...base, name: "Amina\n\nBcc: x@y.z", committee: "Accra\r\nSC" });
    expect(odd.subject).toBe("Your place on SCOS: Accra SC");
    expect(odd.text).toContain("Assalaamu alaikum Amina Bcc: x@y.z,");
  });
  it("names the role that is waiting", () => {
    expect(placeTitle("secretary", "none")).toBe("Secretary");
    expect(placeTitle("member", "vice_chair")).toBe("Vice chair");
    expect(placeTitle("member", "none")).toBe("Member");
  });
});
