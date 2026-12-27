export interface Shared {
  title: string;
  body?: string | null;
  startsAt?: string | null;
  timezone?: string | null;
  location?: string | null;
  joinUrl?: string | null;
  pageUrl?: string | null;
  from?: string | null;
}

/** A message ready for WhatsApp, where *stars* make bold. Signed by the committee, never by the university. */
export function shareText(s: Shared): string {
  const when = s.startsAt
    ? new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: s.timezone || "Africa/Accra", timeZoneName: "short" }).format(new Date(s.startsAt))
    : null;
  const facts = [when && `When: ${when}`, s.location && `Where: ${s.location}`, s.joinUrl && `Join: ${s.joinUrl}`, s.pageUrl && `Details: ${s.pageUrl}`].filter(Boolean).join("\n");
  return [`*${s.title.replace(/\*/g, "").trim()}*`, s.body?.trim(), facts, s.from].filter(Boolean).join("\n\n");
}
