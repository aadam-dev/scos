import { SafeForm } from "@/components/ui/safe-form";
import { Clock } from "lucide-react";
import { redirect } from "next/navigation";
import { signOut } from "@/actions/auth";
import { requestCommitteeMembership } from "@/actions/membership";
import { enterSandbox } from "@/actions/sandbox";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Section, StatusChip } from "@/components/workspace";
import { POSITIONS } from "@/content/hours-guide";
import { getActiveCommittees, getMyMembershipRequest } from "@/lib/data";
import { getAuthProfileState } from "@/lib/profile";

export const metadata = { title: "Join a committee | SCOS" };

function SignOut({ label }: { label: string }) {
  return (
    <SafeForm action={signOut}>
      <FormSubmitButton variant="outline" size="sm" pendingLabel="Signing out...">{label}</FormSubmitButton>
    </SafeForm>
  );
}

export default async function MembershipPage({ searchParams }: PageProps<"/membership">) {
  const [{ profile, user }, committees, request, { message }] = await Promise.all([getAuthProfileState(), getActiveCommittees(), getMyMembershipRequest(), searchParams]);
  if (!user) redirect("/login");
  if (profile?.membership_status === "active" && profile.committee_id) redirect("/");

  if (profile?.membership_status === "suspended" || profile?.membership_status === "former") {
    const suspended = profile.membership_status === "suspended";
    return (
      <div className="mx-auto w-full max-w-2xl">
        <PageHeader title={suspended ? "Your membership is paused" : "You have left this committee"} description="Your service hours and past records are kept." />
        <Section title="What this means">
          {profile.status_reason ? <p className="text-sm"><span className="text-ink-3">The reason given:</span> {profile.status_reason}</p> : null}
          <p className="max-w-[65ch] text-[0.875rem] text-ink-2">
            {suspended ? "You can't open committee records for now. Speak to your chair or your IOU officer about coming back." : "If this is a mistake, or you would like to join again, speak to your chair or your IOU officer."}
          </p>
          <SignOut label="Sign out" />
        </Section>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title="Join your committee" description={`You are signed in as ${profile?.email ?? user.email}.`} actions={<SignOut label="Use another account" />} />
      {typeof message === "string" ? <Alert className="mt-4">{message}</Alert> : null}
      <Section title="Look around first" description="Open a practice committee of your own. You can try member, chair, secretary, treasurer and officer views. Nothing there is a real Student Committee, and you can leave whenever you want.">
        <SafeForm action={enterSandbox}>
          <FormSubmitButton pendingLabel="Opening...">Explore the practice committee</FormSubmitButton>
        </SafeForm>
      </Section>
      {request ? (
        <Section title="Your request" actions={<StatusChip label={request.status === "pending" ? "Waiting" : request.status === "approved" ? "Accepted" : "Declined"} tone={request.status === "pending" ? "warn" : request.status === "approved" ? "pos" : "neutral"} />}>
          <p className="whitespace-pre-wrap text-[0.875rem] text-ink-2">{request.message}</p>
          {request.status === "pending" ? (
            <p className="flex items-center gap-2 text-[0.875rem] [&_svg]:size-4">
              <Clock aria-hidden /> {request.committee_name ?? "The committee"} is looking at it. You&apos;ll be told when they answer.
            </p>
          ) : (
            <p className="text-[0.875rem]">
              {request.committee_name ?? "The committee"} said no this time.{request.note ? <> They wrote: “{request.note}”</> : null}
            </p>
          )}
        </Section>
      ) : null}
      {request && request.status !== "rejected" ? null : (
        <Section title={request ? "Ask again, or choose another committee" : "Ask to join"} description="If your chair has already invited this address, sign in again and you are in.">
          <SafeForm action={requestCommitteeMembership} className="grid gap-5">
            <Field id="committeeId" label="Your committee">
              <Select id="committeeId" name="committeeId" required defaultValue="">
                <option value="" disabled>Choose a committee</option>
                {committees.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}{c.location ? `, ${c.location}` : ""}</option>
                ))}
              </Select>
            </Field>
            <Field id="message" label="A little about yourself" hint="Your studies, what you have done before, and anyone on the committee who knows you. At least 40 letters.">
              <Textarea id="message" name="message" rows={6} required minLength={40} maxLength={2000} />
            </Field>
            <fieldset className="grid gap-3 sm:grid-cols-2">
              <legend className="mb-1.5 text-[0.8125rem] font-medium text-ink-2">Two positions you&apos;d be comfortable with</legend>
              {["First choice", "Second choice"].map((label, i) => (
                <Select key={label} name="positions" required defaultValue="" aria-label={label} id={`position-${i}`}>
                  <option value="" disabled>{label}</option>
                  {POSITIONS.map((p) => <option key={p}>{p}</option>)}
                </Select>
              ))}
            </fieldset>
            <FormSubmitButton pendingLabel="Sending..." className="justify-self-start">Send request</FormSubmitButton>
          </SafeForm>
        </Section>
      )}
    </div>
  );
}
