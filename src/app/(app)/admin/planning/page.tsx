import { SafeForm } from "@/components/ui/safe-form";
import { Target } from "lucide-react";
import { createPlanningItem, updatePlanningItemStatus } from "@/actions/planning";
import { PlanBoard, type PlanItem } from "@/components/planning/plan-board";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, PageHeader, Section } from "@/components/workspace";
import { getCommitteeMembers, getPlanningItems } from "@/lib/data";
import { PLAN_LABEL, PLAN_STATUS } from "@/lib/plan-status";

export const metadata = { title: "Manage plans | SCOS" };

export default async function ManagePlansPage({ searchParams }: PageProps<"/admin/planning">) {
  const [items, members, params] = await Promise.all([getPlanningItems(), getCommitteeMembers(), searchParams]);
  return (
    <>
      <PageHeader title="Manage plans" description="Add a plan, give it an owner and a date, and move it along. The owner is reminded the day before it is due." />
      {typeof params.message === "string" ? <Alert className="mt-4">{params.message}</Alert> : null}
      <details className="group mt-4 rounded-panel bg-panel p-1.5" open={!items.length}>
        <summary className="flex cursor-pointer list-none items-center justify-between rounded-card px-4 py-3 text-[1.0625rem] font-medium">
          Add a plan
          <span className="text-[1.375rem] leading-none font-light text-ink-3 transition-transform duration-200 group-open:rotate-45" aria-hidden>+</span>
        </summary>
        <SafeForm action={createPlanningItem} className="grid gap-4 rounded-card bg-surface p-5 shadow-card md:grid-cols-3">
          <Field id="title" label="What is the plan?" className="md:col-span-3">
            <Input id="title" name="title" required minLength={3} placeholder="Careers talk at the senior high school" />
          </Field>
          <Field id="description" label="What needs doing" className="md:col-span-3">
            <Textarea id="description" name="description" required minLength={5} rows={3} />
          </Field>
          <Field id="ownerId" label="Who looks after it">
            <Select id="ownerId" name="ownerId" defaultValue="">
              <option value="">Me</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.full_name}</option>
              ))}
            </Select>
          </Field>
          <Field id="targetDate" label="By when">
            <Input id="targetDate" name="targetDate" type="date" />
          </Field>
          <Field id="category" label="Kind">
            <Select id="category" name="category" defaultValue="Outreach">
              {["Outreach", "Awareness Month", "Meeting", "Webinar", "Social Media", "Calling Task"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field id="location" label="Where">
            <Input id="location" name="location" />
          </Field>
          <Field id="expectedMinutes" label="Expected minutes">
            <Input id="expectedMinutes" name="expectedMinutes" type="number" min={0} />
          </Field>
          <Field id="status" label="Where it has got to">
            <Select id="status" name="status" defaultValue="planned">
              {PLAN_STATUS.map((s) => (
                <option key={s} value={s}>{PLAN_LABEL[s]!.label}</option>
              ))}
            </Select>
          </Field>
          <div className="md:col-span-3">
            <FormSubmitButton pendingLabel="Adding...">Add plan</FormSubmitButton>
          </div>
        </SafeForm>
      </details>
      {items.length ? (
        <PlanBoard
          items={items as unknown as PlanItem[]}
          actions={(item) => (
            <SafeForm action={updatePlanningItemStatus} className="flex items-center gap-2 border-t border-line pt-3">
              <input type="hidden" name="itemId" value={item.id} />
              <Select name="status" defaultValue={item.status} aria-label={`Move ${item.title}`} className="h-8 text-[0.8125rem]">
                {PLAN_STATUS.map((s) => (
                  <option key={s} value={s}>{PLAN_LABEL[s]!.label}</option>
                ))}
              </Select>
              <FormSubmitButton size="sm" variant="outline" pendingLabel="...">Move</FormSubmitButton>
            </SafeForm>
          )}
        />
      ) : (
        <Section title="Board">
          <EmptyState icon={<Target />} title="No plans yet">Add the first one above. Actions agreed in meetings arrive here too.</EmptyState>
        </Section>
      )}
    </>
  );
}
