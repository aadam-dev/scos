import { Target } from "lucide-react";
import { PlanBoard, type PlanItem } from "@/components/planning/plan-board";
import { moveMyTask } from "@/actions/planning";
import { ActionForm } from "@/components/ui/action-form";
import { ButtonLink, EmptyState, PageHeader, Section, WButton } from "@/components/workspace";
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
        <PlanBoard
          items={items as unknown as PlanItem[]}
          actions={(item) =>
            item.owner_id === profile.id && ["planned", "scheduled", "active", "completed"].includes(item.status) ? (
              <ActionForm action={moveMyTask} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="itemId" value={item.id} />
                {item.status === "completed" ? (
                  <WButton type="submit" name="to" value="active" variant="quiet" size="sm">Open again</WButton>
                ) : (
                  <>
                    <WButton type="submit" name="to" value="completed" size="sm">Mark done</WButton>
                    {item.status !== "active" ? <WButton type="submit" name="to" value="active" variant="quiet" size="sm">Start</WButton> : null}
                  </>
                )}
              </ActionForm>
            ) : null
          }
        />
      ) : (
        <Section title="All plans">
          <EmptyState icon={<Target />} title="No plans yet">Your chair or secretary adds plans here, and actions agreed in meetings arrive by themselves.</EmptyState>
        </Section>
      )}
    </>
  );
}
