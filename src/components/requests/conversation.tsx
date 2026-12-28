import { dayTime } from "@/lib/dates";
import type { OfficerMessage } from "@/lib/funding";
import { cn } from "@/lib/utils";

/** What has been said, oldest first. The reader's own side sits on the right, as in any chat. */
export function Conversation({ messages, officer, me }: { messages: OfficerMessage[]; officer: boolean; me: string }) {
  if (!messages.length) return null;
  return (
    <ol aria-label="Conversation" className="grid gap-4">
      {messages.map((m) => {
        const ours = m.from_officer === officer;
        return (
          <li key={m.id} className={cn("grid max-w-[min(38rem,88%)] gap-1", ours && "justify-self-end")}>
            <p className={cn("px-1 text-xs text-ink-3", ours && "text-right")}>{m.author_id === me ? "You" : m.author_name}{m.from_officer ? ", SC Officer" : ""} · {dayTime(m.created_at)}</p>
            <p className={cn("rounded-[16px] px-3.5 py-2.5 text-[0.9375rem] break-words whitespace-pre-wrap text-ink", ours ? "bg-brand-tint" : "bg-surface-2")}>{m.body}</p>
          </li>
        );
      })}
    </ol>
  );
}
