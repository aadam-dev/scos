"use client";

import { useActionState, useRef } from "react";
import { keepPlace } from "@/lib/after-action";
import { send } from "@/lib/attempt";
import type { ActionResult } from "@/lib/types";
import { typedWords, useUnsaved } from "@/lib/use-unsaved";
import { cn } from "@/lib/utils";

type ActionFormProps = Omit<React.FormHTMLAttributes<HTMLFormElement>, "action"> & {
  /** Server action that returns an ActionResult. */
  action: (formData: FormData) => Promise<ActionResult>;
};

/**
 * Progressive-enhancement form around a server action that returns ActionResult.
 * Shows the result message inline, so no redirect or client fetch is needed.
 * React clears a form after its action. If the save was refused, that would throw away what was typed, so it is kept.
 */
export function ActionForm({ action, children, className, onInput, ...props }: ActionFormProps) {
  const refused = useRef(false);
  const busy = useRef(false);
  const unsavedRef = useUnsaved();
  const settle = useRef<((message?: string) => void) | null>(null);
  const [state, formAction] = useActionState<ActionResult | null, FormData>(
    async (_previous, formData) => {
      try {
        const result = await send(action, formData);
        refused.current = result ? !result.ok : false;
        if (!refused.current) unsavedRef.current = false;
        settle.current?.(result?.ok ? result.message : undefined);
        return result;
      } finally {
        busy.current = false;
      }
    },
    null,
  );

  return (
    <form
      action={formAction}
      className={className}
      onSubmit={(e) => {
        // A second press before the first is answered would save it twice.
        if (busy.current) e.preventDefault();
        else {
          busy.current = true;
          settle.current = keepPlace(e.currentTarget);
        }
      }}
      onInput={(e) => {
        if (typedWords(e)) unsavedRef.current = true;
        onInput?.(e);
      }}
      onReset={(e) => {
        if (refused.current) e.preventDefault();
        refused.current = false;
      }}
      {...props}
    >
      {children}
      {state ? (
        <p
          role="status"
          className={cn(
            "mt-2 text-sm",
            state.ok ? "text-pos" : "text-neg",
          )}
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
