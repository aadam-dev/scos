import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/status-chip";

export const metadata: Metadata = {
  title: "Events calendar | SCOS",
  description: "Upcoming Student Committee webinars, booths, and workshops.",
};

export default async function PublicEventsPage() {
  const supabase = await createClient();
  let events: Array<{
    id: string;
    title: string;
    summary: string;
    starts_at: string;
    location: string | null;
    join_url: string | null;
    event_type?: string;
  }> = [];

  const { data } = await supabase
    .from("events")
    .select("id, title, summary, starts_at, location, join_url, event_type")
    .eq("published", true)
    .gte("starts_at", new Date().toISOString())
    .order("starts_at", { ascending: true })
    .limit(30);

  if (data?.length) {
    events = data;
  } else {
    const { data: webinars } = await supabase
      .from("sc_webinars")
      .select("id, title, summary, starts_at, location, join_url")
      .eq("published", true)
      .order("starts_at", { ascending: true })
      .limit(30);
    events = (webinars ?? []).map((w) => ({ ...w, event_type: "webinar" }));
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
      <h1 className="text-4xl font-semibold tracking-tight">Upcoming events</h1>
      <p className="mt-3 text-muted-foreground">Cross-SC calendar. Signed-in members RSVP from My events.</p>
      <div className="mt-10 space-y-4">
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">No published events yet.</p>
        ) : (
          events.map((e) => (
            <article key={e.id} className="rounded-[16px] border border-border bg-card p-5">
              {e.event_type ? <StatusChip label={e.event_type} tone="brand" /> : null}
              <h2 className="mt-2 text-xl font-semibold">{e.title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{e.summary}</p>
              <p className="mt-3 text-sm">
                {new Date(e.starts_at).toLocaleString()}
                {e.location ? ` · ${e.location}` : ""}
              </p>
              {e.join_url ? (
                <Link href={e.join_url} className="mt-4 inline-block">
                  <Button size="sm">Join</Button>
                </Link>
              ) : null}
            </article>
          ))
        )}
      </div>
    </div>
  );
}
