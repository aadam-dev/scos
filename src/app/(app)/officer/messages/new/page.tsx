import { redirect } from "next/navigation";
import { Composer } from "@/components/announcements/composer";
import { ButtonLink, PageHeader } from "@/components/workspace";
import { audienceSizes } from "@/lib/announcement-data";
import { requireOfficerProfile } from "@/lib/officer";

export const metadata = { title: "Write a message - Officer console" };

export default async function NewOfficerMessagePage() {
  const officer = await requireOfficerProfile();
  if (officer.platform_role !== "officer") redirect("/announcements/new");
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Write a message" description="Send it once, to every committee or the ones you choose." actions={<ButtonLink href="/officer/messages" variant="quiet">Cancel</ButtonLink>} />
      <Composer scope="global" sizes={await audienceSizes(officer.id)} today={new Date().toISOString().slice(0, 10)} />
    </div>
  );
}
