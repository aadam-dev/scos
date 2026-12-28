"use client";

import { useRef, useState, type ReactNode } from "react";
import { useFormReset } from "@/components/money/use-form-reset";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";

/** Money in or out. What only makes sense for spending is shown only for spending. */
export function EntryKind({ children }: { children: ReactNode }) {
  const [out, setOut] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  useFormReset(box, () => setOut(true));
  return (
    <div ref={box} className="grid gap-4">
      <Field id="entryType" label="Money in or out">
        <Select id="entryType" name="entryType" defaultValue="out" onChange={(e) => setOut(e.target.value === "out")}>
          <option value="out">Out: we spent it</option>
          <option value="in">In: we received it</option>
        </Select>
      </Field>
      {out ? children : null}
    </div>
  );
}
