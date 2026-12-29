"use client";

import { useRef, useState } from "react";
import { attempt } from "@/lib/attempt";

type SafeFormProps = Omit<React.FormHTMLAttributes<HTMLFormElement>, "action"> & { action: (formData: FormData) => Promise<unknown> };

/** A form whose action moves on to another page. If the connection drops, the words stay and it says so. */
export function SafeForm({ action, children, ...props }: SafeFormProps) {
  const failed = useRef(false);
  const busy = useRef(false);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      {...props}
      action={async (form) => {
        if (busy.current) return;
        busy.current = true;
        try {
          const result = await attempt(() => action(form));
          const lost = result as { ok?: boolean; message?: string } | undefined;
          failed.current = lost?.ok === false;
          setProblem(failed.current ? (lost?.message ?? null) : null);
        } finally {
          busy.current = false;
        }
      }}
      onReset={(e) => {
        if (failed.current) e.preventDefault();
        failed.current = false;
      }}
    >
      {children}
      {problem ? <p role="alert" className="mt-2 text-sm text-neg">{problem}</p> : null}
    </form>
  );
}
