import { SafeForm } from "@/components/ui/safe-form";
import { updateOnboardingProfile } from "@/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Section } from "@/components/workspace";
import { PROGRAMMES, programmeHours } from "@/content/hours-guide";
import { getCurrentProfile } from "@/lib/profile";

export const metadata = { title: "Your details | SCOS" };

const today = () => new Date().toISOString().slice(0, 10);

export default async function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  const [profile, { message }] = await Promise.all([getCurrentProfile(), searchParams]);
  const officer = profile?.platform_role === "officer";
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title="Tell us about you" description={officer ? "Use the name committees know you by. It goes in the audit trail beside what you decide." : "Your name and joining date are printed on your service reports. The rest helps your committee."} />
      {typeof message === "string" ? <Alert variant="warning" className="mt-4">{message}</Alert> : null}
      <Section id="details" title="Your details">
        <SafeForm action={updateOnboardingProfile} className="grid gap-5 sm:grid-cols-2">
          <Field id="fullName" label="Full name" hint="As it should appear on certificates. After this, your chair or secretary corrects it." className="sm:col-span-2"><Input id="fullName" name="fullName" autoComplete="name" defaultValue={profile?.full_name ?? ""} required /></Field>
          <Field id="joinedDate" label={officer ? "When you became an officer" : "When you joined the committee"}><Input id="joinedDate" name="joinedDate" type="date" defaultValue={profile?.joined_date ?? today()} required /></Field>
          <Field id="phone" label="Phone or WhatsApp"><Input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="+233" /></Field>
          <Field id="location" label="Where you live"><Input id="location" name="location" placeholder="Accra, Ghana" /></Field>
          {officer ? null : (
            <>
              <Field id="programType" label="What you study" hint="Sets the community service hours you are working towards.">
                <Select id="programType" name="programType" defaultValue={programmeHours(profile?.program_type) ? profile!.program_type! : ""}>
                  <option value="">Not an IOU student, or something else</option>
                  {PROGRAMMES.map((p) => <option key={p.name} value={p.name}>{p.name}, {p.hours} hours</option>)}
                </Select>
              </Field>
              <Field id="preferredPositions" label="How you'd like to help" hint="Up to two, with a comma between."><Input id="preferredPositions" name="preferredPositions" placeholder="Events, outreach" defaultValue={profile?.preferred_positions?.join(", ") ?? ""} /></Field>
            </>
          )}
          <Field id="bio" label="A line about you" className="sm:col-span-2"><Textarea id="bio" name="bio" rows={3} defaultValue={profile?.bio ?? ""} /></Field>
          <FormSubmitButton pendingLabel="Saving..." className="justify-self-start">Save and continue</FormSubmitButton>
        </SafeForm>
      </Section>
    </div>
  );
}
