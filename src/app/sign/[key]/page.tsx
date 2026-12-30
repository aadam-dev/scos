import type { Metadata } from "next";
import { decideOutsideForm } from "@/actions/service-forms";
import { Evaluation } from "@/components/service-forms/evaluation";
import { FormFacts } from "@/components/service-forms/form-facts";
import { SignShell } from "@/components/service-forms/sign-shell";
import { PageHeader, Section } from "@/components/workspace";
import { hashLink, isLinkKey } from "@/lib/awareness/judge-link";
import { exactHours, FORM_COLUMNS, type ServiceForm } from "@/lib/service-form";
import { allowRequest, clientIp } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

// A private link: never in a search engine, and never passed on in an address.
export const metadata: Metadata = { title: "Sign a community service form | SCOS", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function SignPage({ params }: PageProps<"/sign/[key]">) {
  const { key } = await params;
  let form: ServiceForm | null = null;
  if (isLinkKey(key) && (await allowRequest(`sign:open:${await clientIp()}`, 60, 3600))) {
    const { data } = await createAdminClient().from("service_forms").select(FORM_COLUMNS).eq("link_hash", hashLink(key)).eq("kind", "outside").eq("status", "sent").gt("link_until", new Date().toISOString()).maybeSingle();
    form = data as unknown as ServiceForm | null;
  }
  if (!form)
    return <SignShell><h1 className="pt-[12vh] text-[1.875rem] leading-tight tracking-[-0.03em] text-ink">This link doesn&apos;t work</h1><p className="mt-3 max-w-[52ch] text-ink-2">The form may already be signed, or the link may have been replaced or run out. Ask the student to send it again from SCOS.</p></SignShell>;
  return (
    <SignShell>
      <PageHeader title={`Sign for ${form.student_name}`} description={`${form.student_name} says you supervised ${exactHours(form.minutes)} hours of their volunteer work. Check the details, grade the work and sign. Their university, International Open University, asks for this form.`} />
      <Section id="form" title="What the student wrote" description="If anything is wrong, send it back and say what to change."><FormFacts form={form} showId={false} /></Section>
      <Section id="sign" title="Grade and sign" description="Grade the performance of the student in each category."><Evaluation action={decideOutsideForm} hidden={{ key }} supervisorName={form.supervisor_name ?? ""} /></Section>
      <p className="mt-6 px-1 text-[0.8125rem] text-ink-3">Your name, email and signature go on the form and nowhere else. The student can download it, and their committee and the SC Officers can see it.</p>
    </SignShell>
  );
}
