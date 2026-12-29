import Image from "next/image";
import Link from "@/components/workspace/link";
import { ScosMark } from "@/components/layout/scos-mark";
import { iouBranding } from "@/lib/branding";
import { cn } from "@/lib/utils";

type BrandLogoProps = {
  href?: string;
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
  showScos?: boolean;
  tone?: "light" | "dark";
  className?: string;
  onClick?: () => void;
};

const sizes = {
  sm: { mark: 32, scos: "text-sm", iou: "text-xs" },
  md: { mark: 36, scos: "text-base", iou: "text-xs" },
  lg: { mark: 48, scos: "text-xl", iou: "text-sm" },
};

export function BrandLogo({
  href = "/",
  size = "md",
  showWordmark = true,
  showScos = true,
  tone = "light",
  className,
  onClick,
}: BrandLogoProps) {
  const config = sizes[size];
  const iouClass =
    tone === "dark"
      ? "text-brand-200"
      : "text-ink-3";
  const scosClass =
    tone === "dark"
      ? "text-white"
      : "text-ink";

  const content = (
    <div className={cn("flex items-center gap-2.5", className)}>
      {iouBranding ? (
        <Image src="/brand/iou-logo.png" alt="IOU" width={config.mark} height={config.mark} className="shrink-0" priority />
      ) : (
        <ScosMark size={config.mark} className="shrink-0" />
      )}
      {(showWordmark || showScos) && (
        <div className="flex min-w-0 flex-col leading-tight">
          {showScos && (
            <span className={cn("font-semibold tracking-tight", config.scos, scosClass)}>
              SCOS
            </span>
          )}
          {showWordmark && (
            <span className={cn("truncate", config.iou, iouClass)}>for IOU Student Committees</span>
          )}
        </div>
      )}
    </div>
  );

  if (!href) {
    return content;
  }

  return (
    <Link
      href={href}
      onClick={onClick}
      aria-label={showWordmark || showScos ? undefined : "SCOS home"}
      className="transition-opacity hover:opacity-85"
    >
      {content}
    </Link>
  );
}
