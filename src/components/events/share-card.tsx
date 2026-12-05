"use client";

import { useMemo, useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";

export type ShareCardEvent = {
  title: string;
  summary?: string | null;
  /** ISO timestamp. */
  startsAt: string;
  timezone?: string | null;
  location?: string | null;
  joinUrl?: string | null;
  /** Public event page, e.g. https://scos.example.com/events/abc */
  pageUrl?: string | null;
  committeeName?: string | null;
};

/** Pure: builds WhatsApp-friendly text (uses *bold* WhatsApp markup, no HTML). */
export function buildShareText(event: ShareCardEvent, locale = "en-GB"): string {
  const when = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: event.timezone || undefined,
    timeZoneName: "short",
  }).format(new Date(event.startsAt));

  const lines = [
    `*${event.title}*`,
    event.committeeName ? `Hosted by ${event.committeeName}` : null,
    "",
    event.summary?.trim() || null,
    event.summary?.trim() ? "" : null,
    `🗓 ${when}`,
    event.location ? `📍 ${event.location}` : null,
    event.joinUrl ? `🔗 Join: ${event.joinUrl}` : null,
    event.pageUrl ? `ℹ️ Details: ${event.pageUrl}` : null,
    "",
    "See you there! — IOU Student Committees",
  ];

  return lines.filter((l): l is string => l !== null).join("\n");
}

export function ShareCard({ event }: { event: ShareCardEvent }) {
  const [copied, setCopied] = useState(false);
  const text = useMemo(() => buildShareText(event), [event]);
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(text)}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section
      aria-label="Share this event"
      className="rounded-[16px] border border-border bg-card p-4 shadow-sm"
    >
      <h3 className="text-sm font-semibold text-foreground">Share on WhatsApp</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Ready-to-send message. Edit it in WhatsApp before sending.
      </p>

      <pre
        className="mt-3 max-h-56 overflow-auto whitespace-pre-wrap rounded-[10px] bg-muted p-3 text-sm leading-relaxed text-foreground"
        data-testid="share-text"
      >
        {text}
      </pre>

      <div className="mt-3 flex flex-wrap gap-2">
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ size: "sm" })}
        >
          <MessageCircle className="mr-2 h-4 w-4" aria-hidden />
          Open WhatsApp
        </a>
        <Button type="button" size="sm" variant="outline" onClick={copy}>
          {copied ? (
            <Check className="mr-2 h-4 w-4" aria-hidden />
          ) : (
            <Copy className="mr-2 h-4 w-4" aria-hidden />
          )}
          {copied ? "Copied" : "Copy text"}
        </Button>
      </div>
    </section>
  );
}
