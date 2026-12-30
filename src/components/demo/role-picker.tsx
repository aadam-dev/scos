"use client";

import Link from "next/link";
import { useRef, type KeyboardEvent } from "react";
import { ArrowRight, Check } from "lucide-react";
import { DEMO_ROLES, USE_CASES, casesFor, type DemoRole } from "@/content/demo/use-cases";
import { cn } from "@/lib/utils";
import { forgetAll, lookAt, useKept } from "./engine";

/** Where each role's full list of duties is. A judge and a visitor have none. */
const ROLE_LISTS: Partial<Record<DemoRole, string>> = { member: "/roles#member", chair: "/roles#chair", treasurer: "/roles#treasurer", officer: "/roles#officer" };

/** Choose a role, see what it does, and what you have already tried. */
export function RolePicker() {
  const { done, role: last } = useKept();
  const role: DemoRole = DEMO_ROLES.find((r) => r.key === last)?.key ?? DEMO_ROLES[0]!.key;
  const tabs = useRef<HTMLDivElement>(null);

  const move = (e: KeyboardEvent) => {
    const at = DEMO_ROLES.findIndex((r) => r.key === role);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: DEMO_ROLES.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = DEMO_ROLES[(to + DEMO_ROLES.length) % DEMO_ROLES.length]!;
    lookAt(next.key);
    tabs.current?.querySelector<HTMLElement>(`#tab-${next.key}`)?.focus();
  };

  return (
    <div>
      <div ref={tabs} role="tablist" aria-label="Choose a role" onKeyDown={move} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {DEMO_ROLES.map((r) => (
          <button
            key={r.key}
            id={`tab-${r.key}`}
            type="button"
            role="tab"
            aria-selected={role === r.key}
            aria-controls={`panel-${r.key}`}
            tabIndex={role === r.key ? 0 : -1}
            data-visit="scos.role"
            data-visit-detail={r.label}
            onClick={() => lookAt(r.key)}
            className={cn("press h-11 shrink-0 rounded-full border px-5 text-[0.9375rem] transition-colors duration-150", role === r.key ? "border-[var(--iou-deep)] bg-[var(--iou-deep)] font-medium text-white" : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink")}
          >
            {r.label}
          </button>
        ))}
      </div>
      {/* Every role stays in the page, so it can be found and read without a script. */}
      {DEMO_ROLES.map((r) => {
        const cases = casesFor(r.key);
        const start = cases.find((u) => !done.includes(u.slug))?.slug;
        const tried = cases.filter((u) => done.includes(u.slug)).length;
        return (
        <div key={r.key} id={`panel-${r.key}`} role="tabpanel" aria-labelledby={`tab-${r.key}`} hidden={role !== r.key} className="mt-8">
          <p className="max-w-[60ch] text-lg text-ink-2">{r.blurb}</p>
          {ROLE_LISTS[r.key] ? (
            <p className="mt-2 text-[0.9375rem]">
              <Link href={ROLE_LISTS[r.key]!} className="font-medium text-brand-strong underline underline-offset-4">Everything this role is responsible for</Link>
            </p>
          ) : null}
          {tried ? (
            <div className="mt-5 flex items-center gap-3 text-sm text-ink-2">
              <span aria-hidden className="h-1.5 w-40 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-pos" style={{ width: `${(tried / cases.length) * 100}%` }} /></span>
              {tried === cases.length ? "You've tried them all" : `${tried} of ${cases.length} tried`}
            </div>
          ) : null}
          <ul className="mt-5 border-t border-line">
            {cases.map((u) => {
              const tried = done.includes(u.slug);
              return (
                <li key={u.slug} className="border-b border-line">
                  <Link href={`/demo/${u.slug}`} className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 py-5 outline-offset-4 sm:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_auto]">
                    <span className="text-[1.0625rem] font-medium text-ink group-hover:text-brand-strong">{u.title}</span>
                    <span className="row-start-2 max-w-[60ch] text-[0.9375rem] text-ink-2 max-sm:col-span-2 sm:row-start-auto">{u.why}</span>
                    <span className={cn("inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium", tried ? "bg-pos-soft text-ink" : u.slug === start ? "bg-[var(--iou-deep)] text-white" : "bg-brand-soft text-brand-strong")}>
                      {tried ? <><Check className="size-3.5" aria-hidden /> Tried</> : <>{u.slug !== start ? "Try it" : done.length ? "Next" : "Start here"} <ArrowRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden /></>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
        );
      })}
      {done.length ? (
        <p className="mt-5 text-sm text-ink-3">
          You have tried {done.length} of {USE_CASES.length}.{" "}
          <button type="button" onClick={forgetAll} className="cursor-pointer underline underline-offset-2 hover:text-ink">Start over</button>
        </p>
      ) : null}
    </div>
  );
}
