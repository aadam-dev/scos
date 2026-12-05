"use client";

import { useActionState } from "react";
import type { ActionResult } from "@/lib/types";
import { cn } from "@/lib/utils";

type ActionFormProps = Omit<React.FormHTMLAttributes<HTMLFormElement>, "action"> & {
  /** Server action that returns an ActionResult. */
  action: (formData: FormData) => Promise<ActionResult>;
};

/**
 * Progressive-enhancement form around a server action that returns ActionResult.
 * Shows the result message inline, so no redirect or client fetch is needed.
 */
export function ActionForm({ action, children, className, ...props }: ActionFormProps) {
  const [state, formAction] = useActionState<ActionResult | null, FormData>(
    async (_previous, formData) => action(formData),
    null,
  );

  return (
    <form action={formAction} className={className} {...props}>
      {children}
      {state ? (
        <p
          role="status"
          className={cn(
            "mt-2 text-sm",
            state.ok ? "text-[color:var(--brand-strong,#1d4ed8)]" : "text-red-700",
          )}
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
