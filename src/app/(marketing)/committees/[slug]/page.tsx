import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { getPublicCommittee } from "@/lib/committee-map";
import { dayTime } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ slug: string }> };
const placeOf = (c: { city: string; country: string }) => [c.city, c.country === c.city ? "" : c.country].filter(Boolean).join(", ");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await getPublicCommittee((await params).slug);
  return c ? { title: `${c.name} | SCOS`, description: `${c.name}, ${placeOf(c)}: upcoming events and how to join.` } : { title: "Committee | SCOS" };
}

export default async function CommitteeDetailPage({ params }: Props) {
  const c = await getPublicCommittee((await params).slug);
  if (!c) notFound();
  const { data: events } = c.id
    ? await (await createClient()).from("events").select("id, title, starts_at, location").eq("committee_id", c.id).eq("published", true).neq("status", "cancelled").gte("starts_at", new Date().toISOString()).order("starts_at").limit(6)
    : { data: [] };

  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
      <p className="text-sm font-medium text-[color:var(--brand)]">{c.country_code === "PS" ? "Palestine" : c.country || c.country_code}</p>
      <h1 className="mt-2 text-4xl font-semibold tracking-tight text-balance">{c.name}</h1>
      <p className="mt-4 flex items-center gap-2 text-muted-foreground">
        <MapPin className="h-4 w-4 shrink-0" aria-hidden />
        {placeOf(c)}
        {c.is_placeholder ? " (approximate)" : ""}
      </p>

      <section className="mt-10 border-t border-border pt-8">
        <h2 className="text-xl font-semibold tracking-tight">Upcoming events</h2>
        {events?.length ? (
          <ul className="mt-3 divide-y divide-border">
            {events.map((e) => (
              <li key={e.id} className="grid gap-0.5 py-3.5">
                <span className="font-medium">{e.title}</span>
                <span className="text-sm text-muted-foreground">{[`${dayTime(e.starts_at)} GMT`, e.location].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-muted-foreground">Nothing is planned here yet. <Link href="/events" className="underline underline-offset-4">See events from every committee</Link>.</p>
        )}
      </section>

      <section className="mt-10 border-t border-border pt-8">
        <h2 className="text-xl font-semibold tracking-tight">Join this committee</h2>
        <p className="mt-3 max-w-prose text-muted-foreground">Sign in, choose this committee and say a little about yourself. The committee answers you in SCOS.</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/login" className={buttonVariants()}>Sign in to ask</Link>
          <Link href="/committees" className={buttonVariants({ variant: "outline" })}>Back to the map</Link>
        </div>
      </section>
    </div>
  );
}
