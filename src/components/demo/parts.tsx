"use client";

import type { ReactNode } from "react";
import { Check, FileText, ImageIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** A text box that counts as filled once the visitor has finished with it, not on the first letter. */
export function DemoText({ id, value, onChange, onDone, ...rest }: Omit<React.ComponentProps<typeof Input>, "onChange" | "value"> & { id: string; value: string; onChange: (v: string) => void; onDone: () => void }) {
  return (
    <Input
      id={id}
      value={value}
      autoComplete="off"
      onChange={(e) => onChange(e.target.value)}
      onBlur={onDone}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onDone();
        }
      }}
      {...rest}
    />
  );
}

/** Ready-made answers, for anyone who would rather tap than type. */
export function Suggest({ items, onPick, label }: { items: string[]; onPick: (v: string) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5 pt-0.5">
      {items.map((t) => (
        <button key={t} type="button" onClick={() => onPick(t)} className="press min-h-9 rounded-full border border-line bg-surface px-3 py-1.5 text-left text-[0.8125rem] leading-snug text-ink-2 hover:border-line-strong hover:text-ink">
          {t}
        </button>
      ))}
    </div>
  );
}

/** One choice out of a few, as in the log form. */
export function Choices<T extends string>({ name, legend, value, options, onPick, columns = 2 }: { name: string; legend: string; value: T | null; options: { value: T; label: ReactNode }[]; onPick: (v: T) => void; columns?: 1 | 2 | 3 }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1.5 text-[0.8125rem] font-medium text-ink-2">{legend}</legend>
      <div className={cn("grid gap-2", columns === 2 && "grid-cols-2", columns === 3 && "sm:grid-cols-3")}>
        {options.map((o) => (
          <label key={o.value} className="press flex min-h-11 cursor-pointer items-center gap-2.5 rounded-control border border-line-strong px-3 py-1.5 text-sm has-checked:border-brand has-checked:bg-brand-tint">
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onPick(o.value)} className="accent-[var(--brand)]" /> {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Tick({ checked, onChange, children, disabled }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean }) {
  return (
    <label className="flex min-h-9 cursor-pointer items-start gap-2.5 py-1.5 text-sm">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 accent-[var(--brand)]" />
      <span>{children}</span>
    </label>
  );
}

/** Stands in for a photo or a file. Drawn, so no real person is ever shown. */
export function SampleFile({ name, kind = "photo" }: { name: string; kind?: "photo" | "paper" }) {
  const Icon = kind === "photo" ? ImageIcon : FileText;
  return (
    <div className="step-in flex items-center gap-3 rounded-[14px] bg-surface-2 p-2.5">
      <span aria-hidden className={cn("grid size-12 shrink-0 place-items-center rounded-[10px]", kind === "photo" ? "bg-brand-soft text-brand-strong" : "bg-surface text-ink-3")}>
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm">{name}</span>
      <Check className="size-4 text-pos" aria-label="Added" />
    </div>
  );
}

export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2 text-sm">
      {items.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-ink-3">{k}</dt>
          <dd className="text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Sheet({ title, children, actions, className }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-panel bg-panel p-1.5", className)}>
      {title ? (
        <header className="flex flex-wrap items-center justify-between gap-2 px-3.5 pt-2 pb-2.5">
          <h3 className="text-[0.9375rem] font-medium tracking-[-0.01em] text-ink">{title}</h3>
          {actions}
        </header>
      ) : null}
      <div className="grid gap-4 rounded-card bg-surface p-4 shadow-card sm:p-5">{children}</div>
    </section>
  );
}
