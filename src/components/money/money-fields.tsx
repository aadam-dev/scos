"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { shortDate } from "@/lib/dates";
import { CURRENCY, currencyChoices, rateIsOld, toUsd, typedNumber, usd, type Rate } from "@/lib/money";
import { useFormReset } from "@/components/money/use-form-reset";
import { cn } from "@/lib/utils";

/** The currency list. The committee's own currencies come first. */
export function CurrencySelect({ id, value, onChange, rates }: { id: string; value: string; onChange: (code: string) => void; rates: Rate[] }) {
  const { own, others } = useMemo(() => currencyChoices(rates), [rates]);
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value={CURRENCY}>USD, US Dollar</option>
      {own.map((c) => <option key={c.code} value={c.code}>{`${c.code}, ${c.name}`}</option>)}
      <optgroup label="Other currencies">{others.map((c) => <option key={c.code} value={c.code}>{`${c.code}, ${c.name}`}</option>)}</optgroup>
    </Select>
  );
}

/** "1 USD = [15.2] GHS", with a reminder to check it. */
export function RateField({ id, currency, value, onChange, rates }: { id: string; currency: string; value: string; onChange: (rate: string) => void; rates: Rate[] }) {
  const saved = rates.find((r) => r.currency === currency);
  const typed = typedNumber(value);
  const unchanged = saved && typed === Number(saved.per_usd);
  const far = saved && typed > 0 && (typed > saved.per_usd * 3 || typed < saved.per_usd / 3);
  const old = unchanged && rateIsOld(saved);
  return (
    <Field
      id={id}
      label={`How many ${currency} is 1 USD?`}
      hint={
        <span className={old || far ? "text-warn" : undefined}>
          {far ? `Last time it was ${Number(saved.per_usd)}. Is this right? ` : ""}
          {unchanged ? `Your committee's rate from ${shortDate(saved.checked_on)}. ` : ""}
          Make sure the rate is current before you save.
        </span>
      }
    >
      <Input id={id} inputMode="decimal" autoComplete="off" required value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

/**
 * Money, typed in dollars or in the committee's own currency. Either way the form sends dollars
 * under each field's `name`. With another currency it also sends `localCurrency`, `rate` and `<name>Local`,
 * so the server can work the dollars out again and keep what was really paid.
 */
export function MoneyFields({ fields, rates, className }: { fields: { name: string; label: string; required?: boolean; defaultValue?: number }[]; rates: Rate[]; className?: string }) {
  const uid = useId();
  const box = useRef<HTMLDivElement>(null);
  const start = useMemo(() => Object.fromEntries(fields.map((f) => [f.name, f.defaultValue ? String(f.defaultValue) : ""])), [fields]);
  const [currency, setCurrency] = useState(CURRENCY);
  const [rate, setRate] = useState("");
  const [typed, setTyped] = useState<Record<string, string>>(start);
  const local = currency !== CURRENCY;

  useFormReset(box, () => {
    setTyped(start);
    setCurrency(CURRENCY);
  });

  const pick = (code: string) => {
    setCurrency(code);
    setRate(String(rates.find((r) => r.currency === code)?.per_usd ?? ""));
    setTyped(Object.fromEntries(fields.map((f) => [f.name, code === CURRENCY ? start[f.name]! : ""])));
  };
  return (
    <div ref={box} className={cn("grid content-start gap-4", className)}>
      <Field id={`${uid}-currency`} label="Currency" hint={local ? undefined : "Kept in US dollars. Pick your own currency to have SCOS work it out."}>
        <CurrencySelect id={`${uid}-currency`} value={currency} onChange={pick} rates={rates} />
      </Field>
      {local ? <RateField id={`${uid}-rate`} currency={currency} value={rate} onChange={setRate} rates={rates} /> : null}
      <div className={cn("grid gap-4", fields.length > 1 && "sm:grid-cols-2")}>
        {fields.map((f) => {
          const dollars = local ? toUsd(typedNumber(typed[f.name]), typedNumber(rate)) : null;
          return (
            <Field key={f.name} id={f.name} label={`${f.label}, ${currency}`} hint={local ? <output htmlFor={`${f.name} ${uid}-rate`} className="num text-[0.875rem] font-medium text-ink">{dollars === null ? "The dollar amount appears here" : `= ${usd(dollars)}`}</output> : undefined}>
              <Input id={f.name} name={local ? `${f.name}Local` : f.name} inputMode="decimal" autoComplete="off" required={f.required} value={typed[f.name]} onChange={(e) => setTyped({ ...typed, [f.name]: e.target.value })} />
              {local ? <input type="hidden" name={f.name} value={dollars ?? ""} /> : null}
            </Field>
          );
        })}
      </div>
      {local ? <><input type="hidden" name="localCurrency" value={currency} /><input type="hidden" name="rate" value={rate} /></> : null}
    </div>
  );
}
