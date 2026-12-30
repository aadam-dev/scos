import { runTermRollover } from "@/actions/term";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ButtonLink, DataList, DataRow, Metric, MetricGroup, PageHeader, Section, StatusChip, TwoColumn } from "@/components/workspace";
import { shortDate } from "@/lib/dates";
import { PLAN_LABEL } from "@/lib/plan-status";
import { requireAdminProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Handover | SCOS" };

export default async function HandoverPage() {
  const profile = await requireAdminProfile();
  const supabase = await createClient();
  const id = profile.committee_id!;
  const [{ count: files }, { data: plans }, { data: people }] = await Promise.all([
    supabase.from("committee_assets").select("id", { count: "exact", head: true }).eq("committee_id", id).eq("archived", false),
    supabase.from("planning_items").select("id, title, status, target_date").eq("committee_id", id).in("status", ["idea", "planned", "scheduled", "active"]).order("target_date", { ascending: true, nullsFirst: false }),
    supabase.from("profiles").select("id, full_name, role").eq("committee_id", id).eq("membership_status", "active").neq("platform_role", "officer").order("full_name"),
  ]);
  const open = plans ?? [];
  const members = people ?? [];
  const chooser = (name: string, role: string) => (
    <Select id={name} name={name} defaultValue="">
      <option value="">No change</option>
      {members.filter((m) => m.role !== role).map((m) => (
        <option key={m.id} value={m.id}>{m.full_name}</option>
      ))}
    </Select>
  );
  return (
    <>
      <PageHeader title="Handover" description="What the next chair picks up, and the step that passes the committee on." actions={<><ButtonLink href="/admin/semester" variant="secondary">Close the semester</ButtonLink><ButtonLink href="/api/exports/committee-logbook" prefetch={false} variant="secondary">Download logbook</ButtonLink></>} />
      <TwoColumn
        main={
          <Section id="open" title="What is being passed on">
            <MetricGroup>
              <Metric label="Active members" value={members.length} />
              <Metric label="Open plans" value={open.length} />
              <Metric label="Files in the archive" value={files ?? 0} />
            </MetricGroup>
            {open.length ? (
              <DataList label="Open plans">
                {open.map((p) => (
                  <DataRow key={p.id} href="/admin/planning" title={p.title} meta={[p.target_date ? `Due ${shortDate(p.target_date)}` : "No date"]} status={<StatusChip label={PLAN_LABEL[p.status]?.label ?? p.status} tone={PLAN_LABEL[p.status]?.tone ?? "neutral"} />} />
                ))}
              </DataList>
            ) : (
              <p className="text-[0.8125rem] text-ink-3">No open plans. A clean start for the next team.</p>
            )}
          </Section>
        }
        side={
          <Section id="pass-on" title="Pass it on" description="The new chair and secretary take over at once. Whoever held those roles becomes a member, and the new two give up any other position.">
            <ActionForm action={runTermRollover} className="grid gap-4">
              <Field id="termLabel" label="New semester"><Input id="termLabel" name="termLabel" required minLength={3} placeholder="Spring 2027" /></Field>
              <Field id="newChairId" label="New chair">{chooser("newChairId", "chair")}</Field>
              <Field id="newSecretaryId" label="New secretary">{chooser("newSecretaryId", "secretary")}</Field>
              <label className="flex items-start gap-2.5 text-sm">
                <input type="checkbox" required className="mt-0.5 size-4 accent-[var(--brand)]" /> I have agreed this with the people named here.
              </label>
              <FormSubmitButton pendingLabel="Passing on..." className="justify-self-start">Hand over</FormSubmitButton>
            </ActionForm>
          </Section>
        }
      />
    </>
  );
}
