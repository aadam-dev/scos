"use client";

import { Plus, X } from "lucide-react";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { addPeople } from "@/actions/outreach";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { WButton } from "@/components/workspace/button";
import { EMPTY_ROW, isBlank, pasteInto, PERSON_KINDS, SHEET_COLUMNS, type SheetRow } from "@/lib/outreach";
import type { ActionResult } from "@/lib/types";
import { cn } from "@/lib/utils";

const COLUMN: Record<keyof SheetRow, { label: string; type: string; inputMode?: "tel" | "email"; max: number }> = {
  name: { label: "Name", type: "text", max: 120 },
  phone: { label: "Phone", type: "tel", inputMode: "tel", max: 40 },
  email: { label: "Email", type: "email", inputMode: "email", max: 200 },
  interest: { label: "Interested in", type: "text", max: 300 },
};
const MAX = 50;
const fresh = () => Array.from({ length: 3 }, () => ({ ...EMPTY_ROW }));
const box = "mt-0.5 size-4 shrink-0 accent-[var(--brand)]";

/**
 * Type the people you met like a spreadsheet, or paste them in from one. A new
 * row appears as the last is used. Nothing is kept on the device: these are other
 * people's details, and phones get shared.
 */
export function PeopleSheet({ visitId, followUpBy }: { visitId: string; followUpBy: string }) {
  const [rows, setRows] = useState<SheetRow[]>(fresh);
  const [under18, setUnder18] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [state, submit, pending] = useActionState<ActionResult | null, FormData>(async (_, data) => {
    const result = await addPeople(data);
    if (result.ok) {
      setRows(fresh());
      setUnder18(false);
      form.current?.reset();
    }
    return result;
  }, null);

  const filled = rows.filter((r) => !isBlank(r)).length;
  useEffect(() => {
    if (!filled) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [filled]);

  const withSpare = (list: SheetRow[]) => (list.length < MAX && !isBlank(list.at(-1)!) ? [...list, { ...EMPTY_ROW }] : list);
  const set = (at: number, key: keyof SheetRow, value: string) => setRows((list) => withSpare(list.map((r, i) => (i === at ? { ...r, [key]: value } : r))));

  return (
    <form
      ref={form}
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        data.set("rows", JSON.stringify(rows));
        startTransition(() => submit(data));
      }}
    >
      <input type="hidden" name="visitId" value={visitId} />
      <div role="group" aria-label="People met" className="grid gap-3 sm:gap-0 sm:overflow-hidden sm:rounded-[12px] sm:border sm:border-line-strong">
        <div aria-hidden className="hidden grid-cols-[2.25rem_1.2fr_1fr_1.3fr_1.3fr_2.25rem] border-b border-line-strong bg-surface-2 text-xs text-ink-3 sm:grid">
          <span />
          {SHEET_COLUMNS.map((k) => (
            <span key={k} className="border-l border-line px-3 py-2">
              {COLUMN[k].label}
            </span>
          ))}
          <span />
        </div>
        {rows.map((row, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 rounded-[12px] border border-line p-3 sm:grid-cols-[2.25rem_1.2fr_1fr_1.3fr_1.3fr_2.25rem] sm:gap-0 sm:rounded-none sm:border-0 sm:border-b sm:p-0 sm:last:border-b-0">
            <span className="num col-span-1 self-center text-xs text-ink-3 sm:text-center">
              <span className="sm:hidden">Person </span>
              {i + 1}
            </span>
            <RemoveRow at={i} hidden={rows.length < 2 || isBlank(row)} onRemove={() => setRows((l) => l.filter((_, n) => n !== i))} className="justify-self-end sm:order-last sm:justify-self-center" />
            {SHEET_COLUMNS.map((key, column) => (
              <input
                key={key}
                aria-label={`${COLUMN[key].label}, person ${i + 1}`}
                placeholder={COLUMN[key].label}
                type={COLUMN[key].type}
                inputMode={COLUMN[key].inputMode}
                maxLength={COLUMN[key].max}
                autoComplete="off"
                value={row[key]}
                onChange={(e) => set(i, key, e.target.value)}
                onPaste={(e) => {
                  const text = e.clipboardData.getData("text");
                  if (!/[\t\n]/.test(text.trim())) return;
                  e.preventDefault();
                  setRows((list) => withSpare(pasteInto(list, text, i, column, MAX)));
                }}
                className={cn(
                  "h-11 w-full min-w-0 rounded-control border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-ink-3 focus:border-brand focus:outline-none focus:ring-3 focus:ring-[var(--brand-soft)] sm:h-10 sm:rounded-none sm:border-0 sm:border-l sm:border-line sm:text-sm sm:placeholder:text-transparent sm:focus:relative sm:focus:z-10 sm:focus:ring-2 sm:focus:ring-inset sm:focus:ring-[var(--focus)]",
                  (key === "name" || key === "interest" || key === "email") && "max-sm:col-span-2",
                  key === "phone" && "max-sm:col-span-2",
                )}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-3">You can paste rows from Excel or Google Sheets. Each person needs a phone number or an email.</p>
        {rows.length < MAX ? (
          <WButton type="button" variant="secondary" size="sm" onClick={() => setRows((l) => [...l, { ...EMPTY_ROW }])}>
            <Plus aria-hidden /> Add a row
          </WButton>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="people-kind" label="They are mostly">
          <Select id="people-kind" name="kind" defaultValue="student">
            {Object.entries(PERSON_KINDS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="people-next" label="Follow up by" hint="You are reminded on the day.">
          <Input id="people-next" name="nextOn" type="date" defaultValue={followUpBy} />
        </Field>
      </div>
      <div className="grid gap-3 text-sm text-ink">
        <label className="flex items-start gap-2.5">
          <input type="checkbox" name="agreed" required className={box} />
          <span>Everyone here agreed that the committee may keep these details and contact them.</span>
        </label>
        <label className="flex items-start gap-2.5">
          <input type="checkbox" name="under18" checked={under18} onChange={(e) => setUnder18(e.target.checked)} className={box} />
          <span>Some or all of them are under 18.</span>
        </label>
        {under18 ? (
          <label className="ml-6.5 flex items-start gap-2.5">
            <input type="checkbox" name="guardian" required className={box} />
            <span>A parent, guardian or their school agreed too. Save under-18s separately from adults.</span>
          </label>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <WButton type="submit" disabled={pending || !filled}>
          {pending ? "Saving..." : filled ? `Save ${filled === 1 ? "1 person" : `${filled} people`}` : "Save people"}
        </WButton>
        {state ? (
          <p role="status" className={cn("text-sm", state.ok ? "text-pos" : "text-neg")}>
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}

function RemoveRow({ at, hidden, onRemove, className }: { at: number; hidden: boolean; onRemove: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={`Clear person ${at + 1}`}
      className={cn("grid size-8 cursor-pointer place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-[var(--focus)]", hidden && "invisible", className)}
    >
      <X className="size-4" aria-hidden />
    </button>
  );
}
