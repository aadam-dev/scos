import { SemesterPanel } from "@/components/semester/semester-panel";
import { ButtonLink, PageHeader } from "@/components/workspace";
import { requireAdminProfile } from "@/lib/profile";

export const metadata = { title: "Semester | SCOS" };

export default async function SemesterPage() {
  const profile = await requireAdminProfile();
  return (
    <>
      <PageHeader title="Semester" description="Close the semester when its work is done, then set the dates of the next one." actions={<ButtonLink href="/admin/handover" variant="secondary">Handover</ButtonLink>} />
      <SemesterPanel committeeId={profile.committee_id!} officer={profile.platform_role === "officer"} />
    </>
  );
}
