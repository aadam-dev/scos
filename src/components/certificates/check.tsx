import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The public check page's column. */
export function CheckShell({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-3xl px-4 py-14 sm:px-6 sm:py-24">{children}</div>;
}

/** A plain form, so it works before, or without, any script. */
export function CheckForm({ given = "", problem, label = "Certificate code", className }: { given?: string; problem?: string; label?: string; className?: string }) {
  return (
    <form action="/verify" className={className}>
      <label htmlFor="code" className="text-sm font-medium text-ink">
        {label}
      </label>
      <div className="mt-2 flex flex-wrap gap-3">
        <input
          id="code"
          name="code"
          required
          maxLength={40}
          defaultValue={given}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="ABCD-1234-EFGH"
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? "code-problem" : undefined}
          className={cn(
            "h-12 w-full min-w-0 rounded-[12px] border bg-surface px-4 font-mono text-[1.0625rem] tracking-wide text-ink uppercase outline-none placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:max-w-xs",
            problem ? "border-neg" : "border-line-strong",
          )}
        />
        <button type="submit" className="h-12 cursor-pointer rounded-full bg-ink px-7 text-[0.9375rem] font-medium text-bg transition-colors duration-150 hover:bg-brand hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
          Check
        </button>
      </div>
      {problem ? (
        <p id="code-problem" role="alert" className="mt-3 text-sm text-neg">
          {problem}
        </p>
      ) : null}
    </form>
  );
}
