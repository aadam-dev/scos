import { BUILDER_URL } from "@/lib/branding";
import { cn } from "@/lib/utils";

type PlatformDisclaimerProps = {
  variant?: "compact" | "full";
  className?: string;
};

const Builder = () => (
  <a href={BUILDER_URL} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2 hover:opacity-80">
    aadambuilds.dev
  </a>
);

/** Who made SCOS and where it stands with IOU. Says the same thing everywhere. */
export function PlatformDisclaimer({ variant = "compact", className }: PlatformDisclaimerProps) {
  if (variant === "full") {
    return (
      <aside className={cn("grid gap-3 rounded-xl border border-ink-200 bg-ink-50/80 px-5 py-4 text-sm leading-relaxed text-ink-600", className)} aria-label="About SCOS and IOU">
        <p>Aadam (<Builder />) built SCOS for IOU&apos;s Accra, Ghana Student Committee, to replace scattered spreadsheets and chats. It has since been expanded for every Student Committee.</p>
        <p>SCOS is not yet an official service of International Open University (IOU), and IOU has not endorsed it. Using SCOS does not mean IOU has approved a committee&apos;s work or its service hours.</p>
      </aside>
    );
  }
  return (
    <p className={cn("text-xs leading-relaxed text-ink-3", className)}>
      Built by Aadam (<Builder />) for IOU&apos;s Accra, Ghana Student Committee, and expanded for every Student Committee. Not yet an official IOU service.
    </p>
  );
}
