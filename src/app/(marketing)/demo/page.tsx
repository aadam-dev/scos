import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, BookOpen, Clapperboard, Play } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/status-chip";
import {
  ALL_FILMS,
  MANUAL_PAGES,
  PITCH_FILM,
  ROLE_LABEL,
  WALKTHROUGH_FILM,
  WORKFLOW_FILMS,
  formatDuration,
  type FilmEntry,
  type FilmRole,
} from "@/content/films";

export const metadata: Metadata = {
  title: "Demo & walkthroughs | SCOS",
  description:
    "Watch the SCOS pitch, take the product walkthrough, and see a short film for every role: member, chair, treasurer and IOU SC Officer.",
};

const CHAPTERS = [
  { id: "pitch", label: "Pitch" },
  { id: "walkthrough", label: "Walkthrough" },
  { id: "roles", label: "By role" },
  { id: "manual", label: "Manual" },
  { id: "try", label: "Try it" },
] as const;

/** Role groups in the order a new reader needs them. */
const ROLE_GROUPS: { role: FilmRole; heading: string; blurb: string }[] = [
  { role: "member", heading: "Members", blurb: "Log hours and get a PDF IOU will accept." },
  { role: "chair", heading: "Chairs & secretaries", blurb: "Meetings, events, Awareness reports and handover." },
  { role: "treasurer", heading: "Treasurers", blurb: "Keep the campaign ledger honest." },
  { role: "officer", heading: "IOU SC Officers", blurb: "Open cycles and review every committee." },
  { role: "public", heading: "Public", blurb: "What anyone can see, no sign-in." },
];

const manualBase = process.env.NEXT_PUBLIC_MANUAL_URL?.replace(/\/$/, "");

function FilmPlayer({ film, large = false }: { film: FilmEntry; large?: boolean }) {
  if (film.available) {
    return (
      <video
        className="aspect-video w-full rounded-[16px] border border-border bg-black"
        controls
        preload="metadata"
        aria-label={film.title}
      >
        <source src={`/films/${film.slug}.mp4`} type="video/mp4" />
        Your browser cannot play this video.
      </video>
    );
  }

  return (
    <div
      role="img"
      aria-label={`${film.title}: film not rendered yet`}
      className="relative grid aspect-video w-full place-items-center overflow-hidden rounded-[16px] border border-dashed border-border bg-[color:var(--brand-tint)]"
    >
      <div className="px-6 text-center">
        <span
          className={`mx-auto grid place-items-center rounded-full bg-[color:var(--brand)] text-primary-foreground ${
            large ? "size-16" : "size-11"
          }`}
        >
          <Play aria-hidden className={large ? "size-7" : "size-5"} />
        </span>
        <p className={`mt-3 font-medium text-foreground ${large ? "text-lg" : "text-sm"}`}>
          Film in production
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Script ready · render from <code className="font-mono">film/</code>
        </p>
      </div>
      <span className="absolute bottom-3 right-3 rounded-full bg-card px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
        {formatDuration(film.durationSec)}
      </span>
    </div>
  );
}

function ManualLink({ file, children }: { file: string; children: React.ReactNode }) {
  if (!manualBase) {
    return (
      <span className="text-sm text-muted-foreground">
        {children} <code className="font-mono text-xs">docs/manual/{file}</code>
      </span>
    );
  }
  return (
    <a
      href={`${manualBase}/${file}`}
      className="inline-flex items-center gap-1 text-sm font-medium text-[color:var(--brand)] hover:underline"
    >
      {children}
      <ArrowUpRight aria-hidden className="size-3.5" />
    </a>
  );
}

function WorkflowCard({ film }: { film: FilmEntry }) {
  return (
    <article
      id={film.id.toLowerCase()}
      className="scroll-mt-28 rounded-[22px] border border-border bg-card p-4 shadow-[var(--shadow-card)]"
    >
      <FilmPlayer film={film} />
      <div className="mt-4 flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-xs uppercase tracking-wide text-muted-foreground">
            {film.id} · {ROLE_LABEL[film.role]}
          </p>
          <h4 className="mt-1 text-lg font-semibold tracking-tight text-foreground">{film.title}</h4>
        </div>
        <StatusChip
          label={film.available ? "Available" : "In production"}
          tone={film.available ? "pos" : "warn"}
        />
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{film.summary}</p>
      {film.useCases.length ? (
        <p className="mt-3 flex flex-wrap gap-1.5">
          {film.useCases.map((uc) => (
            <span
              key={uc}
              className="rounded-full bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
            >
              {uc}
            </span>
          ))}
        </p>
      ) : null}
      <p className="mt-3">
        <ManualLink file={film.manual}>Read the manual page</ManualLink>
      </p>
    </article>
  );
}

