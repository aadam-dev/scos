import { ChevronDown, Search } from "lucide-react";
import { setCertificateWithdrawn } from "@/actions/certificates";
import { HistoryButton } from "@/components/audit/history-button";
import { ActionForm } from "@/components/ui/action-form";
import { ButtonLink, EmptyState, Section, StatusChip, WButton } from "@/components/workspace";
import { readCode, showCode, type Certificate } from "@/lib/certificate";
import { hours, plainDate, plural } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

const field =
  "h-9 min-w-0 rounded-[10px] border border-line-strong bg-surface px-3 text-[0.8125rem] text-ink outline-none placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const MOST = 100;

/** Certificates this person may see (the database decides which), with a way to withdraw one. */
export async function CertificateList({ path, q, withCommittee = false }: { path: string; q?: string; withCommittee?: boolean }) {
  const supabase = await createClient();
  const find = q?.trim().slice(0, 80) ?? "";
  let query = supabase
    .from("certificates")
    .select("id, code, member_id, committee_id, member_name, committee_name, period_start, period_end, minutes, logs, issued_at, withdrawn_at, withdrawn_reason", { count: "exact" })
    .order("issued_at", { ascending: false })
    .limit(MOST);
  const code = readCode(find);
  if (code) query = query.eq("code", code);
  else if (find) query = query.ilike("member_name", `%${find.replace(/[\\%_]/g, "\\$&")}%`);
  const { data, count, error } = await query;
  const list = (data ?? []) as Certificate[];

  return (
    <Section
      id="issued"
      title="Issued"
      description={error ? undefined : (count ?? 0) > MOST ? `The latest ${MOST} of ${count}` : plural(count ?? 0, "certificate")}
      actions={
        <form action={path} role="search" className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          <input name="q" defaultValue={find} placeholder="Name or code" aria-label="Find a certificate by name or code" className={`${field} w-44 max-w-full`} />
          <WButton type="submit" size="sm" variant="secondary" aria-label="Search">
            <Search aria-hidden />
          </WButton>
          {find ? <ButtonLink href={path} size="sm" variant="quiet">Clear</ButtonLink> : null}
        </form>
      }
    >
      {error ? (
        <EmptyState title="The certificates could not be loaded">Reload the page to try again.</EmptyState>
      ) : !list.length ? (
        <EmptyState title={find ? "Nothing matches" : "No certificates yet"}>
          {find ? "Try part of the member's name, or the full code." : "One appears here when a member downloads theirs, once IOU has reviewed some of their hours."}
        </EmptyState>
      ) : (
        <ul role="list" aria-label="Certificates" className="grid divide-y divide-line">
          {list.map((c) => (
            <li key={c.id} className="py-3.5 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <div className="min-w-0 flex-1 basis-60">
                  <p dir="auto" className="truncate font-medium text-ink">{c.member_name}</p>
                  <p className="text-xs text-ink-3">
                    {[withCommittee ? c.committee_name : null, `Issued ${plainDate(c.issued_at)}`].filter(Boolean).join(" · ")} · <span className="font-mono">{showCode(c.code)}</span>
                  </p>
                </div>
                <p className="num text-sm text-ink">
                  {hours(c.minutes)} h<span className="text-ink-3"> · {plural(c.logs, "log")}</span>
                </p>
                <StatusChip label={c.withdrawn_at ? "Withdrawn" : "Issued"} tone={c.withdrawn_at ? "neg" : "pos"} />
                <div className="flex min-w-0 flex-wrap items-center gap-1">
                  <ButtonLink href={`/verify/${showCode(c.code)}`} size="sm" variant="quiet" aria-label={`Check page for ${c.member_name}'s certificate`}>
                    Check page
                  </ButtonLink>
                  <HistoryButton id={c.id} title={`${c.member_name}'s certificate`} />
                </div>
              </div>
              {c.withdrawn_at ? (
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-[0.8125rem] text-ink-2">
                  <p className="min-w-0 break-words">
                    Withdrawn {plainDate(c.withdrawn_at)}: {c.withdrawn_reason}
                  </p>
                  <ActionForm key="restore" action={setCertificateWithdrawn}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="withdraw" value="no" />
                    <WButton type="submit" size="sm" variant="secondary" aria-label={`Restore ${c.member_name}'s certificate`}>Restore</WButton>
                  </ActionForm>
                </div>
              ) : (
                <details className="group mt-1">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-full py-1 text-[0.8125rem] text-ink-3 transition-colors hover:text-ink [&::-webkit-details-marker]:hidden" aria-label={`Withdraw ${c.member_name}'s certificate`}>
                    Withdraw <ChevronDown className="size-3.5 transition-transform duration-150 group-open:rotate-180" aria-hidden />
                  </summary>
                  <ActionForm key="withdraw" action={setCertificateWithdrawn} className="mt-2 flex flex-wrap items-center gap-2">
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="withdraw" value="yes" />
                    <input name="reason" required minLength={3} maxLength={500} placeholder="Reason, e.g. wrong hours" aria-label={`Reason for withdrawing ${c.member_name}'s certificate`} className={`${field} w-full sm:w-72`} />
                    <WButton type="submit" size="sm" variant="danger">Withdraw certificate</WButton>
                    <p className="basis-full text-xs text-ink-3">The check page will say it was withdrawn. The member is told, with your reason; the public never sees it.</p>
                  </ActionForm>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
