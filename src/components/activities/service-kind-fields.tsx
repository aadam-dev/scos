"use client";

import { useState } from "react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { kindOf, SERVICE_KINDS } from "@/content/hours-guide";

/** Writing is one person's work, so it is never something a group turned up to. */
const KINDS = SERVICE_KINDS.filter((k) => !["IOU Insights article", "Research paper or book"].includes(k.name));

/** What it counts as, and the hours each person gets. IOU's usual hours fill themselves in. */
export function ServiceKindFields({ id, kind: first = "", hours: firstHours = null, optional = true }: { id: string; kind?: string | null; hours?: number | null; optional?: boolean }) {
  const [kind, setKind] = useState(first || (optional ? "" : KINDS[0]!.name));
  const [hours, setHours] = useState(firstHours ? String(firstHours) : optional ? "" : String(KINDS[0]!.hours ?? ""));
  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
        <Field id={`${id}-kind`} label="What it counts as">
          <Select
            id={`${id}-kind`}
            name="serviceKind"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setHours(e.target.value ? String(kindOf(e.target.value)?.hours ?? "") : "");
            }}
          >
            {optional ? <option value="">No service hours</option> : null}
            {KINDS.map((k) => <option key={k.name}>{k.name}</option>)}
          </Select>
        </Field>
        <Field id={`${id}-hours`} label="Hours each">
          <Input id={`${id}-hours`} name="serviceHours" type="number" inputMode="decimal" min={kind ? 0.25 : 0} max={24} step={0.25} required={Boolean(kind)} disabled={!kind} value={hours} onChange={(e) => setHours(e.target.value)} />
        </Field>
      </div>
      <p className="text-[0.8125rem] text-ink-3" aria-live="polite">{kindOf(kind)?.guide ?? "Choose a kind if the people helping earn community service hours."}</p>
    </div>
  );
}
