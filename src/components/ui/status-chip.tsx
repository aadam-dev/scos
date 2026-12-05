import type { LucideIcon } from "lucide-react";
import {
  CheckCircle2,
  CircleAlert,
  CircleDashed,
  Clock,
  Info,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type StatusTone = "pos" | "neg" | "warn" | "brand" | "brass" | "neutral";

const toneIcon: Record<StatusTone, LucideIcon> = {
  pos: CheckCircle2,
  neg: XCircle,
  warn: Clock,
  brand: Info,
  brass: ShieldCheck,
  neutral: CircleDashed,
};

type StatusChipProps = {
  /** Visible text. Required: colour is never the only signal. */
  label: string;
  tone?: StatusTone;
  /** Override the default icon for the tone. */
  icon?: LucideIcon;
  className?: string;
};

/**
 * Colour + icon + label, always. Tones come from the semantic tokens
 * (--pos, --neg, --warn, --brand, --brass); styling lives in `.status-chip`.
 */
export function StatusChip({ label, tone = "neutral", icon, className }: StatusChipProps) {
  const Icon = icon ?? toneIcon[tone] ?? CircleAlert;
  return (
    <span className={cn("status-chip", className)} data-tone={tone}>
      <Icon aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2.25} />
      <span>{label}</span>
    </span>
  );
}

/** Convenience map for common SCOS workflow states. */
export const activityStatusChip: Record<
  "pending" | "approved" | "rejected" | "needs_revision",
  { label: string; tone: StatusTone }
> = {
  pending: { label: "Pending review", tone: "warn" },
  approved: { label: "Approved", tone: "pos" },
  rejected: { label: "Rejected", tone: "neg" },
  needs_revision: { label: "Needs revision", tone: "warn" },
};
