"use client";

import { Paperclip } from "lucide-react";
import { useActionState, useRef } from "react";
import { send } from "@/lib/attempt";
import type { ActionResult } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * One tap to add a missing file to a record: choosing the file sends it. The
 * result is said beside the button.
 */
export function AttachFile({ action, name, value, label, describe }: { action: (f: FormData) => Promise<ActionResult>; name: string; value: string; label: string; describe: string }) {
  const form = useRef<HTMLFormElement>(null);
  const [state, submit, pending] = useActionState<ActionResult | null, FormData>(async (_, f) => send(action, f), null);
  return (
    <form ref={form} action={submit} className="flex items-center gap-2">
      <input type="hidden" name={name} value={value} />
      <label
        className={cn(
          "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[0.8125rem] font-medium whitespace-nowrap text-ink transition-[background-color,scale] duration-150 hover:bg-surface-2 active:scale-[0.98] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[var(--focus)]",
          pending && "pointer-events-none opacity-60",
        )}
      >
        <Paperclip className="size-3.5" aria-hidden />
        {pending ? "Adding..." : label}
        <span className="sr-only"> {describe}</span>
        <input type="file" name="file" accept="image/*,application/pdf" disabled={pending} className="sr-only" onChange={(e) => e.currentTarget.files?.length && form.current?.requestSubmit()} />
      </label>
      {state ? (
        <span role="status" className={cn("text-xs", state.ok ? "text-pos" : "text-neg")}>
          {state.message}
        </span>
      ) : null}
    </form>
  );
}
