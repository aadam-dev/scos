"use client";

import { typedWords, useUnsaved } from "@/lib/use-unsaved";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Loader2, RotateCw, Search, Trash2, X } from "lucide-react";
import { saveAwarenessEntry, uploadAwarenessImage, updateAwarenessImage } from "@/actions/awareness-builder";
import { WButton } from "@/components/workspace";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ENTRY_KINDS, PLACE_SUGGESTIONS, PLATFORM_SUGGESTIONS, type EntryKind } from "@/lib/awareness/template";
import { attempt } from "@/lib/attempt";
import { cn } from "@/lib/utils";
import { compressImage } from "./compress-image";

export interface Teammate {
  id: string;
  name: string;
}

export interface ExistingImage {
  id: string;
  caption: string | null;
  showsPeople: boolean;
  consentConfirmed: boolean;
}

export interface EntryDraft {
  id?: string;
  kind: EntryKind;
  title: string;
  happenedOn: string | null;
  description: string;
  place: string | null;
  platform: string | null;
  reachEstimate: number | null;
  status: "draft" | "ready" | "included" | "excluded";
  tags: string[];
  images: ExistingImage[];
}

type Pending = {
  key: string;
  file: File;
  preview: string;
  caption: string;
  showsPeople: boolean;
  consent: boolean;
  state: "waiting" | "uploading" | "done" | "failed";
  error?: string;
};

const blank: EntryDraft = {
  kind: "team_activity",
  title: "",
  happenedOn: null,
  description: "",
  place: null,
  platform: null,
  reachEstimate: null,
  status: "draft",
  tags: [],
  images: [],
};

/**
 * One piece of Awareness evidence: what happened, who took part, and the photos or
 * screenshots that prove it. Built for a phone: pick several photos at once, caption
 * each, tag teammates, save. Photos upload one at a time after the details are saved,
 * so a dropped connection loses one photo, not the whole entry, and can be retried.
 */