export default function DemoPage() {
  const ready = ALL_FILMS.filter((f) => f.available).length;

  return (
    <div className="bg-[color:var(--bg,var(--paper))]">
      {/* Hero */}
      <section className="border-b border-border">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-[color:var(--brand)]">
            Demo
          </p>
          <h1 className="mt-3 max-w-3xl text-4xl font-semibold tracking-tight text-foreground md:text-5xl">
            See SCOS before you pitch it
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
            A pitch, a full walkthrough and a short film for every role. Each film mirrors a page of
            the manual and a set of tested use cases. Captions are on; narration is scratch voice
            until a human records it.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#pitch" className={buttonVariants({ size: "lg" })}>
              <Clapperboard aria-hidden className="mr-2 size-4" />
              Start with the pitch
            </a>
            <Link href="/committees" className={buttonVariants({ size: "lg", variant: "outline" })}>
              Open the live map
            </Link>
          </div>
          <p className="mt-4 text-xs text-muted-foreground tabular-nums">
            {ALL_FILMS.length} films scripted · {ready} rendered
          </p>
        </div>
      </section>

      {/* Chapter nav */}
      <nav
        aria-label="Demo chapters"
        className="sticky top-16 z-30 border-b border-border bg-background/90 backdrop-blur"
      >
        <ol className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 py-2 sm:px-6 lg:px-8">
          {CHAPTERS.map((c, i) => (
            <li key={c.id}>
              <a
                href={`#${c.id}`}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <span className="font-mono text-[11px] tabular-nums">{i + 1}</span>
                {c.label}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="mx-auto max-w-6xl space-y-20 px-4 py-14 sm:px-6 lg:px-8">
        {/* 1 Pitch */}
        <section id="pitch" aria-labelledby="pitch-h" className="scroll-mt-28">
          <p className="font-mono text-xs uppercase tracking-wide text-muted-foreground">
            Chapter 1 · {formatDuration(PITCH_FILM.durationSec)}
          </p>
          <h2 id="pitch-h" className="mt-1 text-3xl font-semibold tracking-tight">
            The pitch
          </h2>
          <p className="mt-2 max-w-2xl text-muted-foreground">{PITCH_FILM.summary}</p>
          <div className="mt-6">
            <FilmPlayer film={PITCH_FILM} large />
          </div>
          <ul className="mt-6 grid gap-3 text-sm sm:grid-cols-3">
            {[
              ["Problem", "Scattered sheets, late reports, lost hours."],
              ["Proof", "Accra already runs its semester on SCOS."],
              ["Ask", "Pilot the next Awareness Month; confirm coordinates; invite one officer."],
            ].map(([k, v]) => (
              <li key={k} className="rounded-[16px] border border-border bg-card p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-[color:var(--brand)]">{k}</p>
                <p className="mt-1 text-foreground">{v}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* 2 Walkthrough */}
        <section id="walkthrough" aria-labelledby="walk-h" className="scroll-mt-28">
          <p className="font-mono text-xs uppercase tracking-wide text-muted-foreground">
            Chapter 2 · {formatDuration(WALKTHROUGH_FILM.durationSec)}
          </p>
          <h2 id="walk-h" className="mt-1 text-3xl font-semibold tracking-tight">
            Product walkthrough
          </h2>
          <p className="mt-2 max-w-2xl text-muted-foreground">{WALKTHROUGH_FILM.summary}</p>
          <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <FilmPlayer film={WALKTHROUGH_FILM} large />
            <ol className="space-y-2 text-sm">
              {[
                ["Public map", "/committees"],
                ["Member dashboard and logbook", "/dashboard"],
                ["Events and RSVPs", "/events"],
                ["Meetings and minutes", "/admin/meetings"],
                ["Awareness Month report", "/admin/awareness"],
                ["Finance ledger", "/finance"],
                ["Officer console", "/officer"],
                ["Handover", "/admin/handover"],
              ].map(([label, route], i) => (
                <li
                  key={route}
                  className="flex items-baseline justify-between gap-3 rounded-[10px] border border-border bg-card px-3 py-2"
                >
                  <span>
                    <span className="mr-2 font-mono text-xs tabular-nums text-muted-foreground">
                      {i + 1}
                    </span>
                    {label}
                  </span>
                  <code className="font-mono text-xs text-muted-foreground">{route}</code>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* 3 By role */}
        <section id="roles" aria-labelledby="roles-h" className="scroll-mt-28">
          <p className="font-mono text-xs uppercase tracking-wide text-muted-foreground">
            Chapter 3 · {WORKFLOW_FILMS.length} films
          </p>
          <h2 id="roles-h" className="mt-1 text-3xl font-semibold tracking-tight">
            One film per role
          </h2>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Short, single-task films. Pick yours.
          </p>
          <div className="mt-8 space-y-12">
            {ROLE_GROUPS.map((group) => {
              const films = WORKFLOW_FILMS.filter((f) => f.role === group.role);
              if (!films.length) return null;
              return (
                <div key={group.role}>
                  <h3 className="text-xl font-semibold tracking-tight">{group.heading}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{group.blurb}</p>
                  <div className="mt-4 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                    {films.map((film) => (
                      <WorkflowCard key={film.id} film={film} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 4 Manual */}
        <section id="manual" aria-labelledby="manual-h" className="scroll-mt-28">
          <p className="font-mono text-xs uppercase tracking-wide text-muted-foreground">Chapter 4</p>
          <h2 id="manual-h" className="mt-1 flex items-center gap-2 text-3xl font-semibold tracking-tight">
            <BookOpen aria-hidden className="size-7 text-[color:var(--brand)]" />
            The manual
          </h2>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Short, practical pages. One question each: how do I do this today?
          </p>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {MANUAL_PAGES.map((page) => (
              <li key={page.file} className="rounded-[16px] border border-border bg-card p-4">
                <p className="font-medium text-foreground">{page.title}</p>
                <p className="mt-1 text-sm text-muted-foreground">{page.summary}</p>
                <p className="mt-3">
                  <ManualLink file={page.file}>Open</ManualLink>
                </p>
              </li>
            ))}
          </ul>
          {!manualBase ? (
            <p className="mt-4 text-xs text-muted-foreground">
              The manual lives in the repository under <code className="font-mono">docs/manual</code>.
              Set <code className="font-mono">NEXT_PUBLIC_MANUAL_URL</code> to link these pages.
            </p>
          ) : null}
        </section>

        {/* 5 Try it */}
        <section id="try" aria-labelledby="try-h" className="scroll-mt-28">
          <p className="font-mono text-xs uppercase tracking-wide text-muted-foreground">Chapter 5</p>
          <h2 id="try-h" className="mt-1 text-3xl font-semibold tracking-tight">
            Try it yourself
          </h2>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {[
              { href: "/committees", title: "The live map", body: "Every committee, Palestine included." },
              { href: "/events", title: "Public events", body: "What is on across the network." },
              { href: "/impact", title: "Impact totals", body: "Aggregates only; no personal data." },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group rounded-[16px] border border-border bg-card p-5 transition hover:border-[color:var(--brand)]"
              >
                <p className="flex items-center justify-between font-medium text-foreground group-hover:text-[color:var(--brand)]">
                  {item.title}
                  <ArrowUpRight aria-hidden className="size-4" />
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{item.body}</p>
              </Link>
            ))}
          </div>
        </section>
      </div>

      <section className="border-t border-border bg-muted/40 py-16">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:px-6 md:flex-row md:items-center lg:px-8">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Ready to pilot the next cycle?</h2>
            <p className="mt-2 max-w-xl text-muted-foreground">
              Tell us your committee and we will set up an account and a staging walkthrough.
            </p>
          </div>
          <Link href="/contact" className={buttonVariants({ size: "lg" })}>
            Contact us
            <ArrowUpRight aria-hidden className="ml-2 size-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
