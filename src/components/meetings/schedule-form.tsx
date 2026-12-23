"use client";

import { useState } from "react";
import { scheduleMeeting } from "@/actions/meeting-schedule";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { WButton } from "@/components/workspace";
import { MEETING_CATEGORIES, suggestedProvider, type MeetingCategory, type OfferedProvider } from "@/lib/meetings/categories";
import { MAX_OCCURRENCES } from "@/lib/meetings/recurrence";
import { cn } from "@/lib/utils";

type Person = { id: string; name: string; role: string | null };

const ZONES = ["Africa/Accra", "Africa/Lagos", "Europe/London", "Africa/Johannesburg", "Asia/Dubai", "America/New_York"];

function Choice<T extends string>({ value, options, onChange, name }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; name: string }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup">
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            "cursor-pointer rounded-full border px-3 py-1.5 text-[0.8125rem] transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand",
            value === o.value ? "border-brand bg-brand-soft text-ink" : "border-line text-ink-2 hover:border-line-strong",
          )}
        >
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
          {o.label}
        </label>
      ))}
    </div>
  );
}

export function ScheduleMeetingForm({ people, meId, defaultChair, defaultSecretary }: { people: Person[]; meId: string; defaultChair: string | null; defaultSecretary: string | null }) {
  const [category, setCategory] = useState<MeetingCategory>("general");
  const [provider, setProvider] = useState<OfferedProvider>("in_person");
  const [touchedProvider, setTouchedProvider] = useState(false);
  const [audience, setAudience] = useState<"committee" | "chosen">("committee");
  const [repeat, setRepeat] = useState<"none" | "weekly" | "fortnightly" | "monthly">("none");
  const [chosen, setChosen] = useState<string[]>([meId]);

  return (
    <form action={scheduleMeeting} className="grid gap-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label htmlFor="m-title">Title</Label>
          <Input id="m-title" name="title" required minLength={3} maxLength={160} placeholder="Monthly executive meeting" />
        </div>
        <div>
          <Label htmlFor="m-category">Kind of meeting</Label>
          <Select
            id="m-category"
            name="category"
            value={category}
            onChange={(e) => {
              const c = e.target.value as MeetingCategory;
              setCategory(c);
              if (!touchedProvider) setProvider(suggestedProvider(c));
            }}
          >
            {Object.entries(MEETING_CATEGORIES).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="m-tz">Time zone</Label>
          <Select id="m-tz" name="timezone" defaultValue="Africa/Accra">
            {ZONES.map((z) => (
              <option key={z} value={z}>
                {z.replace("_", " ").replace("/", " / ")}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="m-start">Starts</Label>
          <Input id="m-start" name="startsAt" type="datetime-local" required />
        </div>
        <div>
          <Label htmlFor="m-end">Ends (optional)</Label>
          <Input id="m-end" name="endsAt" type="datetime-local" />
        </div>
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium text-ink">How people join</legend>
        <Choice
          name="provider"
          value={provider}
          onChange={(v) => {
            setProvider(v);
            setTouchedProvider(true);
          }}
          options={[
            { value: "in_person", label: "In person" },
            { value: "link", label: "Online, with a link" },
          ]}
        />
        {provider === "in_person" ? (
          <div>
            <Label htmlFor="m-location">Where</Label>
            <Input id="m-location" name="location" required maxLength={200} placeholder="Room 12, Islamic centre" />
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="m-link">Meeting link</Label>
              <Input id="m-link" name="joinUrl" type="url" required pattern="https://.*" placeholder="https://zoom.us/j/…" />
            </div>
            <div>
              <Label htmlFor="m-location2">Also in a room? (optional)</Label>
              <Input id="m-location2" name="location" maxLength={200} placeholder="Leave empty if online only" />
            </div>
            <p className="text-[0.8125rem] text-ink-3 sm:col-span-2">Paste a Zoom, Google Meet or Teams link. Video rooms inside SCOS are coming later.</p>
          </div>
        )}
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="m-chair">Chairing</Label>
          <Select id="m-chair" name="chairId" defaultValue={defaultChair ?? ""}>
            <option value="">Not set</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="m-sec">Taking minutes</Label>
          <Select id="m-sec" name="secretaryId" defaultValue={defaultSecretary ?? ""}>
            <option value="">Not set</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium text-ink">Who&apos;s invited</legend>
        <Choice
          name="audience"
          value={audience}
          onChange={setAudience}
          options={[
            { value: "committee", label: `The whole committee (${people.length})` },
            { value: "chosen", label: "Only people I choose" },
          ]}
        />
        {audience === "chosen" ? (
          <div className="max-h-56 overflow-y-auto rounded-control border border-line py-1">
            {people.map((p) => (
              <label key={p.id} className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-surface-2">
                <input
                  type="checkbox"
                  name="invitees"
                  value={p.id}
                  checked={chosen.includes(p.id)}
                  onChange={() => setChosen((x) => (x.includes(p.id) ? x.filter((y) => y !== p.id) : [...x, p.id]))}
                  className="size-4 accent-[var(--brand)]"
                />
                {p.name}
                {p.role && p.role !== "member" ? <span className="text-[0.75rem] text-ink-3">{p.role}</span> : null}
              </label>
            ))}
          </div>
        ) : null}
        <p className="text-[0.8125rem] text-ink-3">
          {audience === "chosen" ? "Only the people invited (and organisers) can see this meeting." : "Everyone in the committee can see it and is asked to answer."}
        </p>
      </fieldset>

      <div>
        <Label htmlFor="m-agenda">Agenda (one item per line)</Label>
        <Textarea id="m-agenda" name="agenda" rows={4} maxLength={4000} placeholder={"Opening\nFinance update\nAwareness Month plans\nAOB"} />
      </div>
      <div>
        <Label htmlFor="m-desc">Notes for members (optional)</Label>
        <Textarea id="m-desc" name="description" rows={2} maxLength={2000} placeholder="What to prepare or bring." />
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium text-ink">Repeat</legend>
        <Choice
          name="repeat"
          value={repeat}
          onChange={setRepeat}
          options={[
            { value: "none", label: "Just once" },
            { value: "weekly", label: "Weekly" },
            { value: "fortnightly", label: "Every two weeks" },
            { value: "monthly", label: "Monthly" },
          ]}
        />
        {repeat !== "none" ? (
          <div className="flex items-center gap-2 text-sm">
            <Label htmlFor="m-count" className="m-0">
              How many meetings
            </Label>
            <Input id="m-count" name="repeatCount" type="number" min={2} max={MAX_OCCURRENCES} defaultValue={6} className="h-9 w-20" />
            <span className="text-ink-3">up to {MAX_OCCURRENCES}</span>
          </div>
        ) : null}
      </fieldset>

      <div className="flex flex-wrap gap-2">
        <WButton type="submit" name="intent" value="schedule">
          Schedule and invite
        </WButton>
        <WButton type="submit" name="intent" value="draft" variant="secondary" formNoValidate={false}>
          Save as draft
        </WButton>
      </div>
    </form>
  );
}
