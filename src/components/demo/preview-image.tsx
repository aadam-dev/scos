import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

export const previewSize = { width: 1200, height: 630 };

/** The picture shown when a demo link is shared on WhatsApp or by email. */
export async function previewImage(title: string, line: string) {
  const font = (weight: 400 | 600) => readFile(path.join(process.cwd(), `src/lib/pdf/fonts/inter-latin-${weight}-normal.woff`));
  const [regular, bold] = await Promise.all([font(400), font(600)]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "72px 80px", background: "#123b86", color: "#fff", fontFamily: "Inter" }}>
        <div style={{ display: "flex", fontSize: 30, opacity: 0.85 }}>SCOS for Student Committees</div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 84, fontWeight: 600, letterSpacing: -3, lineHeight: 1.05, maxWidth: 1000 }}>{title}</div>
          <div style={{ display: "flex", fontSize: 34, lineHeight: 1.35, marginTop: 26, maxWidth: 980, opacity: 0.9 }}>{line}</div>
        </div>
        <div style={{ display: "flex", fontSize: 28 }}><div style={{ display: "flex", background: "#fff", color: "#123b86", borderRadius: 99, padding: "14px 32px", fontWeight: 600 }}>Try it yourself</div></div>
      </div>
    ),
    { ...previewSize, fonts: [{ name: "Inter", data: regular, weight: 400 }, { name: "Inter", data: bold, weight: 600 }] },
  );
}
