import Link from "@/components/workspace/link";
import { notFound } from "next/navigation";
import { Mail, MessageCircle, Phone } from "lucide-react";
import { assignPerson, editPerson, followUp, removePerson } from "@/actions/outreach";
import { ConfirmRemove } from "@/components/outreach/confirm-remove";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { buttonClass, PageHeader, Section, StatusChip, Timeline, TwoColumn } from "@/components/workspace";
import { dayTime, shortDate } from "@/lib/dates";
import { safeRows } from "@/lib/ops";
import { isOutreachLead, PERSON_KINDS, PERSON_STATUS, whatsappNumber, type PersonMet, type PersonStatus } from "@/lib/outreach";
import { committeeMates, nameMap } from "@/lib/outreach-data";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Follow-up | SCOS" };

const isId = (v: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
type Step = { id: string; status: PersonStatus; note: string | null; next_on: string | null; created_by: string | null; created_at: string };

export default async function PersonPage({ params }: PageProps<"/visits/people/[id]">) {
  const { id } = await params;
  const profile = await requireProfile();
  if (!isId(id)) notFound();
  const supabase = await createClient();
  const [{ data }, steps, mates] = await Promise.all([
    supabase.from("outreach_contacts").select("*, outreach_visits(title)").eq("id", id).maybeSingle(),
    safeRows<Step>(() => supabase.from("outreach_follow_ups").select("*").eq("contact_id", id).order("created_at", { ascending: false })),
    committeeMates(supabase),
  ]);
  if (!data) notFound();
  const p = data as PersonMet & { outreach_visits: { title: string } | null };
  const names = nameMap(mates);
  const who = (v: string | null) => (v && names.get(v)) || "a former member";
  const lead = isOutreachLead(profile);
  const whatsapp = whatsappNumber(p.phone);

  return (
    <>
      <PageHeader
        back={{ href: "/visits/people", label: "Follow-ups" }}
        title={<span dir="auto">{p.full_name}</span>}
        description={`${PERSON_KINDS[p.kind]}${p.under_18 ? ", under 18" : ""}. ${p.assigned_to ? `${p.assigned_to === profile.id ? "You are" : `${who(p.assigned_to)} is`} following up.` : "Nobody is following up yet."}`}
        meta={<StatusChip tone={PERSON_STATUS[p.status].tone} label={PERSON_STATUS[p.status].label} />}
      />
      <TwoColumn
        main={
          <>
            <Section id="reach" title="Get in touch">
              <div className="flex flex-wrap gap-2">
                {p.phone ? (
                  <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className={buttonClass("secondary", "lg")}>
                    <Phone aria-hidden /> {p.phone}
                  </a>
                ) : null}
                {whatsapp ? (
                  <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "lg")}>
                    <MessageCircle aria-hidden /> WhatsApp
                  </a>
                ) : null}
                {p.email ? (
                  <a href={`mailto:${encodeURIComponent(p.email)}`} className={buttonClass("secondary", "lg", "max-w-full")}>
                    <Mail aria-hidden /> <span className="truncate">{p.email}</span>
                  </a>
                ) : null}
              </div>
              {p.under_18 ? <p className="text-[0.8125rem] text-ink-2">Under 18: a parent, guardian or their school agreed to this contact. Keep them included.</p> : null}
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-ink-3">Interested in</dt>
                  <dd className="text-ink">{p.interest ?? "Not written down"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-3">Met at</dt>
                  <dd>
                    <Link href={`/visits/${p.visit_id}`} className="text-brand hover:underline">
                      {p.outreach_visits?.title ?? "A visit"}
                    </Link>
                    <span className="text-ink-3">, by {who(p.collected_by)}</span>
                  </dd>
                </div>
                {p.notes ? (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-ink-3">Notes</dt>
                    <dd className="whitespace-pre-wrap text-ink">{p.notes}</dd>
                  </div>
                ) : null}
              </dl>
            </Section>
            <Section id="so-far" title="What has happened">
              <Timeline
                orientation="vertical"
                label="Follow-ups, newest first"
                steps={[
                  ...steps.map((s) => ({
                    label: PERSON_STATUS[s.status].label,
                    date: dayTime(s.created_at),
                    tone: s.status === "joined" ? ("pos" as const) : ("brand" as const),
                    detail: [s.note, `${who(s.created_by)}${s.next_on ? `, next on ${shortDate(s.next_on)}` : ""}`].filter(Boolean).join(" · "),
                  })),
                  { label: "Met and agreed to be contacted", date: dayTime(p.created_at), detail: who(p.collected_by), tone: "brand" as const },
                ]}
              />
            </Section>
          </>
        }
        side={
          <>
            <Section id="follow-up" title="Record a follow-up">
              <ActionForm key={steps[0]?.id ?? "first"} action={followUp} className="grid gap-4">
                <input type="hidden" name="personId" value={p.id} />
                <Field id="status" label="How did it go?">
                  <Select id="status" name="status" defaultValue={p.status === "new" ? "contacted" : p.status}>
                    {(Object.keys(PERSON_STATUS) as PersonStatus[])
                      .filter((s) => s !== "new")
                      .map((s) => (
                        <option key={s} value={s}>
                          {PERSON_STATUS[s].label}
                        </option>
                      ))}
                  </Select>
                </Field>
                <Field id="note" label="What was said?">
                  <Textarea id="note" name="note" rows={3} maxLength={1000} />
                </Field>
                <Field id="nextOn" label="Next step on" hint="Leave empty if there is nothing more to do.">
                  <Input id="nextOn" name="nextOn" type="date" />
                </Field>
                <FormSubmitButton className="justify-self-start">Save follow-up</FormSubmitButton>
              </ActionForm>
            </Section>
            {lead ? (
              <Section id="assign" title="Who follows up">
                <ActionForm action={assignPerson} className="grid gap-3">
                  <input type="hidden" name="personId" value={p.id} />
                  <Field id="assignedTo" label="Member">
                    <Select id="assignedTo" name="assignedTo" defaultValue={p.assigned_to ?? ""} required>
                      <option value="" disabled>
                        Choose someone
                      </option>
                      {mates.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.full_name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <FormSubmitButton variant="outline" className="justify-self-start">
                    Hand over
                  </FormSubmitButton>
                </ActionForm>
              </Section>
            ) : null}
            <Section id="details" title="Their details">
              <details>
                <summary className="w-fit cursor-pointer text-[0.8125rem] font-medium text-brand hover:underline">Correct a detail</summary>
                <ActionForm action={editPerson} className="mt-4 grid gap-4">
                  <input type="hidden" name="personId" value={p.id} />
                  <Field id="name" label="Name">
                    <Input id="name" name="name" defaultValue={p.full_name} maxLength={120} required />
                  </Field>
                  <Field id="phone" label="Phone" hint="Start with + and the country code for a WhatsApp button.">
                    <Input id="phone" name="phone" type="tel" defaultValue={p.phone ?? ""} maxLength={40} />
                  </Field>
                  <Field id="email" label="Email">
                    <Input id="email" name="email" type="email" defaultValue={p.email ?? ""} maxLength={200} />
                  </Field>
                  <Field id="personKind" label="They are">
                    <Select id="personKind" name="kind" defaultValue={p.kind}>
                      {Object.entries(PERSON_KINDS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field id="interest" label="Interested in">
                    <Input id="interest" name="interest" defaultValue={p.interest ?? ""} maxLength={300} />
                  </Field>
                  <Field id="notes" label="Notes">
                    <Textarea id="notes" name="notes" rows={3} defaultValue={p.notes ?? ""} maxLength={1000} />
                  </Field>
                  <FormSubmitButton variant="outline" className="justify-self-start">
                    Save details
                  </FormSubmitButton>
                </ActionForm>
              </details>
              {lead || p.collected_by === profile.id ? (
                <ConfirmRemove label="Remove this person" action={removePerson} name="personId" value={p.id}>
                  Do this if they ask to be forgotten. Their name, contact details and every follow-up note go for good. The audit trail keeps only that someone was removed.
                </ConfirmRemove>
              ) : null}
            </Section>
          </>
        }
      />
    </>
  );
}
