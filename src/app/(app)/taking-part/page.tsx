import { setAway } from "@/actions/taking-part";
import { ActionForm } from "@/components/ui/action-form";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PartRules } from "@/components/members/part-rules";
import { ButtonLink, EmptyState, Metric, MetricGroup, PageHeader, Section, StatusChip, TwoColumn } from "@/components/workspace";
import { shortDate } from "@/lib/dates";
import { requireProfile } from "@/lib/profile";
import { isFalling, kindWords, partReasons, PARTS } from "@/lib/taking-part";
import { myStanding } from "@/lib/taking-part-data";

export const metadata = { title: "My engagement | SCOS" };

const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

export default async function TakingPartPage() {
  const [me, part] = [await requireProfile(), await myStanding()];
  if (!part) return (
    <>
      <PageHeader title="My engagement" description="How you are doing, by the same rules as everyone else." />
      <Section><EmptyState title="Nothing to show" action={<ButtonLink href="/dashboard" size="sm">Go home</ButtonLink>}>{me.platform_role === "officer" || me.sandbox_view === "officer" ? "Officers aren't on a committee's register." : "This couldn't be loaded. Try again in a moment."}</EmptyState></Section>
    </>
  );
  const words = kindWords(part);
  const away = part.status === "away";

  return (
    <>
      <PageHeader title="My engagement" description="How you are doing, by the same rules as everyone else. Your chair, your secretary and the SC Officers see this too." />
      <TwoColumn
        main={
          <>
            <Section id="you" title={words.title} actions={<StatusChip label={PARTS[part.status].label} tone={PARTS[part.status].tone} />}>
              <p className="max-w-[60ch] text-ink-2">{words.text}</p>
              <MetricGroup>
                <Metric label="Meetings this semester" value={`${part.meetings_came}/${part.meetings_counted}`} context="You came to" />
                <Metric label="Last meeting you came to" value={part.last_came_on ? shortDate(part.last_came_on) : "None yet"} />
                <Metric label="Last service" value={part.last_service_on ? shortDate(part.last_service_on) : "None yet"} />
              </MetricGroup>
              {isFalling(part) ? <p className="text-[0.8125rem] text-ink-3">Why you see this: {partReasons(part).join("; ")}.</p> : null}
              <div className="flex flex-wrap gap-2">
                <ButtonLink href="/meetings" size="sm">See the next meeting</ButtonLink>
                <ButtonLink href="/requests" variant="secondary" size="sm">Ask for help</ButtonLink>
              </div>
            </Section>
            <Section id="away" title={away ? "Coming back, or away for longer?" : "Going to be away?"} description="Exams, illness, a new baby, travel. Meetings you miss while away never count against you.">
              {away ? (
                <ActionForm action={setAway}>
                  <input type="hidden" name="back" value="1" />
                  <FormSubmitButton pendingLabel="Saving...">I&apos;m back</FormSubmitButton>
                </ActionForm>
              ) : null}
              <ActionForm action={setAway} className="grid max-w-md gap-4">
                <div className="grid gap-1.5">
                  <Label htmlFor="until">Away until</Label>
                  <Input id="until" name="until" type="date" min={day(1)} max={day(183)} defaultValue={part.away_until ?? undefined} required />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="reason">Reason, if you want to give one</Label>
                  <Input id="reason" name="reason" maxLength={300} defaultValue={part.away_reason ?? undefined} aria-describedby="reason-who" />
                  <p id="reason-who" className="text-[0.8125rem] text-ink-3">Only your chair and secretary can read it.</p>
                </div>
                <FormSubmitButton pendingLabel="Saving..." className="justify-self-start">{away ? "Change the date" : "I'll be away"}</FormSubmitButton>
              </ActionForm>
            </Section>
          </>
        }
        side={<PartRules />}
      />
    </>
  );
}
