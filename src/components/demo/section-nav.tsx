"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Follows you down a long page and shows which part you are in. */
export function SectionNav({ items }: { items: readonly { id: string; label: string }[] }) {
  const [at, setAt] = useState<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const parts = items.map((i) => document.getElementById(i.id)).filter((e): e is HTMLElement => Boolean(e));
    let frame = 0;
    const look = () => {
      frame = 0;
      // The last part whose top has passed under the bars.
      const passed = parts.filter((p) => p.getBoundingClientRect().top <= 160);
      setAt(passed.at(-1)?.id ?? null);
    };
    const onScroll = () => { frame ||= requestAnimationFrame(look); };
    look();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [items]);

  // Keep the current name in sight on a phone, without moving the page itself.
  useEffect(() => {
    const el = bar.current?.querySelector<HTMLElement>("[aria-current]");
    bar.current?.scrollTo({ left: el ? el.offsetLeft - (bar.current.clientWidth - el.offsetWidth) / 2 : 0 });
  }, [at]);

  return (
    <nav aria-label="On this page" className="sticky top-16 z-30 border-y border-line bg-bg/90 backdrop-blur-xl">
      <div ref={bar} className="relative mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 py-1.5 [scrollbar-width:none] sm:px-5 lg:px-7">
        {items.map((i) => (
          <a
            key={i.id}
            href={`#${i.id}`}
            aria-current={at === i.id ? "location" : undefined}
            className={cn("press inline-flex min-h-10 shrink-0 items-center rounded-full px-3.5 text-sm transition-colors duration-150", at === i.id ? "bg-brand-soft font-medium text-brand-strong" : "text-ink-2 hover:text-ink")}
          >
            {i.label}
          </a>
        ))}
      </div>
    </nav>
  );
}
