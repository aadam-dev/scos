/** What a committee can ask the SC Officers for. */
export const REQUEST_KINDS = {
  speaker: { label: "Approve a speaker", hint: "Ask before you invite them. Say who they are, the topic and the date.", placeholder: "Who they are, what they'd speak about, and links to their past talks" },
  funding: { label: "Funding", hint: "IOU needs to approve the money before you spend it.", placeholder: "What it's for, what each part costs, and what you expect from it" },
  issue: { label: "A student's issue", hint: "Something a student needs IOU to sort out. Only you, your chair and secretary, and the officers can read it.", placeholder: "What happened, and what they have tried already" },
  idea: { label: "An idea", hint: "Something that would work well where you are.", placeholder: "The idea, and why it fits your area" },
} as const;
export type RequestKind = keyof typeof REQUEST_KINDS;

export const REQUEST_STATUS = {
  open: { label: "Waiting", tone: "warn" },
  approved: { label: "Approved", tone: "pos" },
  declined: { label: "Declined", tone: "neg" },
  answered: { label: "Answered", tone: "pos" },
  withdrawn: { label: "Taken back", tone: "neutral" },
} as const;

export interface OfficerRequest {
  id: string; committee_id: string; author_id: string | null; author_name: string; kind: RequestKind; title: string; details: string;
  amount: number | null; currency: string | null; needed_by: string | null; status: keyof typeof REQUEST_STATUS; reply: string | null; decided_at: string | null; created_at: string;
}
export const REQUEST_COLUMNS = "id, committee_id, author_id, author_name, kind, title, details, amount, currency, needed_by, status, reply, decided_at, created_at";
/** Speakers and money are approved or declined. The rest get a reply. */
export const isDecision = (k: RequestKind) => k === "speaker" || k === "funding";
export const money = (r: Pick<OfficerRequest, "amount" | "currency">) => (r.amount ? `${r.currency} ${Number(r.amount).toLocaleString("en-GB", { maximumFractionDigits: 2 })}` : null);
