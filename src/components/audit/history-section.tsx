import { AuditList } from "@/components/audit/audit-list";
import { Section } from "@/components/workspace/section";
import { loadHistory } from "@/lib/audit-log";
import type { AuditLine } from "@/lib/audit-text";
import { createClient } from "@/lib/supabase/server";

/** A record's history at the foot of its page: the latest few, with the rest folded away. */
export async function HistorySection({ id, title }: { id: string; title: string }) {
  let lines: AuditLine[] | null = null;
  try {
    lines = await loadHistory(await createClient(), id);
  } catch (error) {
    console.error("[history]", error);
  }
  const first = lines?.slice(0, 6) ?? [];
  const rest = lines?.slice(6) ?? [];
  return (
    <Section id="history" title="History" description="Who did what, and when. It can't be edited.">
      {lines === null ? (
        <p role="alert" className="text-[0.875rem] text-ink-2">The history could not be loaded. Refresh the page to try again.</p>
      ) : lines.length ? (
        <>
          <AuditList lines={first} recordTitle={title} />
          {rest.length ? (
            <details className="group">
              <summary className="w-fit cursor-pointer rounded-full px-3 py-1.5 text-[0.8125rem] font-medium text-brand-strong hover:bg-surface-2 group-open:mb-3">Earlier history ({rest.length})</summary>
              <AuditList lines={rest} recordTitle={title} />
            </details>
          ) : null}
        </>
      ) : (
        <p className="text-[0.875rem] text-ink-3">Nothing recorded yet. Changes made from now on will show here.</p>
      )}
    </Section>
  );
}
