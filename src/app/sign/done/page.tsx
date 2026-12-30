import type { Metadata } from "next";
import { SignShell } from "@/components/service-forms/sign-shell";

export const metadata: Metadata = { title: "Thank you | SCOS", robots: { index: false, follow: false } };

export default async function SignedPage({ searchParams }: PageProps<"/sign/done">) {
  const signed = Boolean((await searchParams).signed);
  return (
    <SignShell>
      <h1 className="pt-[12vh] text-[1.875rem] leading-tight tracking-[-0.03em] text-ink sm:text-[2.25rem]">{signed ? "Signed. Thank you" : "Sent back"}</h1>
      <p className="mt-3 max-w-[52ch] text-ink-2">{signed ? "The student has been told and can now send the form to their university. Your link no longer works, so nobody can use it again." : "The student has been told what to change. If they send it again, you'll get a new email."}</p>
    </SignShell>
  );
}
