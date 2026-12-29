import { SafeForm } from "@/components/ui/safe-form";
import { writeMinutes } from "@/actions/minutes";
import { ChevronDown } from "lucide-react";
import { AttendanceMarks, type MarkPerson } from "@/components/meetings/attendance-marks";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  mergeAgendaWithMinutes,
  type AgendaItem,
  type StructuredMinutes,
} from "@/lib/meeting-minutes";

type MemberOption = {
  id: string;
  full_name: string;
};

type StructuredMinutesFormProps = {
  meetingId: string;
  /** When the version on screen was last saved, so nobody writes over a newer one. */
  seen: string;
  agenda: AgendaItem[];
  existing?: StructuredMinutes | null;
  /** The register, with what is already known filled in. */
  people: MarkPerson[];
  /** Things worth having in front of you for an item, by its number. */
  hints?: Record<number, string[]>;
  members: MemberOption[];
};

export function StructuredMinutesForm({
  meetingId,
  seen,
  agenda,
  existing,
  people,
  hints = {},
  members,
}: StructuredMinutesFormProps) {
  const items = mergeAgendaWithMinutes(agenda, existing);

  return (
    <SafeForm action={writeMinutes} className="space-y-6">
      <input type="hidden" name="meetingId" value={meetingId} />
      <input type="hidden" name="seen" value={seen} />

      <AttendanceMarks people={people} />

      {items.map((item, index) => (
        <details key={item.order} open={index === 0 || Boolean(item.discussion || item.decisions || item.action_items)} className="group rounded-card border border-line bg-surface">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-card p-4 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none [&::-webkit-details-marker]:hidden">
            <h2 className="text-sm font-semibold text-ink">{item.order}. {item.topic}</h2>
            <ChevronDown aria-hidden className="size-4 shrink-0 text-ink-3 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <div className="grid gap-3 px-4 pb-4">
          <input type="hidden" name={`topic-${index}`} value={item.topic} />
          {hints[item.order]?.length ? (
            <ul className="grid gap-1 rounded-control bg-surface-2 px-3 py-2 text-[0.8125rem] text-ink-2">
              {hints[item.order]!.map((h) => <li key={h}>{h}</li>)}
            </ul>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor={`speaker-${index}`}>Who spoke / led</Label>
              <Input
                id={`speaker-${index}`}
                name={`speaker-${index}`}
                defaultValue={item.speaker ?? ""}
                placeholder="Name or role"
              />
            </div>
            <div>
              <Label htmlFor={`timeNoted-${index}`}>Time noted</Label>
              <Input
                id={`timeNoted-${index}`}
                name={`timeNoted-${index}`}
                defaultValue={item.time_noted ?? ""}
                placeholder="e.g. 19:30"
              />
            </div>
          </div>

          <div>
            <Label htmlFor={`discussion-${index}`}>Discussion</Label>
            <Textarea
              id={`discussion-${index}`}
              name={`discussion-${index}`}
              defaultValue={item.discussion ?? ""}
              placeholder="What was said on this agenda item"
              rows={3}
            />
          </div>

          <div>
            <Label htmlFor={`decisions-${index}`}>Decisions</Label>
            <Textarea
              id={`decisions-${index}`}
              name={`decisions-${index}`}
              defaultValue={item.decisions ?? ""}
              placeholder="Decisions made"
              rows={2}
            />
          </div>

          <div>
            <Label htmlFor={`actionItems-${index}`}>Action items</Label>
            <Textarea
              id={`actionItems-${index}`}
              name={`actionItems-${index}`}
              defaultValue={item.action_items ?? ""}
              placeholder="What needs doing next"
              rows={2}
            />
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor={`actionOwner-${index}`}>Who does it</Label>
                <Select id={`actionOwner-${index}`} name={`actionOwner-${index}`} defaultValue={item.action_owner ?? ""}>
                  <option value="">Not decided</option>
                  {members.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
                </Select>
              </div>
              <div>
                <Label htmlFor={`actionDue-${index}`}>By when</Label>
                <Input id={`actionDue-${index}`} name={`actionDue-${index}`} type="date" defaultValue={item.action_due ?? ""} />
              </div>
            </div>
          </div>
          </div>
        </details>
      ))}

      <section className="rounded-card border border-line bg-surface p-4">
        <Label htmlFor="closingNotes">Closing notes</Label>
        <Textarea
          id="closingNotes"
          name="closingNotes"
          defaultValue={existing?.closing_notes ?? ""}
          placeholder="Any final remarks or next meeting date"
          rows={3}
        />
      </section>

      <div className="flex flex-wrap gap-3">
        <FormSubmitButton name="then" value="keep" variant="outline" pendingLabel="Saving...">
          Save draft
        </FormSubmitButton>
        <FormSubmitButton name="then" value="send" pendingLabel="Sending...">
          Send to the chair for sign-off
        </FormSubmitButton>
      </div>
    </SafeForm>
  );
}
