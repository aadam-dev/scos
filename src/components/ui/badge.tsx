import { cn } from "@/lib/utils";

type BadgeProps = {
  children: React.ReactNode;
  variant?: "active" | "inactive" | "outline";
  className?: string;
};

export function Badge({ children, variant = "active", className }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full h-6 px-2.5 text-xs font-medium",
        variant === "active" && "bg-pos-soft text-ink",
        variant === "inactive" && "bg-warn-soft text-ink",
        variant === "outline" && "bg-surface-2 text-ink-2",
        className,
      )}
    >
      {children}
    </span>
  );
}
