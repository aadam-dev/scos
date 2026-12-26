import { inflateSync } from "zlib";

/** Pull readable text out of the PDF's compressed content streams, for tests. */
export function pdfText(buf: Buffer): string {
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
