import { previewImage } from "@/components/demo/preview-image";

export const alt = "Every committee's work, in one place";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return previewImage("Every committee's work, in one place", "The Student Committee Operating System. Watch it, then try it.");
}
