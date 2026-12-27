import { inflateSync } from "zlib";

/**
 * Pull readable text out of the PDF's compressed content streams, for tests.
 * Embedded fonts number their letters as they are used, so each font's own
 * ToUnicode table is read to turn those numbers back into letters.
 */
export function pdfText(buf: Buffer): string {
  const raw = buf.toString("latin1");
  const objects = new Map<string, string>();
  for (const m of raw.matchAll(/(?:^|\n)(\d+) 0 obj\s*([\s\S]*?)\nendobj/g)) objects.set(m[1], m[2]);
  const stream = (body: string | undefined): string => {
    const m = body?.match(/stream\r?\n([\s\S]*?)\r?\nendstream/);
    if (!m) return "";
    try {
      return inflateSync(Buffer.from(m[1], "latin1")).toString("latin1");
    } catch {
      return ""; // an image, not text
    }
  };

  const fonts = new Map<string, Map<number, string>>();
  for (const [, name, ref] of raw.matchAll(/\/(F\d+) (\d+) 0 R/g)) {
    const table = objects.get(ref)?.match(/\/ToUnicode (\d+) 0 R/);
    if (table && !fonts.has(name)) fonts.set(name, readTable(stream(objects.get(table[1]))));
  }

  const out: string[] = [];
  for (const body of objects.values()) {
    let font: Map<number, string> | undefined;
    const hex = (h: string) => (font ? (h.match(/.{4}/g) ?? []).map((g) => font!.get(parseInt(g, 16)) ?? "").join("") : Buffer.from(h, "hex").toString("latin1"));
    for (const t of stream(body).matchAll(/\/(F\d+) [\d.]+ Tf|<([0-9a-fA-F]+)>\s*Tj|\(((?:\\.|[^)])*)\)\s*Tj|\[(.*?)\]\s*TJ/g)) {
      if (t[1]) font = fonts.get(t[1]);
      if (t[2]) out.push(hex(t[2]));
      if (t[3]) out.push(t[3]);
      if (t[4]) for (const part of t[4].matchAll(/<([0-9a-fA-F]+)>|\(((?:\\.|[^)])*)\)/g)) out.push(part[1] ? hex(part[1]) : part[2]);
    }
  }
  // Kerning splits words into runs, so compare without spaces.
  return out.join("").replace(/\s+/g, "");
}

function readTable(cmap: string): Map<number, string> {
  const map = new Map<number, string>();
  const letters = (h: string) => (h.replace(/\s/g, "").match(/.{4}/g) ?? []).map((u) => String.fromCharCode(parseInt(u, 16))).join("");
  const chars = cmap.slice(cmap.indexOf("beginbfchar"));
  for (const [, code, to] of chars.matchAll(/<([0-9a-fA-F]{4})>\s*<([0-9a-fA-F\s]+)>/g)) map.set(parseInt(code, 16), letters(to));
  return map;
}
