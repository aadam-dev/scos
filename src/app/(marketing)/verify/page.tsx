import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CheckForm, CheckShell } from "@/components/certificates/check";
import { readCode, showCode } from "@/lib/certificate";

export const metadata: Metadata = {
  title: "Check a certificate | SCOS",
  description: "Confirm that a Student Committee certificate of service is real.",
};

export default async function VerifyPage({ searchParams }: PageProps<"/verify">) {
  const typed = (await searchParams).code;
  const code = readCode(typed);
  if (code) redirect(`/verify/${showCode(code)}`);
  const given = typeof typed === "string" ? typed.slice(0, 40) : "";
  return (
    <CheckShell>
      <h1 className="font-display text-[clamp(2.25rem,6vw,3.5rem)] leading-[1.05] text-balance text-ink">Check a certificate</h1>
      <p className="mt-5 max-w-[52ch] text-[1.0625rem] leading-relaxed text-ink-2">
        Every certificate of service and signed supervisor form from an IOU Student Committee carries a code. Enter it to see whose it is, what it says and whether it still stands.
      </p>
      <CheckForm given={given} problem={given ? "That isn't a full code. It has 12 letters and numbers, printed under the QR code." : undefined} className="mt-10" />
    </CheckShell>
  );
}
