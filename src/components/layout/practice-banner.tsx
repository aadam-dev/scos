import { Suspense } from "react";
import { leaveSandbox, resetSandbox, switchSandboxRole } from "@/actions/sandbox";
import { PracticeNotice } from "@/components/layout/practice-notice";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { SafeForm } from "@/components/ui/safe-form";

const VIEWS = [
  ["member", "Member"],
  ["chair", "Chair"],
  ["secretary", "Secretary"],
  ["treasurer", "Treasurer"],
  ["officer", "Officer"],
] as const;

export function PracticeBanner({ view }: { view: string | null | undefined }) {
  const current = VIEWS.some(([key]) => key === view) ? view : "member";
  return (
    <div className="border-b border-line bg-[var(--iou-navy)] px-4 py-2 text-white print:hidden">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid gap-1">
          <p className="text-xs text-white/90">Practice committee. Nothing here is a real Student Committee.</p>
          <Suspense>
            <PracticeNotice />
          </Suspense>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SafeForm action={switchSandboxRole} className="flex flex-wrap gap-1">
            {VIEWS.map(([key, label]) => (
              <FormSubmitButton key={key} name="view" value={key} size="sm" variant={current === key ? "secondary" : "outline"} pendingLabel="Switching..." className={current === key ? "bg-white text-ink" : "border-white/40 bg-transparent text-white hover:bg-white/10"}>
                {label}
              </FormSubmitButton>
            ))}
          </SafeForm>
          <SafeForm action={resetSandbox}>
            <FormSubmitButton size="sm" variant="outline" pendingLabel="Resetting..." className="border-white/40 bg-transparent text-white hover:bg-white/10">Reset</FormSubmitButton>
          </SafeForm>
          <SafeForm action={leaveSandbox}>
            <FormSubmitButton size="sm" variant="outline" pendingLabel="Leaving..." className="border-white/40 bg-transparent text-white hover:bg-white/10">Leave practice</FormSubmitButton>
          </SafeForm>
        </div>
      </div>
    </div>
  );
}
