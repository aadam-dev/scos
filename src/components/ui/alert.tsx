import { cn } from "@/lib/utils";

type AlertProps = {
  children: React.ReactNode;
  variant?: "info" | "warning" | "success" | "error";
  className?: string;
};

export function Alert({ children, variant = "info", className }: AlertProps) {
  return (
    <div
      className={cn(
        "relative w-full rounded-card px-4 py-3 text-sm text-ink",
        variant === "info" && "bg-brand-soft",
        variant === "warning" && "bg-warn-soft",
        variant === "success" && "bg-pos-soft",
        variant === "error" && "bg-neg-soft",
        className,
      )}
      role={variant === "error" ? "alert" : "status"}
    >
      {children}
    </div>
  );
}

export function AlertTitle({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <h5 className={cn("mb-1 font-medium leading-none tracking-tight", className)}>
      {children}
    </h5>
  );
}

export function AlertDescription({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("text-sm", className)}>
      {children}
    </div>
  );
}
