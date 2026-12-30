"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, RotateCcw, Sparkles } from "lucide-react";
import { ButtonLink, WButton } from "@/components/workspace/button";
import { DEMO_ROLES, USE_CASES, type DemoRole, type UseCase } from "@/content/demo/use-cases";
import { cn } from "@/lib/utils";
import { track } from "@/lib/visit";
import { currentStep, finishExercise, lookAt, readStory, showSpot, StepProvider, type AnyExercise } from "./engine";

/** Each role's exercises load only when one is opened. */
const LOAD: Record<DemoRole, () => Promise<{ EXERCISES: Record<string, AnyExercise> }>> = {
  member: () => import("./member"),
  chair: () => import("./chair"),
  treasurer: () => import("./treasurer"),
  officer: () => import("./officer"),
  judge: () => import("./judge"),
  anyone: () => import("./anyone"),
};

export function DemoPlayer({ useCase }: { useCase: UseCase }) {
  const [exercise, setExercise] = useState<AnyExercise | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    LOAD[useCase.role]().then(
      (m) => setExercise(m.EXERCISES[useCase.slug] ?? null),
      () => setFailed(true),
    );
  }, [useCase]);
  useEffect(load, [load]);
  useEffect(() => lookAt(useCase.role), [useCase.role]);

  if (failed)
    return (
      <div role="alert" className="grid justify-items-start gap-3 rounded-panel bg-neg-soft p-5 text-sm">
        The exercise didn&apos;t load. Check your connection.
        <WButton type="button" onClick={() => { setFailed(false); load(); }}>Try again</WButton>
      </div>
    );
  if (!exercise) return <div role="status" aria-label="Loading the exercise" className="skeleton h-[30rem] rounded-window" />;
  return <Run key={useCase.slug} useCase={useCase} exercise={exercise} />;
}

function Run({ useCase, exercise }: { useCase: UseCase; exercise: AnyExercise }) {
  // One entry per step reached, so going back returns to exactly how it was.
  const [trail, setTrail] = useState<unknown[]>(() => [exercise.initial(readStory())]);
  const [finished, setFinished] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLHeadingElement>(null);
  const s = trail[trail.length - 1];
  const at = currentStep(exercise, s);
  const total = exercise.steps.length;
  const step = exercise.steps[at];
  const role = DEMO_ROLES.find((r) => r.key === useCase.role)!;

  const change = (next: (now: unknown) => unknown) =>
    setTrail((list) => {
      const now = list[list.length - 1];
      const to = next(now);
      return currentStep(exercise, to) > currentStep(exercise, now) ? [...list, to] : [...list.slice(0, -1), to];
    });
  const set = (patch: object) => change((now) => ({ ...(now as object), ...patch }));

  // Opening an exercise leaves the page at its title; only a new step moves it.
  const was = useRef(at);
  useEffect(() => {
    if (was.current === at) return;
    if (was.current === 0) track("scos.exercise.started", useCase.slug);
    was.current = at;
    if (top.current) showSpot(top.current);
  }, [at, useCase.slug]);
  useEffect(() => {
    if (at < total || finished) return;
    track("scos.exercise.finished", useCase.slug);
    finishExercise(useCase.slug, exercise.remember?.(s) ?? {});
    // A moment to see the result on the screen before the summary arrives.
    const t = window.setTimeout(() => setFinished(true), 700);
    return () => window.clearTimeout(t);
  }, [at, total, finished, useCase.slug, exercise, s]);
  useEffect(() => {
    if (finished) end.current?.focus({ preventScroll: true });
  }, [finished]);

  const restart = () => {
    setFinished(false);
    setTrail([exercise.initial(readStory())]);
    top.current?.scrollIntoView({ block: "start", behavior: "auto" });
  };

  const { Screen } = exercise;
  const finish = { ...useCase.finish, ...(finished ? exercise.ending?.(s) : undefined) };
  const next = USE_CASES[(USE_CASES.findIndex((u) => u.slug === useCase.slug) + 1) % USE_CASES.length]!;

  return (
    <div ref={top} className="workspace-canvas in-page scroll-mt-20 rounded-window p-2 sm:p-3">
      <div className="workspace-window rounded-[22px]!">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5 text-xs text-ink-3 sm:px-6">
          <span>You are <span className="font-medium text-ink">{role.who}</span></span>
          <span>Practice, nothing is saved</span>
        </div>
        <div className="px-3 pt-5 pb-6 sm:px-6">
          <h2 className="mb-4 px-1 text-[1.5rem] leading-tight font-normal tracking-[-0.025em] text-ink sm:text-[1.875rem]">{exercise.screen}</h2>
          <StepProvider value={step?.key ?? null}>
            <Screen s={s} set={set} />
          </StepProvider>
        </div>
      </div>

      <div data-coach className="sticky bottom-2 z-20 mt-2 rounded-panel bg-surface p-4 shadow-pop sm:p-5">
        {finished ? (
          <div className="step-in grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <div className="grid gap-1.5">
              <h3 ref={end} tabIndex={-1} className="flex items-center gap-2 text-[1.0625rem] font-medium text-ink outline-none">
                <span aria-hidden className="grid size-6 place-items-center rounded-full bg-pos-soft text-pos"><Check className="size-3.5" strokeWidth={3} /></span>
                {finish.title}
              </h3>
              <p className="max-w-[68ch] text-sm text-ink-2">{finish.text}</p>
              {finish.told ? <p className="max-w-[68ch] text-sm text-ink-2">{finish.told}</p> : null}
              <p className="text-xs text-ink-3">In SCOS: {useCase.where}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <WButton type="button" variant="quiet" size="lg" onClick={restart}><RotateCcw aria-hidden /> Again</WButton>
              <ButtonLink href={`/demo/${next.slug}`} size="lg" className="max-w-full whitespace-normal">{next.title} <ArrowRight aria-hidden /></ButtonLink>
            </div>
          </div>
        ) : (
          <div className="grid gap-3">
            <div className="flex items-center justify-between gap-3">
              <p className="num text-xs text-ink-3">Step {Math.min(at + 1, total)} of {total}</p>
              <div aria-hidden className="flex gap-1">
                {exercise.steps.map((x, i) => <span key={x.key} className={cn("h-1.5 w-5 rounded-full transition-colors duration-200", i < at ? "bg-pos" : i === at ? "bg-brand" : "bg-line")} />)}
              </div>
            </div>
            <p aria-live="polite" className="min-h-[1.5em] text-[0.9375rem] leading-snug text-ink">{step?.say ?? "Done."}</p>
            <div className="flex flex-wrap items-center gap-1.5">
              <WButton type="button" variant="secondary" disabled={!step} onClick={() => step && change(step.auto)}><Sparkles aria-hidden /> Do it for me</WButton>
              <WButton type="button" variant="quiet" disabled={trail.length < 2 || !step} onClick={() => setTrail((l) => l.slice(0, -1))}><ArrowLeft aria-hidden /> Back a step</WButton>
              <Link href={`/demo/${next.slug}`} className="ml-auto text-[0.8125rem] text-ink-3 hover:text-ink">Skip</Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
