import { updateOnboardingProfile } from "@/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Section } from "@/components/workspace";
import { getCurrentProfile } from "@/lib/profile";

export const metadata = { title: "Your details | SCOS" };

const today = () => new Date().toISOString().slice(0, 10);

export default async function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  const [profile, { message }] = await Promise.all([getCurrentProfile(), searchParams]);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title="Tell us about you" description="Your name and joining date are printed on your service reports. The rest helps your committee." />
      {typeof message === "string" ? <Alert variant="warning" className="mt-4">{message}</Alert> : null}
      <Section id="details" title="Your details">
        <form action={updateOnboardingProfile} className="grid gap-5 sm:grid-cols-2">
          <Field id="fullName" label="Full name" className="sm:col-span-2"><Input id="fullName" name="fullName" autoComplete="name" defaultValue={profile?.full_name ?? ""} required /></Field>
          <Field id="joinedDate" label="When you joined the committee"><Input id="joinedDate" name="joinedDate" type="date" defaultValue={profile?.joined_date ?? today()} required /></Field>
          <Field id="phone" label="Phone or WhatsApp"><Input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="+233" /></Field>
          <Field id="location" label="Where you live"><Input id="location" name="location" placeholder="Accra, Ghana" /></Field>
          <Field id="programType" label="What you study"><Input id="programType" name="programType" placeholder="Degree, IAP, Masters" /></Field>
          <Field id="targetHours" label="Hours you are aiming for" hint="In total, for your programme."><Input id="targetHours" name="targetHours" type="number" inputMode="numeric" min={0} placeholder="216" /></Field>
          <Field id="preferredPositions" label="How you'd like to help" hint="Up to two, with a comma between."><Input id="preferredPositions" name="preferredPositions" placeholder="Events, outreach" /></Field>
          <Field id="bio" label="A line about you" className="sm:col-span-2"><Textarea id="bio" name="bio" rows={3} defaultValue={profile?.bio ?? ""} /></Field>
          <FormSubmitButton pendingLabel="Saving..." className="justify-self-start">Save and continue</FormSubmitButton>
        </form>
      </Section>
    </div>
  );
}
