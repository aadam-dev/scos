import { QrTool, type SavedLink } from "@/components/qr/qr-tool";
import { PageHeader } from "@/components/workspace";
import { requireProfile } from "@/lib/profile";
import { isCommitteeAdmin } from "@/lib/rbac";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "QR codes | SCOS" };

export default async function QrPage() {
  const profile = await requireProfile();
  const { data, error } = await (await createClient()).from("saved_links").select("id, title, url, owner_id").order("created_at");
  if (error) throw new Error("The saved links could not be read.");
  return (
    <>
      <PageHeader title="QR codes" description="Turn a link into a code for a flyer, a poster or a slide." />
      <QrTool links={(data ?? []) as SavedLink[]} admin={isCommitteeAdmin(profile.role)} viewerId={profile.id} />
    </>
  );
}