export function EvidenceForm({
  cycleId,
  teammates,
  meId,
  allowIndividual,
  consentRequired,
  initial,
  onDone,
}: {
  cycleId: string;
  teammates: Teammate[];
  meId: string;
  allowIndividual: boolean;
  consentRequired: boolean;
  initial?: EntryDraft;
  onDone?: () => void;
}) {
  const router = useRouter();
  const start = initial ?? blank;
  const [entryId, setEntryId] = useState(start.id);
  const [kind, setKind] = useState<EntryKind>(start.kind);
  const [tags, setTags] = useState<string[]>(start.tags);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<Pending[]>([]);
  const [existing, setExisting] = useState<ExistingImage[]>(start.images);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, startTransition] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const unsavedRef = useUnsaved();

  // Release object URLs when previews go away.
  useEffect(() => () => pending.forEach((p) => URL.revokeObjectURL(p.preview)), [pending]);

  const kinds = (Object.keys(ENTRY_KINDS) as EntryKind[]).filter((k) => allowIndividual || k !== "individual_outreach");
  const isPromo = kind === "promo_post";
  const others = teammates.filter((t) => t.id !== meId);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? others.filter((t) => t.name.toLowerCase().includes(q)) : others;
  }, [others, query]);

  function addFiles(list: FileList | null) {
    if (!list?.length) return;
    const next = [...list].slice(0, 20).map((file) => ({
      key: crypto.randomUUID(),
      file,
      preview: URL.createObjectURL(file),
      caption: "",
      showsPeople: false,
      consent: false,
      state: "waiting" as const,
    }));
    setPending((p) => [...p, ...next]);
    unsavedRef.current = true;
    if (fileInput.current) fileInput.current.value = "";
  }

  const patch = (key: string, change: Partial<Pending>) => setPending((list) => list.map((p) => (p.key === key ? { ...p, ...change } : p)));

  async function uploadOne(id: string, p: Pending, index: number) {
    patch(p.key, { state: "uploading", error: undefined });
    try {
      const compressed = await compressImage(p.file);
      const fd = new FormData();
      fd.set("entryId", id);
      fd.set("file", compressed.file);
      fd.set("caption", p.caption);
      fd.set("sort", String(existing.length + index));
      fd.set("showsPeople", String(p.showsPeople));
      fd.set("consent", String(p.showsPeople && p.consent));
      if (compressed.width) fd.set("width", String(compressed.width));
      if (compressed.height) fd.set("height", String(compressed.height));
      const result = await uploadAwarenessImage(fd);
      patch(p.key, result.ok ? { state: "done" } : { state: "failed", error: result.message });
      return result.ok;
    } catch {
      patch(p.key, { state: "failed", error: "Upload interrupted. Check your connection and retry." });
      return false;
    }
  }

  function submit(form: HTMLFormElement, ready: boolean) {
    const fd = new FormData(form);
    if (entryId) fd.set("id", entryId);
    fd.set("cycleId", cycleId);
    fd.set("kind", kind);
    fd.set("ready", String(ready));
    fd.delete("tags");
    tags.forEach((t) => fd.append("tags", t));

    const missingCaption = pending.some((p) => p.state !== "done" && !p.caption.trim());
    if (ready && missingCaption) {
      setMessage({ ok: false, text: "Add a caption to every photo: who, where, what happened." });
      return;
    }

    startTransition(async () => {
      setMessage(null);
      const saved = await attempt<Awaited<ReturnType<typeof saveAwarenessEntry>>>(() => saveAwarenessEntry(fd));
      if (!saved.ok || !("id" in saved) || !saved.id) {
        setMessage({ ok: false, text: saved.message });
        return;
      }
      setEntryId(saved.id);
      const queue = pending.filter((p) => p.state !== "done");
      let failed = 0;
      for (const [i, p] of queue.entries()) {
        if (!(await uploadOne(saved.id, p, i))) failed += 1;
      }
      if (failed) {
        setMessage({ ok: false, text: `Saved, but ${failed} photo${failed === 1 ? "" : "s"} didn't upload. Retry below.` });
        router.refresh();
        return;
      }
      unsavedRef.current = false;
      setMessage({ ok: true, text: saved.message });
      router.refresh();
      if (!initial) {
        form.reset();
        setPending([]);
        setTags([]);
        setEntryId(undefined);
      }
      onDone?.();
    });
  }

  async function saveExisting(img: ExistingImage, change: Partial<ExistingImage> & { remove?: boolean }) {
    const fd = new FormData();
    fd.set("id", img.id);
    if (change.caption !== undefined) fd.set("caption", change.caption ?? "");
    if (change.showsPeople !== undefined) fd.set("showsPeople", String(change.showsPeople));
    if (change.consentConfirmed !== undefined) fd.set("consent", String(change.consentConfirmed));
    if (change.remove) fd.set("remove", "true");
    const result = await attempt(() => updateAwarenessImage(fd));
    if (!result.ok) setMessage({ ok: false, text: result.message });
    else if (change.remove) setExisting((list) => list.filter((x) => x.id !== img.id));
    else setExisting((list) => list.map((x) => (x.id === img.id ? { ...x, ...change } : x)));
  }

  const locked = start.status === "included" || start.status === "excluded";

  return (
    <form
      className="grid gap-4"
      onInput={(e) => {
        if (typedWords(e)) unsavedRef.current = true;
      }}
      onSubmit={(e) => {
        e.preventDefault();
        submit(e.currentTarget, true);
      }}
    >
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium text-ink">What kind of evidence?</legend>
        <div className="flex flex-wrap gap-2" role="radiogroup">
          {kinds.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-[0.8125rem] transition-colors",
                kind === k ? "border-brand bg-brand-soft text-ink" : "border-line text-ink-2 hover:border-line-strong",
              )}
            >
              {ENTRY_KINDS[k].label}
            </button>
          ))}
        </div>
        <p className="text-[0.8125rem] text-ink-3">{ENTRY_KINDS[kind].hint}</p>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label htmlFor="ev-title">Title</Label>
          <Input id="ev-title" name="title" required minLength={3} maxLength={160} defaultValue={start.title} placeholder={isPromo ? "Instagram reel on Islamic finance" : "Talk at Achimota School"} />
        </div>
        <div>
          <Label htmlFor="ev-date">Date</Label>
          <Input id="ev-date" name="happenedOn" type="date" defaultValue={start.happenedOn ?? ""} />
        </div>
        <div>
          <Label htmlFor="ev-reach">People reached (estimate)</Label>
          <Input id="ev-reach" name="reachEstimate" type="number" min={0} inputMode="numeric" defaultValue={start.reachEstimate ?? ""} placeholder={isPromo ? "Views or reach" : "Roughly how many"} />
        </div>
        {isPromo ? (
          <div>
            <Label htmlFor="ev-platform">Platform</Label>
            <Input id="ev-platform" name="platform" list="ev-platforms" defaultValue={start.platform ?? ""} placeholder="Instagram, WhatsApp…" />
            <datalist id="ev-platforms">
              {PLATFORM_SUGGESTIONS.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </div>
        ) : (
          <div>
            <Label htmlFor="ev-place">Where</Label>
            <Input id="ev-place" name="place" list="ev-places" defaultValue={start.place ?? ""} placeholder="School, masjid, campus…" />
            <datalist id="ev-places">
              {PLACE_SUGGESTIONS.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </div>
        )}
        <div className="sm:col-span-2">
          <Label htmlFor="ev-desc">What happened</Label>
          <Textarea id="ev-desc" name="description" rows={3} maxLength={4000} defaultValue={start.description} placeholder="A few sentences: who you reached, what you shared, how it went." />
        </div>
      </div>

      <fieldset className="grid gap-2">
        <legend className="text-sm font-medium text-ink">Who took part with you?</legend>
        {tags.length ? (
          <div className="flex flex-wrap gap-1.5">
            {tags.map((id) => {
              const t = teammates.find((x) => x.id === id);
              return (
                <span key={id} className="inline-flex items-center gap-1 rounded-full bg-brand-soft py-1 pr-1 pl-2.5 text-[0.8125rem] text-ink">
                  {t?.name ?? "Teammate"}
                  <button type="button" aria-label={`Remove ${t?.name ?? "teammate"}`} onClick={() => setTags((x) => x.filter((y) => y !== id))} className="rounded-full p-0.5 hover:bg-surface">
                    <X className="size-3.5" aria-hidden />
                  </button>
                </span>
              );
            })}
          </div>
        ) : null}
        {others.length ? (
          <div className="rounded-card border border-line">
            <label className="flex items-center gap-2 border-b border-field px-3">
              <Search className="size-4 text-ink-3" aria-hidden />
              <span className="sr-only">Find a teammate</span>
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a teammate" className="h-10 flex-1 bg-transparent text-sm outline-none" />
            </label>
            <ul className="max-h-44 overflow-y-auto py-1">
              {shown.map((t) => {
                const on = tags.includes(t.id);
                return (
                  <li key={t.id}>
                    <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-surface-2">
                      <input type="checkbox" checked={on} onChange={() => setTags((x) => (on ? x.filter((y) => y !== t.id) : [...x, t.id]))} className="size-4 accent-[var(--brand)]" />
                      {t.name}
                    </label>
                  </li>
                );
              })}
              {!shown.length ? <li className="px-3 py-2 text-[0.8125rem] text-ink-3">No one matches.</li> : null}
            </ul>
          </div>
        ) : (
          <p className="text-[0.8125rem] text-ink-3">No other members in your committee yet.</p>
        )}
        <p className="text-[0.8125rem] text-ink-3">Tagged members are notified and credited in the report.</p>
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="text-sm font-medium text-ink">Photos and screenshots</legend>

        {existing.length ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {existing.map((img) => (
              <li key={img.id} className="grid grid-cols-[88px_minmax(0,1fr)] gap-3 rounded-card border border-line p-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- served from the access-checked documents route */}
                <img src={`/api/documents/${img.id}`} alt={img.caption ?? "Evidence photo"} className="size-[88px] rounded-[6px] object-cover" />
                <div className="grid content-start gap-1.5">
                  <Input aria-label="Caption" defaultValue={img.caption ?? ""} placeholder="Caption: who, where, what" onBlur={(e) => e.target.value !== (img.caption ?? "") && saveExisting(img, { caption: e.target.value })} className="h-9" />
                  <PhotoFlags
                    showsPeople={img.showsPeople}
                    consent={img.consentConfirmed}
                    consentRequired={consentRequired}
                    onChange={(v) => saveExisting(img, { showsPeople: v.showsPeople, consentConfirmed: v.consent })}
                  />
                  <button type="button" onClick={() => saveExisting(img, { remove: true })} className="inline-flex w-fit items-center gap-1 text-[0.8125rem] text-ink-3 hover:text-neg">
                    <Trash2 className="size-3.5" aria-hidden /> Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}

        {pending.length ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {pending.map((p) => (
              <li key={p.key} className={cn("grid grid-cols-[88px_minmax(0,1fr)] gap-3 rounded-card border p-2", p.state === "failed" ? "border-neg/40" : "border-line")}>
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
                  <img src={p.preview} alt="" className="size-[88px] rounded-[6px] object-cover" />
                  {p.state === "uploading" ? (
                    <span className="absolute inset-0 grid place-items-center rounded-[6px] bg-black/40 text-white">
                      <Loader2 className="size-5 animate-spin" aria-label="Uploading" />
                    </span>
                  ) : null}
                </div>
                <div className="grid content-start gap-1.5">
                  <Input aria-label="Caption" value={p.caption} onChange={(e) => patch(p.key, { caption: e.target.value })} placeholder="Caption: who, where, what" className="h-9" disabled={p.state === "done"} />
                  <PhotoFlags showsPeople={p.showsPeople} consent={p.consent} consentRequired={consentRequired} onChange={(v) => patch(p.key, { showsPeople: v.showsPeople, consent: v.consent })} />
                  <div className="flex items-center gap-3 text-[0.8125rem]">
                    {p.state === "done" ? <span className="text-pos">Uploaded</span> : null}
                    {p.state === "failed" ? (
                      <>
                        <span className="text-neg">{p.error}</span>
                        {entryId ? (
                          <button type="button" onClick={() => uploadOne(entryId, p, 0)} className="inline-flex items-center gap-1 text-brand">
                            <RotateCw className="size-3.5" aria-hidden /> Retry
                          </button>
                        ) : null}
                      </>
                    ) : null}
                    {p.state === "waiting" || p.state === "failed" ? (
                      <button type="button" onClick={() => setPending((x) => x.filter((y) => y.key !== p.key))} className="inline-flex items-center gap-1 text-ink-3 hover:text-neg">
                        <Trash2 className="size-3.5" aria-hidden /> Remove
                      </button>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : null}

        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-card border border-dashed border-line-strong px-4 py-5 text-sm text-ink-2 hover:bg-surface-2">
          <ImagePlus className="size-5" aria-hidden />
          Add photos or screenshots
          <input ref={fileInput} type="file" accept="image/*" multiple className="sr-only" onChange={(e) => addFiles(e.target.files)} />
        </label>
        {consentRequired ? (
          <p className="text-[0.8125rem] text-ink-3">
            Photos showing people go in the report only once you confirm they (or a parent, for children) agreed to be photographed.
          </p>
        ) : null}
      </fieldset>

      {locked ? (
        <p className="rounded-card bg-surface-2 px-3 py-2 text-[0.8125rem] text-ink-2">
          The chair or secretary has already {start.status === "included" ? "placed this in the report" : "left this out of the report"}. Changes you save still apply.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <WButton type="submit" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {initial ? "Save" : "Save and mark ready"}
        </WButton>
        {!locked ? (
          <WButton type="button" variant="secondary" disabled={busy} onClick={(e) => submit(e.currentTarget.form!, false)}>
            Save as draft
          </WButton>
        ) : null}
        {message ? (
          <p role="status" className={cn("text-[0.8125rem]", message.ok ? "text-pos" : "text-neg")}>
            {message.text}
          </p>
        ) : null}
      </div>
    </form>
  );
}

function PhotoFlags({
  showsPeople,
  consent,
  consentRequired,
  onChange,
}: {
  showsPeople: boolean;
  consent: boolean;
  consentRequired: boolean;
  onChange: (v: { showsPeople: boolean; consent: boolean }) => void;
}) {
  return (
    <div className="grid gap-1 text-[0.8125rem] text-ink-2">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={showsPeople} onChange={(e) => onChange({ showsPeople: e.target.checked, consent: e.target.checked ? consent : false })} className="size-4 accent-[var(--brand)]" />
        Shows people&apos;s faces
      </label>
      {showsPeople && consentRequired ? (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={consent} onChange={(e) => onChange({ showsPeople, consent: e.target.checked })} className="size-4 accent-[var(--brand)]" />
          They agreed to be photographed
        </label>
      ) : null}
    </div>
  );
}
