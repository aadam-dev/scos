import { qrPath } from "@/lib/qr";

/** Only dark inks on white, so every code people make here can be scanned. */
export const QR_INKS = {
  ink: { label: "Black", color: "#111827" },
  blue: { label: "IOU blue", color: "#123a86" },
  green: { label: "Green", color: "#14532d" },
} as const;
export type QrInk = keyof typeof QR_INKS;
export const LABEL_MAX = 40;

/** The link as a scanner should open it, or null when it isn't a safe web address. */
export function cleanLink(raw: string): string | null {
  const text = raw.trim();
  if (!text || /\s/.test(text)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    if (url.protocol !== "https:" || url.username || url.password || !/^[^.]+(\.[^.]+)+$/.test(url.hostname)) return null;
    return url.href.length <= 600 ? url.href : null;
  } catch {
    return null;
  }
}

/** The smallest width to print, in whole centimetres: half a millimetre a square, never under 2 cm. */
export const printWidth = (squares: number) => Math.max(2, Math.ceil(squares * 0.05));

const xml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Everything both downloads need, in the code's own units: one square is 1. */
export function qrLayout(link: string, label: string) {
  const { d, size } = qrPath(link);
  const text = label.trim().slice(0, LABEL_MAX);
  const font = text ? Math.min(size / 11, (size - 6) / (text.length * 0.6)) : 0;
  return { d, size, text, font, height: text ? size + font * 1.35 : size };
}

export function qrSvg(link: string, label: string, ink: QrInk): string {
  const { d, size, text, font, height } = qrLayout(link, label);
  const color = QR_INKS[ink].color;
  const words = text ? `<text x="${size / 2}" y="${size + font * 0.35}" text-anchor="middle" font-family="Inter, Helvetica, Arial, sans-serif" font-weight="600" font-size="${font.toFixed(2)}" fill="${color}">${xml(text)}</text>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${height.toFixed(2)}" width="${size * 10}" height="${Math.round(height * 10)}"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="${color}" shape-rendering="crispEdges"/>${words}</svg>`;
}

/** A plain file name from the label or the site's name. */
export const fileName = (link: string, label: string) => `qr-${(label.trim() || new URL(link).hostname).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "code"}`;
