"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, MapPin } from "lucide-react";

const ease = [0.22, 1, 0.36, 1] as const;

const frames = [
  {
    kicker: "Member",
    title: "12.5 hours, ready to export",
    lines: ["Jummah booth · Madina · 3.5 h", "Campus call night · 2.0 h", "Awareness stall · 4.0 h"],
  },
  {
    kicker: "Chair",
    title: "Thursday meeting is open",
    lines: ["18 present · 2 excused", "Minutes waiting on you", "Next: Awareness report"],
  },
  {
    kicker: "Officer",
    title: "14 of 25 reports in",
    lines: ["Accra · on time", "Ramallah · submitted", "Lagos · still draft"],
  },
];

const chapters = [
  {
    n: "01",
    title: "One map of every committee",
    body: "Pins for each Student Committee, with Palestine labelled by us, not by a tile vendor.",
  },
  {
    n: "02",
    title: "Hours that survive a handover",
    body: "Members log service. Chairs approve. The next team inherits the record, not a folder of screenshots.",
  },
  {
    n: "03",
    title: "Awareness Month in one place",
    body: "An officer opens the cycle. Each committee submits. Late, returned, and accepted stay visible.",
  },
];

export function HomeStage() {
  const reduce = useReducedMotion();
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    if (reduce) return;
    const id = window.setInterval(() => setFrame((n) => (n + 1) % frames.length), 4200);
    return () => window.clearInterval(id);
  }, [reduce]);

  const rise = (delay: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 18 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.7, delay, ease },
        };

  const scene = frames[frame];

  return (
    <div>
      <section className="relative overflow-hidden">
        <div className="kente-divider absolute inset-x-0 top-0" />
        <div className="mx-auto grid max-w-6xl items-end gap-16 px-4 pb-20 pt-24 sm:px-6 lg:grid-cols-[1.15fr_0.85fr] lg:px-8 lg:pb-28 lg:pt-32">
          <div>
            <motion.p {...rise(0.05)} className="text-xs font-medium uppercase tracking-[0.22em] text-brand">
              Islamic University · Student Committees
            </motion.p>
            <motion.h1
              {...rise(0.12)}
              className="mt-5 max-w-[12ch] font-display text-[clamp(3.2rem,7vw,5.6rem)] font-medium leading-[0.92] tracking-[-0.03em] text-ink"
            >
              The committee, kept.
            </motion.h1>
            <motion.p {...rise(0.22)} className="mt-6 max-w-md text-lg leading-relaxed text-ink-2">
              Meetings, service hours, events, and Awareness Month for every IOU Student Committee. Accra runs on it now. The rest of the map is ready.
            </motion.p>
            <motion.div {...rise(0.32)} className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/login"
                className="inline-flex h-12 items-center rounded-full bg-ink px-6 text-sm font-medium text-white transition duration-200 hover:bg-brand"
              >
                Enter the workspace
              </Link>
              <Link
                href="/committees"
                className="inline-flex h-12 items-center gap-2 rounded-full border border-line px-6 text-sm font-medium text-ink transition duration-200 hover:border-ink"
              >
                See the map
                <ArrowUpRight className="size-4" />
              </Link>
            </motion.div>
          </div>

          <motion.div {...rise(0.2)} className="relative">
            <div className="absolute -left-8 top-10 hidden h-40 w-40 rounded-full bg-brand/10 blur-3xl lg:block" />
            <div className="relative overflow-hidden rounded-[28px] border border-line bg-surface shadow-[0_30px_80px_-40px_rgba(12,36,71,0.45)]">
              <div className="flex items-center justify-between border-b border-line px-5 py-3">
                <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-ink-3">{scene.kicker}</span>
                <span className="flex gap-1">
                  {frames.map((item, i) => (
                    <button
                      key={item.kicker}
                      type="button"
                      aria-label={item.kicker}
                      onClick={() => setFrame(i)}
                      className={`h-1.5 rounded-full transition-all duration-300 ${i === frame ? "w-6 bg-ink" : "w-1.5 bg-line"}`}
                    />
                  ))}
                </span>
              </div>
              <div className="px-5 py-6">
                <motion.p
                  key={scene.title}
                  initial={reduce ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease }}
                  className="font-display text-3xl leading-tight text-ink"
                >
                  {scene.title}
                </motion.p>
                <ul className="mt-6 divide-y divide-line">
                  {scene.lines.map((line, i) => (
                    <motion.li
                      key={line}
                      initial={reduce ? false : { opacity: 0, x: 8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.4, delay: 0.05 * i, ease }}
                      className="flex items-center justify-between py-3 text-sm text-ink-2"
                    >
                      <span>{line.split(" · ")[0]}</span>
                      <span className="tabular-nums text-ink">{line.split(" · ").slice(1).join(" · ")}</span>
                    </motion.li>
                  ))}
                </ul>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      <section className="border-y border-line bg-surface">
        <div className="mx-auto grid max-w-6xl md:grid-cols-3">
          {chapters.map((chapter, i) => (
            <motion.article
              key={chapter.n}
              initial={reduce ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-10%" }}
              transition={{ duration: 0.55, delay: reduce ? 0 : i * 0.08, ease }}
              className="border-line px-6 py-12 md:px-8 md:[&:not(:last-child)]:border-r"
            >
              <p className="font-display text-sm text-brand">{chapter.n}</p>
              <h2 className="mt-4 font-display text-3xl leading-tight text-ink">{chapter.title}</h2>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-ink-2">{chapter.body}</p>
            </motion.article>
          ))}
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:px-8 lg:py-28">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-ink-3">The network</p>
          <h2 className="mt-3 max-w-[14ch] font-display text-4xl leading-tight text-ink md:text-5xl">
            Twenty-five committees. Palestine included.
          </h2>
          <p className="mt-4 max-w-md text-ink-2">
            The public map is self-hosted. Country names come from our list, and the Palestine overlay is drawn and labelled on purpose.
          </p>
          <Link href="/committees/ramallah-sc" className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-brand">
            <MapPin className="size-4" />
            Open Ramallah
          </Link>
        </div>
        <motion.div
          initial={reduce ? false : { opacity: 0, scale: 0.98 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.7, ease }}
          className="relative h-72 overflow-hidden rounded-[28px] border border-line bg-[radial-gradient(circle_at_30%_40%,oklch(0.93_0.04_250),transparent_42%),radial-gradient(circle_at_68%_58%,oklch(0.9_0.06_82),transparent_28%),oklch(0.97_0.01_90)]"
        >
          {[
            ["Accra", "22%", "58%"],
            ["Ramallah", "58%", "42%"],
            ["Kuala Lumpur", "74%", "62%"],
            ["London", "46%", "34%"],
          ].map(([city, left, top]) => (
            <motion.span
              key={city}
              className="absolute rounded-full border border-white/80 bg-ink px-2.5 py-1 text-[11px] text-white shadow-sm"
              style={{ left, top }}
              animate={reduce ? undefined : { y: [0, -6, 0] }}
              transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut" }}
            >
              {city}
            </motion.span>
          ))}
        </motion.div>
      </section>
    </div>
  );
}
