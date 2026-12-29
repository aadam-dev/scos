import type { StatusTone } from "@/components/ui/status-chip";

/** Funding requests: a committee's budget, the officers' decision, the spending and the report. SCOS records it; IOU moves the money. */
export const FUNDING_STATUS = {
  draft: { label: "Draft", tone: "neutral" },
  sent: { label: "With the officers", tone: "brand" },
  question: { label: "Waiting for you", tone: "warn" },
  approved: { label: "Approved", tone: "pos" },
  declined: { label: "Declined", tone: "neg" },
  withdrawn: { label: "Taken back", tone: "neutral" },
  received: { label: "Money received", tone: "pos" },
  reported: { label: "Report sent", tone: "brand" },
  closed: { label: "Finished", tone: "neutral" },
} as const satisfies Record<string, { label: string; tone: StatusTone }>;
export type FundingStatus = keyof typeof FUNDING_STATUS;

/** The same stages, as an officer reads them. */
export function officerStatus(s: FundingStatus): { label: string; tone: StatusTone } {
  if (s === "sent") return { label: "To decide", tone: "warn" };
  if (s === "question") return { label: "Question asked", tone: "neutral" };
  if (s === "reported") return { label: "Report to check", tone: "warn" };
  return FUNDING_STATUS[s];
}

export interface FundingLine { id: string; sort: number; item: string; quantity: number; unit_cost: number; usd: number; approved: number | null }
export interface FundingRequest {
  id: string; committee_id: string; author_id: string | null; author_name: string; title: string; programme_on: string; half_year: string; place: string; audience: string; goal: string;
  needed_by: string | null; price_currency: string; rate: number; rate_on: string; own_share: number; asked: number; approved: number | null; returned: number; status: FundingStatus;
  sent_by: string | null; sent_at: string | null; decided_at: string | null; received_on: string | null; received_amount: number | null;
  report: string | null; report_people: number | null; reported_by: string | null; reported_at: string | null; closed_at: string | null; created_at: string; updated_at: string;
}
export const FUNDING_COLUMNS =
  "id, committee_id, author_id, author_name, title, programme_on, half_year, place, audience, goal, needed_by, price_currency, rate, rate_on, own_share, asked, approved, returned, status, sent_by, sent_at, decided_at, received_on, received_amount, report, report_people, reported_by, reported_at, closed_at, created_at, updated_at";
export const LINE_COLUMNS = "id, sort, item, quantity, unit_cost, usd, approved";

export const REPORT_DAYS = 14;
const DAY = 86_400_000;
/** The day the report is due: two weeks after the programme. */
export const reportDue = (r: Pick<FundingRequest, "programme_on">) => new Date(Date.parse(r.programme_on) + REPORT_DAYS * DAY).toISOString().slice(0, 10);
export const reportIsLate = (r: Pick<FundingRequest, "programme_on" | "status">, today = new Date().toISOString().slice(0, 10)) => r.status === "received" && reportDue(r) < today;

/** "2027-S1" as people say it. */
export const halfLabel = (h: string) => `${h.endsWith("S1") ? "January to June" : "July to December"} ${h.slice(0, 4)}`;
export const halfOf = (date: string) => `${date.slice(0, 4)}-S${Number(date.slice(5, 7)) <= 6 ? 1 : 2}`;
export const nextHalf = (h: string) => (h.endsWith("S1") ? `${h.slice(0, 4)}-S2` : `${Number(h.slice(0, 4)) + 1}-S1`);

const GIVEN: FundingStatus[] = ["approved", "received", "reported", "closed"];
/** What reached the committee, or what was approved while nothing has arrived. Money can come short. */
export const arrived = (r: Pick<FundingRequest, "approved" | "received_amount">) => Number(r.received_amount ?? r.approved ?? 0);
/** What one request takes from the fund. Once it is finished, only what arrived and stayed counts. */
export const taken = (r: Pick<FundingRequest, "status" | "approved" | "returned" | "received_amount">) => (r.status === "closed" ? arrived(r) : Number(r.approved ?? 0)) - Number(r.returned);
/** What a half-year's approvals have used, less anything sent back. */
export const givenIn = (list: Pick<FundingRequest, "half_year" | "status" | "approved" | "returned" | "received_amount">[], half: string) =>
  list.filter((r) => r.half_year === half && GIVEN.includes(r.status)).reduce((n, r) => n + taken(r), 0);

export interface OfficerMessage { id: string; author_id: string | null; author_name: string; from_officer: boolean; body: string; created_at: string }
export const MESSAGE_COLUMNS = "id, author_id, author_name, from_officer, body, created_at";
