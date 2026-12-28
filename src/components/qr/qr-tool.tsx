"use client";

import { Download, QrCode, Share2, X } from "lucide-react";
import { useState } from "react";
import { removeLink, saveLink } from "@/actions/links";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { EmptyState, Section, TwoColumn, WButton } from "@/components/workspace";
import { cleanLink, fileName, LABEL_MAX, QR_INKS, qrLayout, qrSvg, type QrInk } from "@/lib/qr-image";
import { QrCard } from "./qr-card";

export interface SavedLink {
  id: string;
  title: string;
  url: string;
  owner_id: string | null;
}

/** Drawn at whole pixels a square, so the edges stay sharp on paper. */
function toPng(link: string, label: string, ink: QrInk): Promise<Blob> {
  const { d, size, text, font, height } = qrLayout(link, label);
  const scale = Math.ceil(1600 / size);
  const canvas = document.createElement("canvas");
  canvas.width = size * scale;
  canvas.height = Math.round(height * scale);
  const c = canvas.getContext("2d");
  if (!c) return Promise.reject(new Error("no canvas"));
  c.fillStyle = "#fff";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.scale(scale, scale);
  c.fillStyle = QR_INKS[ink].color;
  c.fill(new Path2D(d));
  if (text) {
    c.font = `600 ${font}px Inter, Helvetica, Arial, sans-serif`;
    c.textAlign = "center";
    c.fillText(text, size / 2, size + font * 0.35);
  }
  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error("no picture"))), "image/png"));
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function QrTool({ links, admin, viewerId }: { links: SavedLink[]; admin: boolean; viewerId: string }) {
  const [raw, setRaw] = useState("");
  const [label, setLabel] = useState("");
  const [ink, setInk] = useState<QrInk>("blue");
  const [note, setNote] = useState("");
  const link = cleanLink(raw);
  const saved = links.some((l) => l.url === link);
  const groups = [
    { title: "Your committee's", list: links.filter((l) => !l.owner_id), mine: admin },
    { title: "Yours", list: links.filter((l) => l.owner_id === viewerId), mine: true },
  ].filter((g) => g.list.length);

  async function png(share: boolean) {
    if (!link) return;
    setNote("");
    try {
      const blob = await toPng(link, label, ink);
      const name = `${fileName(link, label)}.png`;
      const file = new File([blob], name, { type: "image/png" });
      if (share && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else {
        save(blob, name);
        setNote("The picture is in your downloads.");
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setNote("The picture could not be made. Try the print file.");
    }
  }

  return (
    <TwoColumn
      main={
        <>
          <Section id="make" title="Your link">
            <Field id="qr-link" label="Link" hint={raw && !link ? undefined : "Your referral link, an event, a form: anything that starts with https://"}>
              <Input id="qr-link" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={raw} onChange={(e) => setRaw(e.target.value)} placeholder="https://" maxLength={700} aria-invalid={raw && !link ? true : undefined} aria-describedby={raw && !link ? "qr-link-error" : undefined} />
              {raw && !link ? <p id="qr-link-error" role="alert" className="text-xs text-neg">That doesn&apos;t look like a full https:// link.</p> : null}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="qr-label" label="Words under the code (optional)">
                <Input id="qr-label" value={label} maxLength={LABEL_MAX} onChange={(e) => setLabel(e.target.value)} placeholder="Study with IOU" />
              </Field>
              <fieldset>
                <legend className="mb-1.5 text-[0.8125rem] font-medium text-ink-2">Colour</legend>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(QR_INKS) as QrInk[]).map((k) => (
                    <label key={k} className="press flex min-h-10 cursor-pointer items-center gap-2 rounded-control border border-line-strong px-3 text-sm has-checked:border-brand has-checked:bg-brand-tint">
                      <input type="radio" name="ink" checked={ink === k} onChange={() => setInk(k)} className="sr-only" />
                      <span aria-hidden className="size-3.5 rounded-full border border-white/30" style={{ background: QR_INKS[k].color }} />
                      {QR_INKS[k].label}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          </Section>
          <Section id="saved" title="Saved links" description="Keep the ones you use often, and pick them with one tap.">
            {groups.map((g) => (
              <div key={g.title}>
                <h3 className="mb-1 text-[0.8125rem] font-medium text-ink-3">{g.title}</h3>
                <ul className="divide-y divide-line">
                  {g.list.map((l) => (
                    <li key={l.id} className="flex items-center gap-2 py-2">
                      <button type="button" onClick={() => setRaw(l.url)} aria-pressed={l.url === link} className="press grid min-w-0 flex-1 rounded-control px-2 py-1.5 text-left hover:bg-surface-2 aria-pressed:bg-brand-tint">
                        <span className="truncate text-sm font-medium">{l.title}</span>
                        <span className="truncate text-xs text-ink-3">{l.url.replace(/^https:\/\//, "")}</span>
                      </button>
                      {g.mine ? (
                        <ActionForm action={removeLink}>
                          <input type="hidden" name="id" value={l.id} />
                          <WButton type="submit" size="sm" variant="quiet" aria-label={`Remove ${l.title}`}><X className="size-4" aria-hidden /></WButton>
                        </ActionForm>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {link && !saved ? (
              <ActionForm action={saveLink} className="grid gap-3 border-t border-line pt-4 first:border-0 first:pt-0 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
                <input type="hidden" name="url" value={link} />
                <Field id="qr-title" label="Save this link as"><Input id="qr-title" name="title" required minLength={2} maxLength={60} placeholder="My referral link" /></Field>
                {admin ? (
                  <Field id="qr-whose" label="For">
                    <Select id="qr-whose" name="whose" defaultValue="committee"><option value="committee">The committee</option><option value="me">Just me</option></Select>
                  </Field>
                ) : null}
                <WButton type="submit" variant="secondary">Save link</WButton>
              </ActionForm>
            ) : !groups.length ? (
              <p className="text-[0.8125rem] text-ink-3">Nothing saved yet. Type a link above, and you can save it here.</p>
            ) : null}
          </Section>
        </>
      }
      side={
        <Section id="code" title="Your QR code" className="xl:sticky xl:top-4">
          {link ? (
            <>
              <QrCard link={link} label={label} ink={ink} />
              <div className="flex flex-wrap justify-center gap-2">
                <WButton type="button" onClick={() => void png(false)}><Download className="size-4" aria-hidden /> Picture (PNG)</WButton>
                <WButton type="button" variant="secondary" onClick={() => save(new Blob([qrSvg(link, label, ink)], { type: "image/svg+xml" }), `${fileName(link, label)}.svg`)}><Download className="size-4" aria-hidden /> For print (SVG)</WButton>
                <WButton type="button" variant="quiet" className="sm:hidden" onClick={() => void png(true)}><Share2 className="size-4" aria-hidden /> Share</WButton>
              </div>
              <p role="status" className="min-h-5 text-center text-[0.8125rem] text-ink-2">{note}</p>
              <p className="border-t border-line pt-3 text-[0.8125rem] text-ink-3">The code holds the link itself, so it works for as long as the link does. Scan it once with your phone before you print.</p>
            </>
          ) : (
            <EmptyState icon={<QrCode />} title="Add a link to see its code">It is made on your device. Nothing is sent anywhere.</EmptyState>
          )}
        </Section>
      }
    />
  );
}
