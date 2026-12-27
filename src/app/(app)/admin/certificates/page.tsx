import { CertificateList } from "@/components/certificates/certificate-list";
import { ButtonLink, PageHeader } from "@/components/workspace";
import { requireAdminProfile } from "@/lib/profile";

export const metadata = { title: "Certificates | SCOS" };

export default async function CommitteeCertificatesPage({ searchParams }: PageProps<"/admin/certificates">) {
  const [, { q }] = await Promise.all([requireAdminProfile(), searchParams]);
  return (
    <>
      <PageHeader
        title="Certificates"
        description="Every certificate your members have been issued. Withdraw one if it should no longer be relied on."
        actions={<ButtonLink href="/verify" variant="secondary">Check a code</ButtonLink>}
      />
      <CertificateList path="/admin/certificates" q={typeof q === "string" ? q : undefined} />
    </>
  );
}
