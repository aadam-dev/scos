import { plural } from "@/lib/dates";

export interface WeeklyFacts {
  toSend: number;
  bare: number;
  minutes: number;
  requests: number;
  /** Members slipping or fallen away whom nobody has contacted lately. */
  calls?: number;
  meetings: number;
  /** The committee hasn't set when it meets. */
  noSchedule?: boolean;
}

/** The Monday note to a chair and secretary. Null when there is nothing worth a message. */
export function weeklyNote(f: WeeklyFacts): { title: string; body: string } | null {
  const waiting = [
    f.noSchedule && "no regular meeting day set",
    f.requests && `${plural(f.requests, "person", "people")} asking to join`,
    f.calls && `${plural(f.calls, "member")} worth a call`,
    f.minutes && `${plural(f.minutes, "meeting")} without minutes`,
    f.toSend && `${plural(f.toSend, "log")} to send to IOU${f.bare ? `, ${f.bare} without evidence` : ""}`,
  ].filter(Boolean) as string[];
  if (!waiting.length && !f.meetings) return null;
  const ahead = f.meetings ? `${plural(f.meetings, "meeting")} this week.` : "No meetings this week.";
  return { title: "Your committee this week", body: waiting.length ? `Waiting: ${waiting.join("; ")}. ${ahead}` : `Nothing is waiting on you. ${ahead}` };
}
