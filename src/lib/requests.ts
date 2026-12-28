/** What a committee can ask the SC Officers for. */
export const REQUEST_KINDS = {
  speaker: { label: "Approve a speaker", hint: "Ask before you invite them. Say who they are, the topic and the date.", placeholder: "Who they are, what they'd speak about, and links to their past talks" },
  /** Funding has its own pages now, with a budget. This is only for requests sent before that. */
  funding: { label: "Funding", hint: "", placeholder: "" },
  issue: { label: "A student's issue", hint: "Something a student needs IOU to sort out. Only you, your chair and secretary, and the officers can read it.", placeholder: "What happened, and what they have tried already" },
  idea: { label: "An idea", hint: "Something that would work well where you are.", placeholder: "The idea, and why it fits your area" },
} as const;
export type RequestKind = keyof typeof REQUEST_KINDS;

export const REQUEST_STATUS = {
  open: { label: "Sent", tone: "warn" },
  approved: { label: "Approved", tone: "pos" },
  declined: { label: "Declined", tone: "neg" },
  answered: { label: "Answered", tone: "pos" },
  looking: { label: "Being looked at", tone: "brand" },
  waiting: { label: "Waiting for you", tone: "warn" },
  solved: { label: "Solved", tone: "pos" },
  withdrawn: { label: "Taken back", tone: "neutral" },
} as const;

export interface OfficerRequest {
  id: string; committee_id: string; author_id: string | null; author_name: string; kind: RequestKind; title: string; details: string;
  amount: number | null; currency: string | null; needed_by: string | null; status: keyof typeof REQUEST_STATUS; reply: string | null; decided_at: string | null; created_at: string;
  urgent: boolean; owner_id: string | null; first_reply_at: string | null;
}
export const REQUEST_COLUMNS = "id, committee_id, author_id, author_name, kind, title, details, amount, currency, needed_by, status, reply, decided_at, created_at, urgent, owner_id, first_reply_at";
/** Speakers and money are approved or declined. The rest get a reply. */
export const isDecision = (k: RequestKind) => k === "speaker" || k === "funding";
export const money = (r: Pick<OfficerRequest, "amount" | "currency">) => (r.amount ? `${r.currency} ${Number(r.amount).toLocaleString("en-GB", { maximumFractionDigits: 2 })}` : null);

/** The stages of an issue as an officer reads them. */
export const officerStage = (s: OfficerRequest["status"]) => (s === "open" ? { label: "Nobody has it yet", tone: "warn" as const } : s === "waiting" ? { label: "Waiting for the committee", tone: "neutral" as const } : REQUEST_STATUS[s]);

export const DAYS_TO_ANSWER = 3;
const waitedDays = (r: Pick<OfficerRequest, "created_at">, now: Date) => Math.floor((now.getTime() - Date.parse(r.created_at)) / 86_400_000);
/** Nobody has replied and it is urgent, or three days have passed. */
export const isOverdue = (r: Pick<OfficerRequest, "urgent" | "first_reply_at" | "created_at">, now = new Date()) => !r.first_reply_at && (r.urgent || waitedDays(r, now) >= DAYS_TO_ANSWER);
/** Unanswered and urgent first, then unanswered for longest, then the rest by age. */
export function byNeed<T extends Pick<OfficerRequest, "urgent" | "first_reply_at" | "created_at">>(list: T[]): T[] {
  const rank = (r: T) => (r.first_reply_at ? 2 : 0) + (r.urgent ? 0 : 1);
  return [...list].sort((a, b) => rank(a) - rank(b) || a.created_at.localeCompare(b.created_at));
}
