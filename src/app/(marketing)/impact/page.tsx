import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { COMMITTEE_SEEDS } from "@/content/committees-seed";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Impact | SCOS",
  description:
    "Public totals across IOU Student Committees: committees, countries, verified service hours and events.",
};

/**
 * PLACEHOLDER numbers. Committees and countries are derived from the seed list;
 * hours, events and awareness reports are illustrative until the public totals
 * view (aggregated, no personal data) is wired to Supabase.
 */
const PLACEHOLDER = {
  verifiedHours: 12480,
  eventsHeld: 214,
  awarenessReportsAccepted: 31,
  peopleReached: 18900,
} as const;

function formatNumber(n: number) {
  return new Intl.NumberFormat("en-GB").format(n);
}

export default function ImpactPage() {
  const active = COMMITTEE_SEEDS.filter((c) => c.is_public && c.status === "active");
  const countries = new Set(active.map((c) => c.country_code));

  const totals = [
    { label: "Active committees", value: formatNumber(active.length), live: true },
    { label: "Countries", value: formatNumber(countries.size), live: true },
    { label: "Verified service hours", value: formatNumber(PLACEHOLDER.verifiedHours), live: false },
    { label: "Events held", value: formatNumber(PLACEHOLDER.eventsHeld), live: false },
    {
      label: "Awareness reports accepted",
      value: formatNumber(PLACEHOLDER.awarenessReportsAccepted),
      live: false,
    },
    { label: "People reached", value: formatNumber(PLACEHOLDER.peopleReached), live: false },
  ];

  return (
    <div className="bg-[color:var(--bg,var(--paper))]">
      <section className="border-b border-border">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <p className="mb-3 text-xs font-medium uppercase tracking-[0.14em] text-[color:var(--brand)]">
            Impact
          </p>
          <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-foreground md:text-5xl">
            Our impact, in one place
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
            Totals roll up from committee logbooks, events and Awareness Month reports. Only
            aggregates are public — never names, receipts or individual hours.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {totals.map((t) => (
            <div
              key={t.label}
              className="rounded-[16px] border border-border bg-card p-6 shadow-sm"
            >
              <dt className="text-sm text-muted-foreground">{t.label}</dt>
              <dd className="mt-2 font-mono text-4xl font-semibold tabular-nums tracking-tight text-foreground">
                {t.value}
              </dd>
              <p className="mt-3 text-xs text-muted-foreground">
                {t.live ? "From the public committee list" : "Placeholder — pending live totals"}
              </p>
            </div>
          ))}
        </dl>

        <p className="mt-6 max-w-2xl text-sm text-muted-foreground">
          Figures marked as placeholders are illustrative seed values for design review and are
          replaced once the aggregated totals view is connected to the database.
        </p>
      </section>

      <section className="border-t border-border bg-muted/40 py-16">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 sm:px-6 md:flex-row md:items-center lg:px-8">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">See where the work happens</h2>
            <p className="mt-2 max-w-xl text-muted-foreground">
              Every committee on the map — Palestine included — with its own page.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/committees" className={buttonVariants({ size: "lg" })}>
              Explore the map
              <ArrowUpRight className="ml-2 h-4 w-4" aria-hidden />
            </Link>
            <Link href="/demo" className={buttonVariants({ size: "lg", variant: "outline" })}>
              Watch the demo
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
