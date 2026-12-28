"use client";

import { useState } from "react";
import { saveMeetingPlan } from "@/actions/meeting-plan";
import { ActionForm } from "@/components/ui/action-form";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { nextDays, NTH, patternText, STANDARD_AGENDA, WEEKDAYS, type Every, type MeetingPlan } from "@/lib/meetings/regular";
import { cn } from "@/lib/utils";

type Person = { id: string; name: string };
const dayText = (d: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
const monthText = (d: string) => new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

function Pick<T extends string>({ name, value, options, onChange, label }: { name: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <label key={o.value} className={cn("cursor-pointer rounded-full border px-3 py-1.5 text-[0.8125rem] transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand", value === o.value ? "border-brand bg-brand-soft text-ink" : "border-line text-ink-2 hover:border-line-strong")}>
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
          {o.label}
        </label>
      ))}
    </div>
  );
}

/** When the committee meets. The dates update as it is filled in, so there is nothing to work out. */
export function MeetingPlanForm({ plan, people, zones, today, chairId, secretaryId }: { plan: MeetingPlan | null; people: Person[]; zones: string[]; today: string; chairId: string | null; secretaryId: string | null }) {
  const [every, setEvery] = useState<Every>(plan?.every ?? "monthly");
  const [by, setBy] = useState<"weekday" | "date">(plan?.by_date ? "date" : "weekday");
  const [nth, setNth] = useState(plan?.nth ?? 2);
  const [weekday, setWeekday] = useState(plan?.weekday ?? 6);
  const [monthDay, setMonthDay] = useState(plan?.month_day ?? 15);
  const [startsOn, setStartsOn] = useState(plan?.starts_on ?? today);
  const [time, setTime] = useState(plan?.start_time.slice(0, 5) ?? "");
  const [provider, setProvider] = useState<"in_person" | "link">(plan?.provider ?? "in_person");
  const byDate = every === "monthly" && by === "date";
  const pattern = { every, by_date: byDate, nth, weekday, month_day: monthDay, starts_on: /^\d{4}-\d{2}-\d{2}$/.test(startsOn) ? startsOn : today, start_time: time || "00:00" };
  const days = nextDays(pattern, today, 6);
  const months = [...new Map(days.map((d) => [d.slice(0, 7), d])).values()];

  return (
    <ActionForm action={saveMeetingPlan} className="grid gap-6">
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium text-ink">How often</legend>
        <Pick name="every" label="How often" value={every} onChange={setEvery} options={[{ value: "monthly", label: "Every month" }, { value: "fortnightly", label: "Every two weeks" }, { value: "weekly", label: "Every week" }]} />
        {every === "monthly" ? <Pick name="by" label="Choose the day by" value={by} onChange={setBy} options={[{ value: "weekday", label: "On a weekday, like the second Saturday" }, { value: "date", label: "On a date, like the 15th" }]} /> : null}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {byDate ? (
            <div>
              <Label htmlFor="p-date">Day of the month</Label>
              <Input id="p-date" name="month_day" type="number" min={1} max={31} required value={monthDay} onChange={(e) => setMonthDay(Math.min(31, Math.max(1, Number(e.target.value) || 1)))} />
            </div>
          ) : (
            <>
              {every === "monthly" ? (
                <div>
                  <Label htmlFor="p-nth">Which one</Label>
                  <Select id="p-nth" name="nth" value={nth} onChange={(e) => setNth(Number(e.target.value))}>
                    {NTH.map((n) => <option key={n.value} value={n.value}>{n.label}</option>)}
                  </Select>
                </div>
              ) : null}
              <div>
                <Label htmlFor="p-day">Day</Label>
                <Select id="p-day" name="weekday" value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>
                  {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </Select>
              </div>
            </>
          )}
          <div>
            <Label htmlFor="p-time">Starts at</Label>
            <Input id="p-time" name="start_time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="p-len">Length (minutes)</Label>
            <Input id="p-len" name="duration_minutes" type="number" min={15} max={480} step={5} required defaultValue={plan?.duration_minutes ?? 90} />
          </div>
          <div>
            <Label htmlFor="p-from">From</Label>
            <Input id="p-from" name="starts_on" type="date" required value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
          </div>
          <div className="sm:col-span-2 lg:col-span-1">
            <Label htmlFor="p-tz">Time zone</Label>
            <Select id="p-tz" name="timezone" defaultValue={plan?.timezone ?? "Africa/Accra"}>
              {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
            </Select>
          </div>
        </div>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="p-title">Name of the meeting</Label>
          <Input id="p-title" name="title" required minLength={3} maxLength={160} defaultValue={plan?.title ?? "Monthly committee meeting"} />
        </div>
        <div className="grid content-start gap-2">
          <span className="text-sm font-medium text-ink">Where</span>
          <Pick name="provider" label="Where" value={provider} onChange={setProvider} options={[{ value: "in_person", label: "In person" }, { value: "link", label: "Online, with a link" }]} />
        </div>
        <div>
          <Label htmlFor="p-place">{provider === "link" ? "Also in a room? (optional)" : "Place"}</Label>
          <Input id="p-place" name="location" maxLength={200} required={provider === "in_person"} defaultValue={plan?.location ?? ""} placeholder={provider === "link" ? "Leave empty if online only" : "Room 12, Islamic centre"} />
        </div>
        {provider === "link" ? (
          <div>
            <Label htmlFor="p-link">Meeting link</Label>
            <Input id="p-link" name="join_url" type="url" required pattern="https://.*" defaultValue={plan?.join_url ?? ""} placeholder="https://meet.google.com/..." />
          </div>
        ) : null}
        {([["chair_id", "Chairing", plan ? plan.chair_id : chairId], ["secretary_id", "Taking minutes", plan ? plan.secretary_id : secretaryId]] as const).map(([name, label, value]) => (
          <div key={name}>
            <Label htmlFor={`p-${name}`}>{label}</Label>
            <Select id={`p-${name}`} name={name} defaultValue={value ?? ""}>
              <option value="">Not set</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </div>
        ))}
      </div>

      <section aria-labelledby="p-next" className="grid gap-3 rounded-card bg-surface-2 p-4">
        <div>
          <h3 id="p-next" className="text-sm font-semibold text-ink">Your next six meetings</h3>
          <p className="text-[0.8125rem] text-ink-2" aria-live="polite">{time ? `${patternText(pattern)}.` : "Choose a time to finish."} You can add what each month is about now, or later.</p>
        </div>
        <ol className="grid gap-2">
          {days.map((d) => (
            <li key={d} className="grid gap-1.5 sm:grid-cols-[15rem_1fr] sm:items-center">
              <span className="text-[0.875rem] tabular-nums text-ink">{dayText(d)}</span>
              {months.includes(d) ? <Input name={`topic-${d.slice(0, 7)}`} maxLength={200} defaultValue={plan?.topics?.[d.slice(0, 7)] ?? ""} aria-label={`What ${monthText(d)} is about`} placeholder={`What ${monthText(d)} is about (optional)`} /> : null}
            </li>
          ))}
        </ol>
      </section>

      <div>
        <Label htmlFor="p-agenda">Agenda for every meeting (one item per line)</Label>
        <Textarea id="p-agenda" name="agenda" rows={9} maxLength={4000} defaultValue={(plan?.agenda.length ? plan.agenda : STANDARD_AGENDA).join("\n")} />
        <p className="mt-1 text-[0.8125rem] text-ink-3">The minutes follow this list, so there is nothing to set up on the day. You can change it for a single meeting too.</p>
      </div>

      <div>
        <FormSubmitButton pendingLabel="Saving...">{plan ? "Save the changes" : "Set our meeting day"}</FormSubmitButton>
        {plan ? <p className="mt-2 text-[0.8125rem] text-ink-3">If you change the day or time, meetings already in the calendar move with it and everyone is told.</p> : null}
      </div>
    </ActionForm>
  );
}
