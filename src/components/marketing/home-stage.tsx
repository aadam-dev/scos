"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { PageEnter } from "@/components/layout/page-enter";

const ease = [0.22, 1, 0.36, 1] as const;

const scenes = [
  {
    key: "Member",
    title: "12.5 h, ready to export",
    rows: [
      ["Jummah booth, Madina", "3.5 h", "Logged"],
      ["Campus call night", "2.0 h", "Logged"],
      ["Awareness stall", "4.0 h", "Pending"],
    ],
  },
  {
    key: "Chair",
    title: "Thursday meeting is open",
    rows: [
      ["Present", "18", "Marked"],
      ["Excused", "2", "Noted"],
      ["Minutes", "Draft", "Waiting"],
    ],
  },
  {
    key: "Officer",
    title: "14 of 25 reports in",
    rows: [
      ["Accra", "On time", "Accepted"],
      ["Ramallah", "Submitted", "In review"],
      ["Lagos", "Draft", "Still open"],
    ],
  },
] as const;

const ledger = [
  ["Accra SC", "Accra", "Live. Meetings, hours, and the ledger."],
  ["Ramallah SC", "Ramallah", "On the map. Palestine is labelled by us."],
  ["Kuala Lumpur SC", "Kuala Lumpur", "Ready for a roster."],
  ["London SC", "London", "Ready for a roster."],
];

export function HomeStage() {
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);
  const scene = scenes[index];

  useEffect(() => {
    if (reduce) return;
    const id = window.setInterval(() => setIndex((n) => (n + 1) % scenes.length), 4800);
    return () => window.clearInterval(id);
  }, [reduce]);

  return (
    <PageEnter>
      <section className="relative overflow-hidden bg-brand text-white">
        <div className="kente-divider absolute inset-x-0 top-0" />
        <div className="mx-auto grid max-w-6xl items-end gap-14 px-4 pb-16 pt-20 sm:px-6 lg:grid-cols-[1.2fr_0.8fr] lg:px-8 lg:pb-20 lg:pt-28">
          <div>
            <h1 className="heading-hero max-w-[11ch] text-white">The committee, kept.</h1>
            <p className="mt-6 max-w-[40ch] text-lg leading-relaxed text-white/90">
              Meetings, service hours, events, and Awareness Month for every IOU Student Committee. Accra runs on it. The rest of the map is ready.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/login"
                className="inline-flex h-12 items-center rounded-full bg-white px-6 text-sm font-medium text-ink transition duration-200 hover:bg-brand-tint"
              >
                Enter the workspace
              </Link>
              <Link
                href="/committees"
                className="inline-flex h-12 items-center gap-2 rounded-full border border-white/40 px-6 text-sm font-medium text-white transition duration-200 hover:border-white hover:bg-white/10"
              >
                See the map
                <ArrowUpRight className="size-4" />
              </Link>
            </div>
          </div>
          <p className="max-w-xs text-sm leading-relaxed text-white/85 lg:justify-self-end lg:pb-2">
            One record for the member who logs the hour, the chair who approves it, and the officer who reads across committees.
          </p>
        </div>
      </section>

      <section className="relative z-10 px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-6xl rounded-[28px] border border-line bg-surface shadow-[0_24px_60px_-36px_oklch(0.2_0.04_265)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
            <div className="flex gap-1" role="tablist" aria-label="Workspace views">
              {scenes.map((item, i) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={i === index}
                  onClick={() => setIndex(i)}
                  className="relative rounded-full px-3 py-1.5 text-sm text-ink-2"
                >
                  {i === index ? (
                    <motion.span
                      layoutId="scene-pill"
                      className="absolute inset-0 rounded-full bg-ink"
                      transition={{ duration: reduce ? 0 : 0.28, ease }}
                    />
                  ) : null}
                  <span className={`relative ${i === index ? "text-white" : ""}`}>{item.key}</span>
                </button>
              ))}
            </div>
            <p className="tabular text-xs text-ink-3">Accra SC · semester live</p>
          </div>
          <div className="relative px-5 py-6 md:px-8 md:py-8">
            <AnimatePresence mode="wait">
              <motion.div
                key={scene.key}
                initial={reduce ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease }}
                className="grid gap-6 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]"
              >
                <h2 className="font-display text-4xl leading-[1.05] text-ink md:text-5xl">{scene.title}</h2>
                <ul className="divide-y divide-line">
                  {scene.rows.map((row) => (
                    <li key={row[0]} className="grid grid-cols-[1fr_auto_auto] items-baseline gap-4 py-3 text-sm">
                      <span className="text-ink">{row[0]}</span>
                      <span className="tabular text-ink">{row[1]}</span>
                      <span className="text-ink-2">{row[2]}</span>
                    </li>
                  ))}
                </ul>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
        <div className="grid gap-10 lg:grid-cols-[0.7fr_1.3fr] lg:gap-16">
          <h2 className="font-display text-4xl leading-tight text-ink md:text-5xl">
            Twenty-five committees. Palestine included.
          </h2>
          <div>
            <p className="max-w-prose text-ink-2">
              The public map is self-hosted. Country names come from our list, and the Palestine overlay is drawn and labelled on purpose.
            </p>
            <ul className="mt-8 border-t border-line">
              {ledger.map(([name, city, note]) => (
                <li key={name} className="grid gap-1 border-b border-line py-4 sm:grid-cols-[10rem_8rem_1fr] sm:items-baseline sm:gap-6">
                  <span className="font-medium text-ink">{name}</span>
                  <span className="text-sm text-ink-2">{city}</span>
                  <span className="text-sm text-ink-2">{note}</span>
                </li>
              ))}
            </ul>
            <Link href="/committees/ramallah-sc" className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-brand">
              Open Ramallah
              <ArrowUpRight className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      <section className="bg-ink text-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 px-4 py-16 sm:px-6 md:flex-row md:items-end lg:px-8 lg:py-20">
          <h2 className="max-w-[16ch] font-display text-4xl leading-tight md:text-5xl">
            Open a role and walk the workspace.
          </h2>
          <Link
            href="/login"
            className="inline-flex h-12 items-center rounded-full bg-white px-6 text-sm font-medium text-ink transition duration-200 hover:bg-brand-tint"
          >
            Review the interface
          </Link>
        </div>
      </section>
    </PageEnter>
  );
}
