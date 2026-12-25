import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        "h-10 w-full rounded-control border border-line-strong bg-surface px-3 text-sm text-ink transition-[border-color,box-shadow] duration-150 placeholder:text-ink-3 hover:border-ink-3 focus:border-brand focus:outline-none focus:ring-3 focus:ring-[var(--brand-soft)] disabled:cursor-not-allowed disabled:opacity-50",
        props.type === "file" && "h-auto cursor-pointer py-1.5 pl-1.5 text-ink-2 file:mr-3 file:cursor-pointer file:rounded-[10px] file:border-0 file:bg-surface-2 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-ink",
        className,
      )}
      {...props}
    />
  ),
);

Input.displayName = "Input";
