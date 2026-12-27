import { ActionForm } from "@/components/ui/action-form";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import type { ActionResult } from "@/lib/types";

/** Removing for good takes two steps: open, read what goes, then remove. */
export function ConfirmRemove({ label, children, action, name, value }: { label: string; children: React.ReactNode; action: (f: FormData) => Promise<ActionResult>; name: string; value: string }) {
  return (
    <details className="group">
      <summary className="w-fit cursor-pointer rounded-full text-[0.8125rem] font-medium text-neg hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus)]">{label}</summary>
      <ActionForm action={action} className="mt-3 grid justify-items-start gap-3">
        <input type="hidden" name={name} value={value} />
        <p className="max-w-[56ch] text-[0.8125rem] text-ink-2">{children}</p>
        <FormSubmitButton variant="destructive" pendingLabel="Removing...">
          Remove for good
        </FormSubmitButton>
      </ActionForm>
    </details>
  );
}
