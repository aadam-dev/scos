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
