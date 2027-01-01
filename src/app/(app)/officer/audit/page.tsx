import { Download, ScrollText } from "lucide-react";
import { AuditList } from "@/components/audit/audit-list";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { ButtonLink, EmptyState, PageHeader, Section, WButton } from "@/components/workspace";
import { filterQuery, loadAudit, readFilters } from "@/lib/audit-log";
import { AREAS } from "@/lib/audit-text";
import { requireOfficerProfile } from "@/lib/officer";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Audit trail | SCOS" };

export default async function OfficerAuditPage({ searchParams }: PageProps<"/officer/audit">) {
  const [profile, params, supabase] = await Promise.all([requireOfficerProfile(), searchParams, createClient()]);
  const isOfficer = profile.platform_role === "officer";
  const filters = readFilters(params);
  const page = Math.min(1000, Math.max(0, Math.floor(Number(params.page)) || 0));
  const committeeQuery = supabase.from("committees").select("id, name").eq("is_sandbox", Boolean(profile.sandbox_view)).order("name");
  const [{ lines, more }, { data: committeeRows }] = await Promise.all([loadAudit(supabase, filters, page), committeeQuery]);
  const committees = new Map((committeeRows ?? []).map((c) => [c.id, c.name]));
  const filtered = Boolean(filterQuery(filters));

  return (
    <>
      <PageHeader
        title="Audit trail"
        description={`Every change to ${isOfficer ? "a committee's" : "your committee's"} records: who made it, when, and what it was before. SCOS writes it and nobody can edit it.`}
        actions={
          <ButtonLink href={`/api/exports/audit${filterQuery(filters)}`} variant="secondary" prefetch={false}>
            <Download className="size-4" aria-hidden /> Export to Excel
          </ButtonLink>
        }
      />

      <Section id="find" title="Find">
        <form action="/officer/audit" className="grid grid-cols-2 items-end gap-3 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto]">
          <div className="col-span-2 grid gap-1.5 lg:col-span-1">
            <Label htmlFor="who">Person</Label>
            <Input id="who" name="who" defaultValue={filters.who} placeholder="Part of a name" autoComplete="off" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="area">What</Label>
            <Select id="area" name="area" defaultValue={filters.area ?? ""}>
              <option value="">All changes</option>
              {Object.entries(AREAS).map(([key, a]) => (
                <option key={key} value={key}>
                  {a.label}
                </option>
              ))}
            </Select>
          </div>
          {isOfficer ? (
            <div className="grid gap-1.5">
              <Label htmlFor="committee">Committee</Label>
              <Select id="committee" name="committee" defaultValue={filters.committee ?? ""}>
                <option value="">All committees</option>
                {[...committees].map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="from">From</Label>
            <Input id="from" name="from" type="date" className="min-w-0 px-2 sm:px-3" defaultValue={filters.from ?? ""} />
          </div>
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="to">To</Label>
            <Input id="to" name="to" type="date" className="min-w-0 px-2 sm:px-3" defaultValue={filters.to ?? ""} />
          </div>
          <div className="flex gap-2">
            <WButton type="submit">Show</WButton>
            {filtered ? (
              <ButtonLink href="/officer/audit" variant="quiet">
                Clear
              </ButtonLink>
            ) : null}
          </div>
        </form>
      </Section>

      <Section id="trail" title={filtered ? "What was found" : "Latest"} description={page ? `Page ${page + 1}` : `Newest first, Accra time.${filters.area ? "" : " Notices SCOS sent are kept apart: choose Notices sent."}`}>
        {lines.length ? (
          <AuditList lines={lines} committees={isOfficer ? committees : new Map()} />
        ) : (
          <EmptyState icon={<ScrollText />} title={filtered ? "Nothing matches" : "Nothing recorded yet"}>
            {filtered ? "Try a longer period, or clear the filters." : "Changes to committee records will appear here as people make them."}
          </EmptyState>
        )}
        {page || more ? (
          <nav aria-label="Pages" className="flex justify-between gap-3 border-t border-line pt-4">
            {page ? (
              <ButtonLink href={`/officer/audit${filterQuery(filters, page > 1 ? { page: String(page - 1) } : {})}`} variant="secondary" size="sm">
                Newer
              </ButtonLink>
            ) : (
              <span />
            )}
            {more ? (
              <ButtonLink href={`/officer/audit${filterQuery(filters, { page: String(page + 1) })}`} variant="secondary" size="sm">
                Older
              </ButtonLink>
            ) : null}
          </nav>
        ) : null}
      </Section>
    </>
  );
}
