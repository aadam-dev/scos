/** Upload checks shared by every file entry point (gap G-05). */

export const UPLOAD_KINDS = {
  // Images and evidence travel through a server action, which is capped at 4 MB
  // (next.config.ts). Photos are resized in the browser so they fit comfortably.
  image: {
    maxBytes: 4 * 1024 * 1024 - 64 * 1024,
    types: { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif" },
  },
  evidence: {
    maxBytes: 4 * 1024 * 1024 - 64 * 1024,
    types: {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/heic": "heic",
      "image/heif": "heif",
      "application/pdf": "pdf",
    },
  },
  document: {
    maxBytes: 25 * 1024 * 1024,
    types: {
      "application/pdf": "pdf",
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
      "application/vnd.ms-powerpoint": "ppt",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
      "application/msword": "doc",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
      "text/csv": "csv",
    },
  },
} as const;

export type UploadKind = keyof typeof UPLOAD_KINDS;

export type UploadCheck =
  | { ok: true; ext: string; mime: string }
  | { ok: false; message: string };

export function checkUpload(file: { name: string; size: number; type: string }, kind: UploadKind): UploadCheck {
  const rule = UPLOAD_KINDS[kind];
  const types = rule.types as Record<string, string>;
  if (!file.size) return { ok: false, message: "That file is empty." };
  if (file.size > rule.maxBytes) {
    return { ok: false, message: `That file is over ${Math.round(rule.maxBytes / 1024 / 1024)} MB. Use a smaller photo or a PDF export.` };
  }
  const mime = (file.type || "").toLowerCase();
  const ext = types[mime];
  if (!ext) {
    const allowed = [...new Set(Object.values(types))].join(", ");
    return { ok: false, message: `That file type isn't accepted. Use ${allowed}.` };
  }
  // The extension comes from the checked type, never from the user's file name.
  return { ok: true, ext, mime };
}

const starts = (b: Uint8Array, sig: number[], at = 0) => sig.every((n, i) => b[at + i] === n);
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/**
 * Whether the bytes are what the browser said they were. The declared type is
 * only a claim, so a web page renamed to .jpg stops here.
 */
export function looksLike(bytes: Uint8Array, mime: string): boolean {
  switch (mime) {
    case "image/jpeg":
      return starts(bytes, [0xff, 0xd8, 0xff]);
    case "image/png":
      return starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/webp":
      return ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP";
    case "image/heic":
    case "image/heif":
      return ascii(bytes, 4, 8) === "ftyp";
    case "application/pdf":
      // Some scanners write a few bytes first; readers accept the marker within the first 1024.
      return ascii(bytes, 0, 1024).includes("%PDF-");
    case "application/msword":
    case "application/vnd.ms-powerpoint":
      return starts(bytes, [0xd0, 0xcf, 0x11, 0xe0]);
    case "text/csv":
      return !bytes.subarray(0, 4096).includes(0);
    case "application/zip":
      return starts(bytes, [0x50, 0x4b]);
    default:
      return mime.startsWith("application/vnd.openxmlformats-officedocument.") && starts(bytes, [0x50, 0x4b, 0x03, 0x04]);
  }
}
export const WRONG_CONTENT = "That file isn't what its name says it is. Save it again as a photo or PDF, then add it.";
