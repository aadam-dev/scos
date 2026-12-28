import { Check, CircleHelp, X } from "lucide-react";
import { replyToAnnouncement } from "@/actions/announcements";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { WButton, buttonClass } from "@/components/workspace";
import type { Ask, Receipt } from "@/lib/announcements";
import { cn } from "@/lib/utils";

const CHOICES = [
  { key: "yes", label: "Yes", icon: Check, on: "border-pos bg-pos-soft text-pos" },
  { key: "maybe", label: "Maybe", icon: CircleHelp, on: "border-brand bg-brand-tint text-brand-strong" },
  { key: "no", label: "No", icon: X, on: "border-line-strong bg-surface-2 text-ink" },
] as const;

/** One tap for an invitation, then a note if there is something to add. */
export function ReplyCard({ id, ask, mine }: { id: string; ask: Ask; mine: Receipt }) {
  if (ask === "confirm")
    return mine.replied_at ? (
      <p className="flex items-center gap-2 text-sm font-medium text-pos"><Check className="size-4" aria-hidden /> You confirmed that you&apos;ve read this.</p>
    ) : (
      <ActionForm action={replyToAnnouncement}>
        <input type="hidden" name="id" value={id} />
        <WButton type="submit" size="lg" name="reply" value="read"><Check aria-hidden /> I&apos;ve read this</WButton>
      </ActionForm>
    );
  if (ask === "answer")
    return (
      <ActionForm action={replyToAnnouncement} className="grid gap-3" key={mine.replied_at ?? ""}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="reply" value="answered" />
        <Field id="note" label="Your answer"><Textarea id="note" name="note" rows={4} required maxLength={1000} defaultValue={mine.note ?? ""} /></Field>
        <WButton type="submit" variant={mine.replied_at ? "secondary" : "primary"} className="justify-self-start">{mine.replied_at ? "Change my answer" : "Send my answer"}</WButton>
      </ActionForm>
    );
  return (
    <div className="grid gap-5" key={mine.replied_at ?? ""}>
      <ActionForm action={replyToAnnouncement}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="note" value={mine.note ?? ""} />
        <div role="group" aria-label="Can you come?" className="grid grid-cols-3 gap-2">
          {CHOICES.map((c) => (
            <button key={c.key} type="submit" name="reply" value={c.key} aria-pressed={mine.reply === c.key} className={buttonClass("secondary", "lg", cn("px-2", mine.reply === c.key && c.on))}>
              <c.icon aria-hidden /> {c.label}
            </button>
          ))}
        </div>
      </ActionForm>
      {mine.reply ? (
        <ActionForm action={replyToAnnouncement} className="grid gap-3">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="reply" value={mine.reply} />
          <Field id="note" label="Add a note (optional)"><Textarea id="note" name="note" rows={2} maxLength={1000} defaultValue={mine.note ?? ""} placeholder="I'll be ten minutes late" /></Field>
          <WButton type="submit" variant="secondary" className="justify-self-start">Save the note</WButton>
        </ActionForm>
      ) : null}
    </div>
  );
}
