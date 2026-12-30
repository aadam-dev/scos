import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { USE_CASES } from "./demo/use-cases";
import { clock, FILMS, OVERVIEW } from "./films";

describe("walkthrough videos", () => {
  it("has the overview and every video a use case points to", () => {
    const slugs = FILMS.map((f) => f.slug);
    expect(slugs).toContain(OVERVIEW);
    for (const u of USE_CASES) if (u.film) expect(slugs, u.slug).toContain(u.film);
  });

  it("keeps each file small, with a picture and captions that say the same words", () => {
    for (const f of FILMS) {
      const at = (ext: string) => `public/films/${f.slug}.${ext}`;
      expect(statSync(at("mp4")).size, f.slug).toBeLessThan(f.slug === OVERVIEW ? 12_000_000 : 5_000_000);
      expect(existsSync(at("jpg")), f.slug).toBe(true);
      const vtt = readFileSync(at("vtt"), "utf8");
      for (const c of f.cues) expect(vtt).toContain(c.text);
    }
  });

  it("gives the main video parts that start where a line starts, in order", () => {
    const main = FILMS.find((f) => f.slug === OVERVIEW)!;
    expect(main.chapters!.length).toBeGreaterThan(5);
    for (const [i, c] of main.chapters!.entries()) {
      expect(main.cues.map((q) => q.at), c.title).toContain(c.at);
      if (i) expect(c.at).toBeGreaterThan(main.chapters![i - 1]!.at);
    }
  });

  it("never says that SCOS or a chair approves hours, and uses no long dashes", () => {
    for (const f of FILMS) for (const c of f.cues) expect(c.text).not.toMatch(/approv\w* (the )?hours|—/i);
  });

  it("writes lengths as a clock", () => {
    expect(clock(34)).toBe("0:34");
    expect(clock(125)).toBe("2:05");
  });
});
