import { ASSET_KIND, AssetList } from "@/components/archive/asset-list";
import { PageHeader } from "@/components/workspace";
import { requireProfile } from "@/lib/profile";

export const metadata = { title: "Archive | SCOS" };

export default async function ArchivePage({ searchParams }: PageProps<"/archive">) {
  await requireProfile();
  const { category } = await searchParams;
  return (
    <>
      <PageHeader title="Archive" description="Past projects, templates and photos, so nobody has to start from nothing." />
      <AssetList base="/archive" kind={typeof category === "string" && category in ASSET_KIND ? category : undefined} />
    </>
  );
}
