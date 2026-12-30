import { BUILDER_URL } from "@/lib/branding";
import { cn } from "@/lib/utils";

type PlatformDisclaimerProps = {
  variant?: "compact" | "full";
  className?: string;
};

export const Builder = () => (
  <a href={BUILDER_URL} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2 hover:opacity-80">
    Aadam
  </a>
);

/** Who made SCOS and where it stands with IOU. Says the same thing everywhere. */
export function PlatformDisclaimer({ variant = "compact", className }: PlatformDisclaimerProps) {
  if (variant === "full") {
    return (
      <aside className={cn("grid gap-3 rounded-xl border border-ink-200 bg-ink-50/80 px-5 py-4 text-sm leading-relaxed text-ink-600", className)} aria-label="About SCOS and IOU">
        <p>SCOS is an independent project by <Builder />. It began with IOU&apos;s Student Committee in Accra, Ghana, and is built for Student Committees everywhere.</p>
        <p>International Open University (IOU) does not run or endorse SCOS, and still makes every decision on service hours.</p>
      </aside>
    );
  }
  return (
    <p className={cn("text-xs leading-relaxed text-ink-3", className)}>
      SCOS is an independent project by <Builder />. It began with IOU&apos;s Student Committee in Accra, Ghana, and is built for Student Committees everywhere.
    </p>
  );
}
