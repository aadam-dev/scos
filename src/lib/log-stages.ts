import type { StatusTone } from "@/components/ui/status-chip";

/**
 * Where a service log has got to. SCOS keeps the record and IOU decides on the
 * hours (docs/iou-sc-logbook-scope.md), so no stage here says "approved".
 */
export const STAGE: Record<string, { label: string; tone: StatusTone; next: string }> = {
  draft: { label: "Draft", tone: "neutral", next: "Finish it and save." },
  logged: { label: "Logged", tone: "brand", next: "Your committee checks it before it goes to IOU." },
  exported: { label: "Exported", tone: "brand", next: "In the committee's next batch for IOU." },
  submitted_to_iou: { label: "Sent to IOU", tone: "warn", next: "Waiting for IOU." },
  iou_reviewed: { label: "Reviewed by IOU", tone: "pos", next: "Finished." },
};
export const STAGE_ORDER = ["draft", "logged", "exported", "submitted_to_iou", "iou_reviewed"] as const;
