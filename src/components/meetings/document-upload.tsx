"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { prepareMeetingDocument, recordMeetingDocument } from "@/actions/meeting-documents";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { WButton } from "@/components/workspace";
import { createClient } from "@/lib/supabase/client";

const ACCEPT = ".pdf,.ppt,.pptx,.doc,.docx,.xlsx,.csv,.jpg,.jpeg,.png,.webp";

export function MeetingDocumentUpload({ meetingId, participantsOnly }: { meetingId: string; participantsOnly: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  function upload(form: HTMLFormElement) {
    const files = [...(input.current?.files ?? [])];
    if (!files.length) return setStatus({ ok: false, message: "Choose a file first." });
    const access = (new FormData(form).get("access") as "committee" | "participants" | "officers") ?? "committee";
    const downloadable = new FormData(form).get("downloadable") === "on";
    start(async () => {
      const supabase = createClient();
      const done: string[] = [];
      for (const file of files) {
        setStatus({ ok: true, message: `Uploading ${file.name}…` });
        const prepared = await prepareMeetingDocument({ meetingId, name: file.name, type: file.type, size: file.size });
        if (!prepared.ok) return setStatus({ ok: false, message: `${file.name}: ${prepared.message}` });
        const { error } = await supabase.storage.from("documents").uploadToSignedUrl(prepared.path, prepared.token, file, { contentType: file.type });
        if (error) return setStatus({ ok: false, message: `${file.name} didn't upload. Check your connection and try again.` });
        const recorded = await recordMeetingDocument({ meetingId, docId: prepared.docId, path: prepared.path, name: file.name, type: file.type, access, downloadable });
        if (!recorded.ok) return setStatus({ ok: false, message: `${file.name}: ${recorded.message}` });
        done.push(file.name);
      }
      if (input.current) input.current.value = "";
      setStatus({ ok: true, message: done.length === 1 ? `${done[0]} added.` : `${done.length} documents added.` });
      router.refresh();
    });
  }

  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        upload(e.currentTarget);
      }}
    >
      <div className="sm:col-span-2">
        <Label htmlFor="meeting-docs">Add documents</Label>
        <input
          ref={input}
          id="meeting-docs"
          type="file"
          multiple
          accept={ACCEPT}
          className="block w-full text-[0.875rem] text-ink-2 file:mr-3 file:rounded-control file:border file:border-line file:bg-surface file:px-3 file:py-1.5 file:text-ink"
        />
        <p className="mt-1 text-[0.75rem] text-ink-3">PDF, slides, Word, Excel or images, up to 25 MB each. To show slides in the meeting, share them as PDF.</p>
      </div>
      <div>
        <Label htmlFor="doc-access">Who can open them</Label>
        <Select id="doc-access" name="access" defaultValue={participantsOnly ? "participants" : "committee"}>
          <option value="committee">Everyone who can see the meeting</option>
          <option value="participants">Only people invited</option>
          <option value="officers">Organisers and IOU officers</option>
        </Select>
      </div>
      <label className="flex items-center gap-2 self-end pb-2 text-[0.875rem] text-ink-2">
        <input type="checkbox" name="downloadable" defaultChecked className="size-4 accent-[var(--brand)]" /> Allow downloads
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <WButton type="submit" size="sm" disabled={pending}>
          {pending ? "Uploading…" : "Upload"}
        </WButton>
        {status ? (
          <p role="status" className={status.ok ? "text-[0.8125rem] text-ink-2" : "text-[0.8125rem] text-neg"}>
            {status.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
