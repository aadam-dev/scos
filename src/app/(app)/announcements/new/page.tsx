import { Composer } from "@/components/announcements/composer";
import { ButtonLink, PageHeader } from "@/components/workspace";
import { audienceSizes } from "@/lib/announcement-data";
import { requireAdminProfile } from "@/lib/profile";

export const metadata = { title: "Write to the committee | SCOS" };

export default async function NewAnnouncementPage() {
  const profile = await requireAdminProfile();
  const sizes = await audienceSizes(profile.id);
  const ours = sizes.committees.find((c) => c.id === profile.committee_id)?.people ?? 0;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Write to the committee" description="Every active member is told, on SCOS and on their phone if they switched that on." actions={<ButtonLink href="/announcements" variant="quiet">Cancel</ButtonLink>} />
      <Composer scope="committee" sizes={{ everyone: ours, leads: 0, committees: [] }} today={new Date().toISOString().slice(0, 10)} />
    </div>
  );
}
