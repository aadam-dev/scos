import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin } from "lucide-react";
import { COMMITTEE_SEEDS } from "@/content/committees-seed";
import { Button } from "@/components/ui/button";

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  return COMMITTEE_SEEDS.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const c = COMMITTEE_SEEDS.find((x) => x.slug === slug);
  if (!c) return { title: "Committee | SCOS" };
  return {
    title: `${c.name} | SCOS`,
    description: `${c.name} in ${c.location} — Student Committee on SCOS.`,
  };
}

export default async function CommitteeDetailPage({ params }: Props) {
  const { slug } = await params;
  const c = COMMITTEE_SEEDS.find((x) => x.slug === slug);
  if (!c || !c.is_public) notFound();

  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
      <p className="text-xs font-medium uppercase tracking-[0.14em] text-[color:var(--brand)]">
        {c.country_code === "PS" ? "Palestine" : c.country_code}
      </p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight">{c.name}</h1>
      <p className="mt-4 flex items-center gap-2 text-muted-foreground">
        <MapPin className="h-4 w-4" />
        {c.location}
        {c.is_placeholder ? " · placeholder coordinates" : ""}
      </p>
      <div className="mt-8 space-y-3 rounded-[16px] border border-border bg-card p-6">
        <p>
          <span className="text-muted-foreground">Chair · </span>
          {c.chair_name}
        </p>
        <p>
          <span className="text-muted-foreground">Secretary · </span>
          {c.secretary_name}
        </p>
        <p>
          <span className="text-muted-foreground">Status · </span>
          {c.status}
        </p>
      </div>
      <div className="mt-8 flex gap-3">
        <Link href="/committees">
          <Button variant="outline">Back to map</Button>
        </Link>
        <Link href="/webinars">
          <Button>Upcoming events</Button>
        </Link>
      </div>
    </div>
  );
}
