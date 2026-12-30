/** A signature as SCOS keeps it: a small PNG, in base64. Anything else is refused. */
export const SIGNATURE = { width: 900, height: 300 };

export function signatureFrom(value: string): string | null {
  const base64 = value.replace(/^data:image\/png;base64,/, "");
  if (base64.length < 100 || base64.length > 280_000 || !/^iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null;
  const png = Buffer.from(base64, "base64");
  // The size is in the first block, so a picture that unpacks into something huge never reaches the PDF.
  if (png.toString("latin1", 12, 16) !== "IHDR") return null;
  const [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  return w > 0 && h > 0 && w <= SIGNATURE.width && h <= SIGNATURE.height ? base64 : null;
}
