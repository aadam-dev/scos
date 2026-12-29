"use client";

import { FileText } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { WButton } from "@/components/workspace/button";

export interface LogFile {
  id: string;
  href: string;
  name: string;
  image: boolean;
}

/** Everything needed to check a log before it goes to IOU: what happened, where, and the proof. */
export function LogDetails({ title, meta, about, place, files, back, pending, onBack }: { title: string; meta: string; about: string; place: string; files: LogFile[]; back: string | null; pending: boolean; onBack: () => void }) {
  return (
    <Dialog>
      <DialogTrigger aria-label={`Open ${title}`} title="Open" className="press grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-[var(--focus)]">
        <FileText className="size-4" aria-hidden />
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] gap-4 overflow-y-auto rounded-[20px] bg-surface p-5 text-ink sm:max-w-lg">
        <div className="grid gap-1 pr-8">
          <DialogTitle className="text-[1.0625rem] leading-snug font-medium break-words">{title}</DialogTitle>
          <DialogDescription className="text-[0.8125rem] text-ink-3">{[meta, place].filter(Boolean).join(", ")}</DialogDescription>
        </div>
        <p className="text-[0.875rem] break-words whitespace-pre-wrap text-ink-2">{about}</p>
        {files.length ? (
          <ul aria-label="Evidence" className="grid gap-2 sm:grid-cols-2">
            {files.map((f) => (
              <li key={f.id}>
                <a href={f.href} target="_blank" rel="noopener" className="grid gap-1.5 rounded-[14px] bg-surface-2 p-2 text-[0.8125rem] break-all hover:text-brand focus-visible:outline-2 focus-visible:outline-[var(--focus)]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- served by SCOS after an access check */}
                  {f.image ? <img src={f.href} alt="" loading="lazy" className="h-36 w-full rounded-[10px] object-cover" /> : null}
                  {f.name}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[0.8125rem] text-ink-3">No evidence has been added.</p>
        )}
        {back ? <WButton type="button" variant="secondary" size="sm" className="justify-self-start" disabled={pending} onClick={onBack}>{back}</WButton> : null}
      </DialogContent>
    </Dialog>
  );
}
