import { Archive, Download, FileText, ImageIcon, Palette } from "lucide-react";
import type { ReactNode } from "react";
import { ButtonLink, EmptyState, Section, Segmented } from "@/components/workspace";
import { shortDate } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

export const ASSET_KIND: Record<string, string> = { project: "Projects", template: "Templates", branding: "Branding", photo: "Photos", report: "Reports", other: "Other" };
const ICON: Record<string, ReactNode> = { photo: <ImageIcon />, branding: <Palette /> };

/** The committee's saved files, by kind. `actions` adds a control to each. */
export async function AssetList({ kind, base, actions }: { kind?: string; base: "/archive" | "/admin/archive"; actions?: (id: string, title: string) => ReactNode }) {
  const supabase = await createClient();
  const { data } = await supabase.from("committee_assets").select("id, title, description, category, year_term, tags, storage_path, created_at").eq("archived", false).order("created_at", { ascending: false });
  const all = data ?? [];
  const list = kind ? all.filter((a) => a.category === kind) : all;
  // One request signs every link, rather than one request per file.
  const { data: signed } = list.length ? await supabase.storage.from("committee-assets").createSignedUrls(list.map((a) => a.storage_path), 3600) : { data: [] };
  const urls = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const kinds = Object.keys(ASSET_KIND).filter((k) => all.some((a) => a.category === k));

  return (
    <Section
      id="files"
      title={kind ? (ASSET_KIND[kind] ?? "Files") : "Files"}
      actions={kinds.length > 1 ? <Segmented label="Kind of file" items={[{ href: base, label: "All", current: !kind }, ...kinds.map((k) => ({ href: `${base}?category=${k}`, label: ASSET_KIND[k]!, current: kind === k }))]} /> : undefined}
    >
      {list.length ? (
        <ul role="list" className="grid divide-y divide-line">
          {list.map((a) => {
            const url = urls.get(a.storage_path);
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3.5 first:pt-0 last:pb-0">
                <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-surface-2 text-ink-2 [&_svg]:size-5" aria-hidden>{ICON[a.category] ?? <FileText />}</span>
                <div className="grid min-w-40 flex-1 gap-0.5">
                  <span className="text-sm font-medium">{a.title}</span>
                  {a.description ? <span className="max-w-[65ch] text-[0.8125rem] text-ink-2">{a.description}</span> : null}
                  <span className="text-xs text-ink-3">{[a.year_term, `added ${shortDate(a.created_at)}`, ...(a.tags ?? [])].filter(Boolean).join(", ")}</span>
                </div>
                <div className="flex gap-2">
                  {url ? (
                    <ButtonLink href={url} target="_blank" rel="noreferrer" variant="secondary" size="sm" aria-label={`Download ${a.title}`}>
                      <Download aria-hidden /> Download
                    </ButtonLink>
                  ) : null}
                  {actions?.(a.id, a.title)}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={<Archive />} title="Nothing saved yet">Project packs, templates and photos kept here are ready for the next committee.</EmptyState>
      )}
    </Section>
  );
}
