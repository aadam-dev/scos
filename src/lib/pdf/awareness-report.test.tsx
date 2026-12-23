import { describe, expect, it } from "vitest";
import { inflateSync } from "zlib";
import { composeReport } from "@/lib/awareness/compose";
import { DEFAULT_TEMPLATE } from "@/lib/awareness/template";
import { docFromText } from "@/lib/awareness/richtext";
import { renderAwarenessReportPdf } from "./awareness-report";

// A 1x1 PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

/** Pull readable text out of the PDF's compressed content streams. */
function pdfText(buf: Buffer): string {
  const raw = buf.toString("latin1");
  const out: string[] = [];
  const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    try {
      const text = inflateSync(Buffer.from(m[1], "latin1")).toString("latin1");
      for (const t of text.matchAll(/<([0-9a-fA-F]+)>\s*Tj|\(((?:\\.|[^)])*)\)\s*Tj|\[(.*?)\]\s*TJ/g)) {
        if (t[1]) out.push(Buffer.from(t[1], "hex").toString("latin1"));
        if (t[2]) out.push(t[2]);
        if (t[3]) {
          for (const part of t[3].matchAll(/<([0-9a-fA-F]+)>|\(((?:\\.|[^)])*)\)/g)) {
            out.push(part[1] ? Buffer.from(part[1], "hex").toString("latin1") : part[2]);
          }
        }
      }
    } catch {
      /* not a deflate stream (images) */
    }
  }
  // Kerning splits words into runs, so compare without spaces.
  return out.join("").replace(/\s+/g, "");
}

describe("renderAwarenessReportPdf", () => {
  it("renders cover, contents with page numbers, sections and photos", async () => {
    const author = { id: "a0000000-0000-0000-0000-000000000001", name: "Amina Bello" };
    const model = composeReport({
      committeeName: "Accra SC",
      cycleTitle: "Awareness Month 2026",
      theme: "Know your rights",
      consentRequired: true,
      funds: { collected: 200, spent: 150, currency: "GHS" },
      sections: DEFAULT_TEMPLATE.map((s, i) => ({
        ...s,
        position: i,
        body: s.key === "summary" ? docFromText("We visited three schools.") : {},
      })),
      entries: [
        {
          id: "e0000000-0000-0000-0000-000000000001",
          kind: "team_activity",
          title: "Talk at Achimota School",
          happenedOn: "2026-11-02",
          description: "Forty pupils joined the session.",
          place: "School",
          platform: null,
          reachEstimate: 40,
          status: "ready",
          excludeReason: null,
          sort: 0,
          author,
          tags: [],
          images: [{ id: "img1", caption: "Opening the session", mime: "image/png", width: 1, height: 1, showsPeople: false, consentConfirmed: false }],
        },
      ],
    });
    const pdf = await renderAwarenessReportPdf({
      model,
      status: "Submitted",
      generatedAt: "22 December 2026",
      approvedBy: "Yusuf Adam",
      images: new Map([["img1", { data: PNG, format: "png" }]]),
    });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const text = pdfText(pdf);
    const squash = (x: string) => x.replace(/\s+/g, "");
    expect(text).toContain("Contents");
    expect(text).toContain(squash("Talk at Achimota School"));
    expect(text).toContain(squash("Opening the session"));
    expect(text).toMatch(/Page3of\d+/);
    // The contents lists each section with the page it starts on (page 3, after cover and contents).
    expect(text).toMatch(/1\.Executivesummary3/);
    const tocPages = [...text.matchAll(/\d+\.[A-Za-z]+?(\d+)(?=\d+\.|Talk|[A-Z]|$)/g)].map((m) => Number(m[1]));
    expect(tocPages.length).toBeGreaterThan(3);
    for (let i = 1; i < tocPages.length; i++) expect(tocPages[i]).toBeGreaterThan(tocPages[i - 1]);
    // Optional sections with nothing in them are left out of print; required and evidence sections stay.
    expect(text).toContain("Section1");
    expect(text).toContain("Contents1.Executivesummary32.Keyfigures43.Teamactivities5");
    expect(text).not.toMatch(/\d\.Promotionandmedia/);
    expect(text).not.toMatch(/\d\.Individualoutreach/);
    expect(text).toMatch(/Page8of8/);
  }, 30000);
});
