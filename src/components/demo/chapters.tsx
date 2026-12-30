"use client";

import { useRef, useState } from "react";
import { clock, lengthText, type Film } from "@/content/films";
import { cn } from "@/lib/utils";

/** The main video, with its parts beside it. It plays only when somebody presses. */
export function ChapterFilm({ film }: { film: Film }) {
  const video = useRef<HTMLVideoElement>(null);
  const [now, setNow] = useState(-1);
  const chapters = film.chapters ?? [];
  const at = now < 0 ? -1 : chapters.findLastIndex((c) => c.at <= now + 0.05);
  const open = (t: number) => {
    const v = video.current;
    if (!v) return;
    const go = () => { v.currentTime = t; void v.play().catch(() => undefined); };
    if (v.readyState >= 1) go();
    else { v.addEventListener("loadedmetadata", go, { once: true }); v.load(); }
    setNow(t);
    // On a phone the video is above the buttons.
    if (v.getBoundingClientRect().top < 64) v.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  return (
    <figure id="film" className="scroll-mt-32">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_15.5rem] lg:gap-6">
        <video ref={video} data-visit="scos.film" data-visit-detail={film.slug} className="aspect-video w-full rounded-[18px] border border-line bg-[#0d1b3d] shadow-[0_24px_60px_-36px_oklch(0.2_0.04_265)]" controls playsInline preload="none" poster={`/films/${film.slug}.jpg`} aria-label={`${film.title}, a video with the words on screen`} onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}>
          <source src={`/films/${film.slug}.mp4`} type="video/mp4" />
          <track kind="captions" src={`/films/${film.slug}.vtt`} srcLang="en" label="English" />
        </video>
        <ol aria-label="Parts of the video" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:grid lg:content-between lg:gap-0">
          {chapters.map((c, i) => (
            <li key={c.at} className="shrink-0">
              <button type="button" aria-current={i === at ? "true" : undefined} onClick={() => open(c.at)} className={cn("press flex min-h-10 w-full items-center gap-3 rounded-full border px-3.5 text-left text-sm transition-colors duration-150 lg:rounded-[12px] lg:border-transparent", i === at ? "border-transparent bg-brand-soft font-medium text-brand-strong" : "border-line text-ink-2 hover:bg-surface hover:text-ink")}>
                <span className="num text-xs text-ink-3">{clock(c.at)}</span>{c.title}
              </button>
            </li>
          ))}
        </ol>
      </div>
      <figcaption className="mt-3 text-sm text-ink-3">
        {lengthText(film.seconds)}, with the words on screen, so it works without sound. The records and figures in it are examples.
        <details className="mt-1">
          <summary className="flex min-h-9 w-fit cursor-pointer items-center text-ink-2 underline underline-offset-2 hover:text-ink">Read it instead</summary>
          <div className="mt-2 grid max-w-[68ch] gap-4 text-[0.9375rem] text-ink-2">
            {chapters.map((c, i) => (
              <section key={c.at}>
                <h3 className="font-medium text-ink">{c.title}</h3>
                {film.cues.filter((q) => q.at >= c.at && q.at < (chapters[i + 1]?.at ?? Infinity)).map((q) => <p key={q.at} className="mt-1">{q.text}</p>)}
              </section>
            ))}
          </div>
        </details>
      </figcaption>
    </figure>
  );
}
