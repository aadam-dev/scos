import { readdirSync } from "node:fs";
import { openSync } from "fontkit";
import { describe, expect, it } from "vitest";
import { checkUrl, readCode, showCode, type Certificate } from "@/lib/certificate";
import { CertificateDocument, certificateFileName, renderCertificatePdf } from "@/lib/pdf/certificate";
import { PersonName } from "@/lib/pdf/person-name";
import { qrPath } from "@/lib/pdf/qr";

const cert: Certificate = {
  id: "1", code: "7K2M9QXR4TBD", member_id: "m", committee_id: "c", member_name: "Amina Mensah", committee_name: "Accra Student Committee",
  period_start: "2026-09-01", period_end: "2027-01-31", minutes: 420, logs: 3, issued_at: "2026-12-27T10:00:00Z", withdrawn_at: null, withdrawn_reason: null,
};

describe("codes", () => {
  it("reads a code however it was typed", () => {
    for (const typed of ["7K2M-9QXR-4TBD", "7k2m9qxr4tbd", " 7K2M 9QXR 4TBD ", "7K2M–9QXR–4TBD"]) expect(readCode(typed)).toBe("7K2M9QXR4TBD");
    expect(readCode("OIL0-0000-0000")).toBe("011000000000");
  });
  it("turns away anything that cannot be a code", () => {
    for (const typed of ["", "7K2M", "7K2M-9QXR-4TBDX", "UUUU-UUUU-UUUU", null, undefined, ["7K2M9QXR4TBD"], "7".repeat(500)]) expect(readCode(typed)).toBeNull();
  });
  it("shows it in fours, and links to a page with no name in the address", () => {
    expect(showCode(cert.code)).toBe("7K2M-9QXR-4TBD");
    expect(checkUrl(cert.code)).toMatch(/\/verify\/7K2M-9QXR-4TBD$/);
  });
});

describe("names", () => {
  // The PDF library prints wrong letters, or cuts Arabic short, without an error, so the drawing itself is checked.
  type Node = { type: unknown; props: { children?: unknown; word?: string; style?: { flexDirection?: string } } };
  const words = (n: unknown): string[] => (Array.isArray(n) ? n.flatMap(words) : typeof n === "string" ? [n] : n && typeof n === "object" ? ((n as Node).props.word ? [(n as Node).props.word!] : words((n as Node).props.children)) : []);
  const style = { fontSize: 30, lineHeight: 1.2 };
  it("sets Latin names as text and draws Arabic ones from the right, whole", () => {
    expect(words(PersonName({ name: "Āminah Ọlúwaṣeun", style }))).toEqual(["Āminah Ọlúwaṣeun"]);
    const arabic = PersonName({ name: "فاطمة الزهراء عبد الرحمن", style }) as unknown as Node;
    expect(arabic.props.style?.flexDirection).toBe("row-reverse");
    expect(words(arabic)).toEqual(["فاطمة", "الزهراء", "عبد", "الرحمن"]);
  });
  it("keeps every font file under its own name, or the PDF mixes their letters up", () => {
    const names = readdirSync("src/lib/pdf/fonts").filter((f) => f.endsWith(".woff")).map((f) => (openSync(`src/lib/pdf/fonts/${f}`) as unknown as { postscriptName: string }).postscriptName);
    expect(names.length).toBe(7);
    expect(new Set(names).size).toBe(7);
  });
});

describe("the certificate", () => {
  // Text in embedded fonts cannot be read back out of the PDF, so the wording is read from the page itself.
  const written = (n: unknown): string => {
    if (Array.isArray(n)) return n.map(written).join("");
    if (typeof n === "string" || typeof n === "number") return String(n);
    if (!n || typeof n !== "object") return "";
    const { props } = n as { props: { children?: unknown; name?: string } };
    return props.name ? `${props.name} ` : `${written(props.children)} `;
  };
  const page = (c: Certificate) => written(CertificateDocument({ c })).replace(/\s+/g, " ");
  it("says whose service it is and never claims to approve it", () => {
    const text = page(cert);
    for (const t of ["Accra Student Committee", "Amina Mensah", "who gave 7 hours across 3 activities", "as recorded up to 27 December 2026", "7K2M-9QXR-4TBD"]) expect(text).toContain(t);
    expect(text).not.toMatch(/approved|verified|Islamic University/i);
    // SCOS is independent of the university, so this must not read as one of its documents.
    expect(text).toContain("SCOS is not part of International Open University");
  });
  it("drops \"recorded up to\" once the semester is over", () => {
    expect(page({ ...cert, issued_at: "2027-02-03T10:00:00Z" })).not.toContain("recorded up to");
  });
  it("makes a PDF", async () => {
    expect((await renderCertificatePdf({ ...cert, member_name: "آمنة Mensah" })).subarray(0, 5).toString()).toBe("%PDF-");
  }, 30_000);
  it("has a safe file name whatever the member is called", () => {
    expect(certificateFileName(cert)).toBe("scos-certificate-amina-mensah-2026-12-27.pdf");
    expect(certificateFileName({ ...cert, member_name: "آمنة" })).toBe("scos-certificate-member-2026-12-27.pdf");
  });
  it("draws a QR code with a clear border", () => {
    const { d, size } = qrPath(checkUrl(cert.code));
    expect(size).toBeGreaterThan(28);
    expect(d.startsWith("M4 4h7v1h-7z")).toBe(true);
  });
});
