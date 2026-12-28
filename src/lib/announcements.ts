import type { StatusTone } from "@/components/ui/status-chip";

/** What a message asks of the people who get it, and how far it has got. Pure, so the demo page can use it too. */
export type Ask = "none" | "confirm" | "coming" | "answer";
export type Reply = "yes" | "maybe" | "no" | "read" | "answered";

export const ASKS: { key: Ask; label: string; hint: string }[] = [
  { key: "none", label: "News", hint: "For information. You see who opened it." },
  { key: "coming", label: "Invitation", hint: "A meeting or webinar. People say yes, maybe or no." },
  { key: "confirm", label: "Must read", hint: "Everyone confirms they have read it." },
  { key: "answer", label: "Question", hint: "Everyone writes you a short answer." },
];
export const REPLIES: Record<Reply, string> = { yes: "Yes", maybe: "Maybe", no: "No", read: "Read", answered: "Answered" };

export interface Message {
  id: string;
  scope: "global" | "committee";
  committee_id: string | null;
  title: string;
  body: string;
  published_at: string | null;
  created_at: string;
  created_by: string | null;
  audience: "everyone" | "leads" | "committees";
  committee_ids: string[];
  ask: Ask;
  urgent: boolean;
  happens_at: string | null;
  link: string | null;
  reply_by: string | null;
  withdrawn_at: string | null;
}
export interface Receipt {
  opened_at: string | null;
  reply: Reply | null;
  note: string | null;
  replied_at: string | null;
}
export interface Reach {
  sent: number;
  opened: number;
  replied: number;
  yes: number;
  maybe: number;
  no: number;
}

type Asking = Pick<Message, "ask" | "happens_at" | "withdrawn_at">;
/** Replies close when the event starts or the message is withdrawn. */
export const isOpen = (m: Asking, now = new Date()) => m.ask !== "none" && !m.withdrawn_at && !(m.happens_at && new Date(m.happens_at) < now);
export const needsMyReply = (m: Asking, mine: Receipt | null | undefined, now = new Date()) => Boolean(mine) && isOpen(m, now) && !mine!.replied_at;

/** What the reader has done with it, in a word or two. */
export function myState(m: Asking, mine: Receipt | null | undefined, now = new Date()): { label: string; tone: StatusTone } | null {
  if (m.withdrawn_at) return { label: "Withdrawn", tone: "neutral" };
  if (!mine) return null;
  if (mine.reply) return { label: { yes: "You said yes", maybe: "You said maybe", no: "You said no", read: "Confirmed", answered: "Answered" }[mine.reply], tone: mine.reply === "maybe" ? "neutral" : mine.reply === "no" ? "neutral" : "pos" };
  if (isOpen(m, now)) return { label: "Reply needed", tone: "warn" };
  return mine.opened_at ? null : { label: "New", tone: "brand" };
}

export const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
/** Who is still to act: news waits to be opened, anything else waits for a reply. */
export const waitingFor = (ask: Ask, r: Pick<Reach, "sent" | "opened" | "replied">) => r.sent - (ask === "none" ? r.opened : r.replied);

export function audienceLabel(m: Pick<Message, "scope" | "audience" | "committee_ids">) {
  if (m.scope === "committee") return "Our committee";
  return m.audience === "leads" ? "All chairs and secretaries" : m.audience === "committees" ? `${m.committee_ids.length} ${m.committee_ids.length === 1 ? "committee" : "committees"}` : "Every committee";
}
