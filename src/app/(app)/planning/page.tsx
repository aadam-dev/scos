import { Target } from "lucide-react";
import { PlanBoard, type PlanItem } from "@/components/planning/plan-board";
import { ButtonLink, EmptyState, PageHeader, Section } from "@/components/workspace";
import { getPlanningItems } from "@/lib/data";
import { requireProfile } from "@/lib/profile";
import { isCommitteeAdmin } from "@/lib/rbac";

export const metadata = { title: "Plans | SCOS" };

export default async function PlanningPage() {
  const [profile, items] = await Promise.all([requireProfile(), getPlanningItems()]);
  return (
    <>
      <PageHeader
        title="Plans"
        description="What the committee is working on, from first idea to done, and who is looking after it."
        actions={isCommitteeAdmin(profile.role) ? <ButtonLink href="/admin/planning">Manage plans</ButtonLink> : undefined}
      />
      {items.length ? (
        <PlanBoard items={items as unknown as PlanItem[]} />
      ) : (
        <Section title="Board">
          <EmptyState icon={<Target />} title="No plans yet">Your chair or secretary adds plans here, and actions agreed in meetings arrive by themselves.</EmptyState>
        </Section>
      )}
    </>
  );
}
