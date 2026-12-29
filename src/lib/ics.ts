import type { Event } from "@/lib/types";

type IcsEvent = Pick<Event, "id" | "title" | "summary" | "starts_at" | "ends_at" | "location" | "join_url"> &
  Partial<Pick<Event, "status">>;

function toIcsUtc(iso: string) {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function escapeText(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** RFC 5545 line folding at 75 octets (approximated by characters). */
function fold(line: string) {
  if (line.length <= 75) return line;
  const parts: string[] = [line.slice(0, 75)];
  for (let i = 75; i < line.length; i += 74) parts.push(` ${line.slice(i, i + 74)}`);
  return parts.join("\r\n");
}

function eventLines(event: IcsEvent): string[] {
  const start = new Date(event.starts_at);
  const end = event.ends_at ? new Date(event.ends_at) : new Date(start.getTime() + 60 * 60 * 1000);
  const description = [event.summary, event.join_url ? `Join: ${event.join_url}` : ""].filter(Boolean).join("\n\n");
  return [
    "BEGIN:VEVENT",
    `UID:${event.id}@scos`,
    `DTSTAMP:${toIcsUtc(new Date().toISOString())}`,
    `DTSTART:${toIcsUtc(start.toISOString())}`,
    `DTEND:${toIcsUtc(end.toISOString())}`,
    `SUMMARY:${escapeText(event.title)}`,
    `DESCRIPTION:${escapeText(description)}`,
    ...(event.location ? [`LOCATION:${escapeText(event.location)}`] : []),
    ...(event.join_url ? [`URL:${event.join_url.replace(/[\r\n]/g, "")}`] : []),
    `STATUS:${event.status === "cancelled" ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT",
  ];
}

function calendar(events: IcsEvent[], extra: string[] = [], prodId = "-//SCOS//Student Committees//EN") {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:${prodId}`, "CALSCALE:GREGORIAN", "METHOD:PUBLISH", ...extra, ...events.flatMap(eventLines), "END:VCALENDAR"];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

export const buildEventIcs = (event: IcsEvent, opts: { prodId?: string; origin?: string } = {}) => calendar([event], [], opts.prodId);

/** Many events in one calendar that an app reads again every few hours. */
export const buildCalendar = (events: IcsEvent[], name: string) => calendar(events, [`X-WR-CALNAME:${escapeText(name)}`, "REFRESH-INTERVAL;VALUE=DURATION:PT4H", "X-PUBLISHED-TTL:PT4H"]);
