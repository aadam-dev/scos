"use client";

import { Paperclip } from "lucide-react";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { uploadActivityMedia } from "@/actions/activities";
import { PhotoConsent } from "@/components/activities/photo-consent";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { WButton } from "@/components/workspace/button";
import { send } from "@/lib/attempt";
import type { ActionResult } from "@/lib/types";

/** Choose a file, say who is in it, done. */
export function AddEvidence({ id, title }: { id: string; title: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [state, submit, pending] = useActionState<ActionResult | null, FormData>(async (_, form) => {
    const result = await send(uploadActivityMedia, form);
    if (result.ok) setFile(null);
    return result;
  }, null);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  const image = Boolean(file?.type.startsWith("image/"));

  return (
    <>
      <label className="press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[0.8125rem] font-medium whitespace-nowrap text-ink hover:bg-surface-2 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[var(--focus)]">
        <Paperclip className="size-3.5" aria-hidden />
        Add evidence<span className="sr-only"> to {title}</span>
        <input
          ref={input}
          type="file"
          accept="image/*,application/pdf"
          className="sr-only"
          onChange={(e) => {
            const chosen = e.currentTarget.files?.[0] ?? null;
            setFile(chosen);
            setPreview(chosen?.type.startsWith("image/") ? URL.createObjectURL(chosen) : null);
            e.currentTarget.value = "";
          }}
        />
      </label>
      <Dialog open={Boolean(file)} onOpenChange={(open) => !open && !pending && setFile(null)}>
        <DialogContent className="gap-4 rounded-[20px] bg-surface p-5 text-ink sm:max-w-md">
          <div className="grid gap-1 pr-8">
            <DialogTitle className="text-[1.0625rem] leading-snug font-medium">Add evidence</DialogTitle>
            <DialogDescription className="text-[0.8125rem] text-ink-3">For “{title}”</DialogDescription>
          </div>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!file) return;
              const form = new FormData(e.currentTarget);
              form.set("activityId", id);
              form.set("file", file);
              startTransition(() => submit(form));
            }}
          >
            {preview && image ? (
              // eslint-disable-next-line @next/next/no-img-element -- a file still on this device
              <img src={preview} alt="The photo you chose" className="max-h-56 w-full rounded-[14px] bg-surface-2 object-contain" />
            ) : (
              <p className="flex items-center gap-2 rounded-[14px] bg-surface-2 p-3.5 text-sm break-all">
                <Paperclip className="size-4 shrink-0 text-ink-3" aria-hidden /> {file?.name}
              </p>
            )}
            {image ? <PhotoConsent /> : null}
            {state && !state.ok ? <p role="alert" className="text-[0.8125rem] text-neg">{state.message}</p> : null}
            <div className="flex justify-end gap-2">
              <WButton type="button" variant="quiet" onClick={() => setFile(null)} disabled={pending}>Cancel</WButton>
              <WButton type="submit" disabled={pending}>{pending ? "Adding..." : "Add to the log"}</WButton>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
