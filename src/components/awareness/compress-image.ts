/**
 * Shrinks a photo or screenshot in the browser before upload: longest side 2000px,
 * JPEG. JPEG because the PDF renderer draws JPEG and PNG only, and screenshots as
 * PNG are often several megabytes. HEIC photos the browser can't decode are sent
 * as they are (the report then shows a placeholder for them in the PDF).
 */
export interface CompressedImage {
  file: File;
  width: number | null;
  height: number | null;
}

const MAX_SIDE = 2000;

export async function compressImage(input: File): Promise<CompressedImage> {
  if (!input.type.startsWith("image/")) return { file: input, width: null, height: null };
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(input, { imageOrientation: "from-image" });
  } catch {
    return { file: input, width: null, height: null };
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  // Small JPEGs are already fine.
  if (scale === 1 && input.type === "image/jpeg" && input.size < 1.5 * 1024 * 1024) {
    bitmap.close();
    return { file: input, width, height };
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return { file: input, width: null, height: null };
  }
  ctx.fillStyle = "#ffffff"; // transparent screenshots get a white background, not black
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) return { file: input, width, height };
  const name = input.name.replace(/\.[^.]+$/, "") + ".jpg";
  return { file: new File([blob], name, { type: "image/jpeg", lastModified: Date.now() }), width, height };
}
