"use client";

import { createContext, useContext, type ReactNode } from "react";
import { usePresence, type PresentPerson } from "./use-presence";

type Ctx = { others: PresentPerson[]; setEditing: (section: string | null) => void };
const PresenceContext = createContext<Ctx | null>(null);

export function PresenceProvider({ reportId, me, children }: { reportId: string; me: { id: string; name: string }; children: ReactNode }) {
  const { others, setEditing } = usePresence(reportId, me);
  return <PresenceContext.Provider value={{ others, setEditing }}>{children}</PresenceContext.Provider>;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

/** "Who's here": avatars of everyone else with the report open. */
export function PresenceBar() {
  const ctx = useContext(PresenceContext);
  if (!ctx?.others.length) return null;
  return (
    <div className="flex items-center gap-2" aria-live="polite">
      <div className="flex -space-x-1.5">
        {ctx.others.slice(0, 5).map((p) => (
          <span key={p.id} title={p.editing ? `${p.name} is editing` : `${p.name} is viewing`} className="grid size-7 place-items-center rounded-full border-2 border-surface bg-brand-soft text-[0.6875rem] font-medium text-ink">
            {initials(p.name)}
          </span>
        ))}
      </div>
      <span className="text-[0.8125rem] text-ink-3">
        {ctx.others.length === 1 ? `${ctx.others[0].name} is here` : `${ctx.others.length} others here`}
      </span>
    </div>
  );
}

/** For one section: report that I'm editing it, and see who else is, live. */
export function useSectionPresence(sectionKey: string) {
  const ctx = useContext(PresenceContext);
  return {
    liveEditor: ctx?.others.find((p) => p.editing === sectionKey)?.name ?? null,
    setEditing: (on: boolean) => ctx?.setEditing(on ? sectionKey : null),
  };
}
