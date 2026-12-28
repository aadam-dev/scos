import { previewImage } from "@/components/demo/preview-image";

export const alt = "Try SCOS before you use it";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return previewImage("Try SCOS before you use it", "Hours, meetings, events and Awareness Month in one place. No account needed.");
}
