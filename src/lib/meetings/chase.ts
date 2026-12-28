/**
 * When to ask again. SCOS keeps asking until the thing is done, or someone says the meeting didn't happen,
 * but it gets less frequent: after 1 day, then 2, then 4, then every week.
 */
export type ChaseStage = "confirm" | "minutes" | "sign";
const HOUR = 3_600_000;
/** How long after the meeting (or after the minutes were sent) the first one goes out. */
const FIRST: Record<ChaseStage, number> = { confirm: 1 * HOUR, minutes: 18 * HOUR, sign: 24 * HOUR };
const GAPS = [24, 48, 96, 168].map((h) => h * HOUR);

export function chaseDue(c: { stage: ChaseStage; since: string; last_at: string | null; times: number | null }, now = new Date()): boolean {
  if (!c.last_at) return now.getTime() - Date.parse(c.since) >= FIRST[c.stage];
  // An hour's grace, so a reminder doesn't slip later each time.
  return now.getTime() - Date.parse(c.last_at) >= GAPS[Math.min(Math.max(c.times ?? 1, 1), GAPS.length) - 1]! - HOUR;
}

/** Nobody is asked for minutes at three in the morning. */
export function daytime(timeZone: string, now = new Date()): boolean {
  let hour = now.getUTCHours();
  try {
    hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(now));
  } catch {
    // An unknown zone follows Accra, which is UTC.
  }
  return hour >= 8 && hour < 21;
}

/** Who to ask: the person responsible first; from the third time, the chair and secretary as well. */
export function chaseWho(c: { stage: ChaseStage; chair_id: string | null; secretary_id: string | null; times: number | null }, admins: string[], signers: string[]): string[] {
  const escalate = (c.times ?? 0) >= 2;
  const own = c.stage === "sign" ? signers : c.stage === "minutes" ? (c.secretary_id ? [c.secretary_id] : admins) : [c.chair_id, c.secretary_id].filter((x): x is string => Boolean(x));
  return [...new Set([...own, ...((escalate && c.stage !== "sign") || !own.length ? admins : [])])];
}
