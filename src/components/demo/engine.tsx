"use client";

import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * How an exercise works. Its steps are plain functions of its state: `done` says
 * whether a step is finished, `auto` does it for the visitor. The step shown is the
 * first one not done, so visitors can work in their own way and never get stuck.
 */
export interface Step<S> {
  /** Also the name of the `Spot` to point at. */
  key: string;
  say: string;
  done: (s: S) => boolean;
  auto: (s: S) => S;
}

/** What one exercise leaves behind for the next: the log Amina writes is the one Kwame checks. */
export interface Story {
  log?: { title: string; kind: string; hours: number };
  returned?: string;
}

export interface ScreenProps<S> {
  s: S;
  set: (patch: Partial<S>) => void;
}

export interface Exercise<S> {
  /** The page title inside the window. */
  screen: string;
  initial: (story: Story) => S;
  steps: Step<S>[];
  Screen: (props: ScreenProps<S>) => ReactNode;
  remember?: (s: S) => Partial<Story>;
  /** When the ending depends on what the visitor chose. Replaces the parts of the usual ending it names. */
  ending?: (s: S) => { title?: string; text?: string; told?: string };
}

/** Lets exercises with different state sit in one list. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyExercise = Exercise<any>;
export const exercise = <S,>(e: Exercise<S>): AnyExercise => e;

export function currentStep<S>(e: Exercise<S>, s: S) {
  const at = e.steps.findIndex((x) => !x.done(s));
  return at === -1 ? e.steps.length : at;
}

const StepContext = createContext<string | null>(null);
export const StepProvider = StepContext.Provider;

/** Wraps the thing a step is about. A ring shows when it is that thing's turn. */
export function Spot({ name, children, className }: { name: string; children: ReactNode; className?: string }) {
  const on = useContext(StepContext) === name;
  return (
    <div data-spot={name} data-on={on || undefined} className={cn("demo-spot rounded-[14px]", className)}>
      {children}
    </div>
  );
}

/** Brings the current step's target between the page header and the coach, if it isn't there already. */
export function showSpot(root: HTMLElement) {
  const el = root.querySelector<HTMLElement>(".demo-spot[data-on]");
  const coach = root.querySelector<HTMLElement>("[data-coach]");
  if (!el || !coach) return;
  const r = el.getBoundingClientRect();
  const top = 88;
  const bottom = window.innerHeight - coach.offsetHeight - 28;
  if (r.top >= top && r.bottom <= bottom) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Centred when it fits, from its top when it doesn't.
  window.scrollBy({ top: r.top - Math.max(top, top + (bottom - top - r.height) / 2), behavior: calm ? "auto" : "smooth" });
}

// ── What is kept in this tab: the story, and which exercises are finished ──────

const KEY = "scos-demo";
interface Kept {
  story: Story;
  done: string[];
  /** The role last looked at, so "All exercises" goes back to the same list. */
  role?: string;
}
const NOTHING: Kept = { story: {}, done: [] };
let cache: Kept | null = null;
const listeners = new Set<() => void>();

function read(): Kept {
  if (cache) return cache;
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Partial<Kept> | null;
    cache = { story: raw?.story ?? {}, done: Array.isArray(raw?.done) ? raw.done : [], role: raw?.role };
  } catch {
    cache = NOTHING;
  }
  return cache;
}

function write(next: Kept) {
  cache = next;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // A private window may refuse; the page still works until it is closed.
  }
  listeners.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

export const useKept = () => useSyncExternalStore(subscribe, read, () => NOTHING);
export const readStory = () => read().story;
export function finishExercise(slug: string, story: Partial<Story>) {
  const now = read();
  write({ ...now, story: { ...now.story, ...story }, done: now.done.includes(slug) ? now.done : [...now.done, slug] });
}
export const lookAt = (role: string) => { if (read().role !== role) write({ ...read(), role }); };
export const forgetAll = () => write({ story: {}, done: [], role: read().role });
