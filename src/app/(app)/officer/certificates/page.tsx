import { CertificateList } from "@/components/certificates/certificate-list";
import { ButtonLink, PageHeader } from "@/components/workspace";
import { requireOfficerProfile } from "@/lib/officer";

export const metadata = { title: "Certificates | SCOS" };

export default async function OfficerCertificatesPage({ searchParams }: PageProps<"/officer/certificates">) {
  const [, { q }] = await Promise.all([requireOfficerProfile(), searchParams]);
  return (
    <>
      <PageHeader
        title="Certificates"
        description="Every certificate issued, in every committee. Withdraw one if it should no longer be relied on."
        actions={<ButtonLink href="/verify" variant="secondary">Check a code</ButtonLink>}
      />
      <CertificateList path="/officer/certificates" withCommittee q={typeof q === "string" ? q : undefined} />
    </>
  );
}
