import { Download, FileSpreadsheet, FileText, FolderOpen, ImageIcon, Search } from "lucide-react";
import Link from "@/components/workspace/link";
import { HistoryButton } from "@/components/audit/history-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ButtonLink, EmptyState, PageHeader, Section, SectionError, Segmented, WButton } from "@/components/workspace";
import { shortDate } from "@/lib/dates";
import { fileUrl, FOLDERS, libraryHref, PAGE, readLibraryFilters, recordHref, sizeText, type Folder, type LibraryRow } from "@/lib/library";
import { getShellData } from "@/lib/shell";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/profile";

export const metadata = { title: "Documents | SCOS" };

const icon = (mime: string) => (mime.startsWith("image/") ? <ImageIcon /> : /sheet|excel|csv/.test(mime) ? <FileSpreadsheet /> : <FileText />);

export default async function DocumentsPage({ searchParams }: PageProps<"/documents">) {
  const [profile, { viewer }, params, supabase] = await Promise.all([requireProfile(), getShellData(), searchParams, createClient()]);
  const f = readLibraryFilters(params);

  let query = supabase.from("document_library").select("*").order("created_at", { ascending: false }).order("id").range(f.page * PAGE, f.page * PAGE + PAGE);
  if (f.folder) query = query.eq("folder", f.folder);
  if (f.committee && viewer.officer) query = query.eq("committee_id", f.committee);
  for (const word of f.q.split(" ").filter(Boolean)) query = query.or(`name.ilike.*${word}*,about.ilike.*${word}*`);
  const committeeQuery = viewer.officer
    ? supabase.from("committees").select("id, name").eq(profile.sandbox_view ? "is_sandbox" : "is_active", true).order("name")
    : Promise.resolve({ data: [] as { id: string; name: string }[] });
  const [{ data, error }, { data: committees }] = await Promise.all([query.returns<LibraryRow[]>(), committeeQuery]);
  if (error) console.error("[documents]", error.message);
  const rows = (data ?? []).slice(0, PAGE);
  const more = (data?.length ?? 0) > PAGE;
  const owners = [...new Set(rows.map((r) => r.owner_id).filter(Boolean))] as string[];
  const { data: people } = owners.length ? await supabase.from("profiles").select("id, full_name").in("id", owners) : { data: [] };
  const nameOf = new Map((people ?? []).map((p) => [p.id, p.full_name]));
  const committeeOf = new Map((committees ?? []).map((c) => [c.id, c.name.replace(/ Student Committee$/, "")]));
  const filtered = Boolean(f.folder || f.q || f.committee);

  return (
    <>
      <PageHeader
        title="Documents"
        description={viewer.officer ? "Every file committees have shared with the programme, in one place." : viewer.admin ? "Every file your committee keeps, wherever it was added." : "The files you can open: your own evidence, and what your committee shares."}
        actions={viewer.admin ? <ButtonLink href="/admin/archive" variant="secondary">Add to the archive</ButtonLink> : null}
      />
      <Section
        id="library"
        title={f.folder ? FOLDERS[f.folder] : "All files"}
        actions={<Segmented label="Folder" items={[{ href: libraryHref(f, { folder: null }), label: "All", current: !f.folder }, ...(Object.keys(FOLDERS) as Folder[]).map((k) => ({ href: libraryHref(f, { folder: k }), label: FOLDERS[k], current: f.folder === k }))]} />}
      >
        <form action="/documents" role="search" className="flex flex-wrap gap-2">
          {f.folder ? <input type="hidden" name="folder" value={f.folder} /> : null}
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <Input name="q" type="search" defaultValue={f.q} key={f.q} placeholder="Search by name" aria-label="Search files by name" className="pl-9" />
          </div>
          {viewer.officer ? (
            <Select name="committee" defaultValue={f.committee ?? ""} aria-label="Committee" className="w-auto max-sm:flex-1">
              <option value="">All committees</option>
              {(committees ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          ) : null}
          <WButton type="submit" variant="secondary">Search</WButton>
          {f.q || f.committee ? <ButtonLink href={libraryHref(f, { q: "", committee: null })} variant="quiet">Clear</ButtonLink> : null}
        </form>

        {error ? (
          <SectionError what="the files" retryHref={libraryHref(f)} />
        ) : rows.length ? (
          <ul role="list" aria-label="Files" className="grid divide-y divide-line">
            {rows.map((r) => {
              const record = recordHref(r, viewer);
              const meta = [FOLDERS[r.folder], r.committee_id ? committeeOf.get(r.committee_id) : viewer.officer ? "Programme" : null, r.owner_id === profile.id ? "you" : r.owner_id ? nameOf.get(r.owner_id) : null, shortDate(r.created_at), sizeText(r.size_bytes)].filter(Boolean).join(", ");
              return (
                <li key={`${r.source}:${r.id}`} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-surface-2 text-ink-2 [&_svg]:size-5" aria-hidden>{icon(r.mime)}</span>
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <a href={fileUrl(r)} target="_blank" rel="noreferrer" className="w-fit max-w-full truncate rounded-[4px] text-sm font-medium underline-offset-4 hover:underline">{r.name}</a>
                    {r.about && r.about !== r.name ? <span className="truncate text-[0.8125rem] text-ink-2">{r.about}</span> : null}
                    <span className="truncate text-xs text-ink-3">{meta}</span>
                  </div>
                  {record ? <Link href={record} className="hidden shrink-0 rounded-full px-3 py-1.5 text-[0.8125rem] text-brand hover:bg-brand-tint sm:block">Go to record</Link> : null}
                  {r.source === "documents" ? <HistoryButton id={r.id} title={r.name} /> : null}
                  {r.downloadable ? (
                    <a href={fileUrl(r, true)} aria-label={`Download ${r.name}`} title="Download" className="press grid size-9 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"><Download className="size-4" aria-hidden /></a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={<FolderOpen />} title={filtered ? "Nothing matches" : "No files yet"}>
            {filtered ? "Try another folder or a shorter word." : "Evidence, receipts, minutes and reports appear here as they are added."}
          </EmptyState>
        )}
        {f.page || more ? (
          <nav aria-label="Pages" className="flex justify-between gap-3 border-t border-line pt-4">
            {f.page ? <ButtonLink href={libraryHref(f, { page: f.page - 1 })} variant="secondary" size="sm">Newer</ButtonLink> : <span />}
            {more ? <ButtonLink href={libraryHref(f, { page: f.page + 1 })} variant="secondary" size="sm">Older</ButtonLink> : null}
          </nav>
        ) : null}
      </Section>
    </>
  );
}
