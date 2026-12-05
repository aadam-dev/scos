import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { CommitteesMap } from "@/components/map/committees-map";
import { COMMITTEE_SEEDS } from "@/content/committees-seed";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Student Committees map | SCOS",
  description:
    "Interactive map of IOU Student Committees worldwide, including Palestine. Self-hosted — no Google Maps.",
};

export default function CommitteesPage() {
  const committees = COMMITTEE_SEEDS.filter((c) => c.is_public && c.status === "active");

  return (
    <div className="bg-[color:var(--bg,var(--paper))]">
      <section className="border-b border-border">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <p className="mb-3 text-xs font-medium uppercase tracking-[0.14em] text-[color:var(--brand)]">
            Global network
          </p>
          <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-foreground md:text-5xl">
            Student Committees on the map
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
            Every SC that runs on SCOS. The basemap is self-hosted OpenStreetMap tiles —
            not Google — so Palestine stays labelled. Pins marked approximate are placeholders
            until chairs confirm coordinates.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <CommitteesMap committees={committees} className="relative h-[520px] w-full overflow-hidden rounded-[22px] border border-border shadow-sm" />
        <p className="mt-3 text-sm text-muted-foreground">
          {committees.length} committees · brass markers are Palestine · blue markers are other SCs
        </p>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {committees.map((c) => (
            <Link
              key={c.slug}
              href={`/committees/${c.slug}`}
              className="group rounded-[16px] border border-border bg-card p-4 transition hover:border-[color:var(--brand)]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-foreground group-hover:text-[color:var(--brand)]">
                    {c.name}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {c.city}, {c.country_code}
                  </p>
                </div>
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums">
                  {c.country_code}
                </span>
              </div>
              {c.is_placeholder ? (
                <p className="mt-3 text-xs text-muted-foreground">Placeholder location</p>
              ) : null}
            </Link>
          ))}
        </div>
      </section>

      <section className="border-t border-border bg-muted/40 py-16">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 sm:px-6 md:flex-row md:items-center lg:px-8">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Bring your committee onto SCOS</h2>
            <p className="mt-2 max-w-xl text-muted-foreground">
              Chairs and secretaries get accounts. IOU SC Officers open Awareness Month cycles and
              collect reports in one place.
            </p>
          </div>
          <div className="flex gap-3">
            <Link href="/contact">
              <Button size="lg">
                Contact us
                <ArrowUpRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
            <Link href="/demo">
              <Button size="lg" variant="outline">
                Watch the demo
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
