import { StageCard, type Claim } from "@/components/rewards/stage-card";
import { PageHeader } from "@/components/workspace";
import { requireProfile } from "@/lib/profile";
import type { Stage } from "@/lib/rewards";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "My rewards | SCOS" };

export default async function RewardsPage() {
  const profile = await requireProfile();
  const db = await createClient();
  const [progress, claims, places] = await Promise.all([
    db.rpc("reward_progress", { p_profile: profile.id }),
    db.from("reward_claims").select("id, reward, status, note").eq("profile_id", profile.id).order("claimed_at", { ascending: false }),
    db.rpc("reward_places"),
  ]);
  if (progress.error || claims.error || places.error) throw new Error("Your rewards could not be read.");
  const stages = progress.data as unknown as Stage[];
  return (
    <>
      <PageHeader title="My rewards" description="What IOU offers active committee members, and what is left for you to do. IOU grants the rewards, and its terms apply." />
      {(stages[1]?.facts.started ? [...stages].reverse() : stages).map((s) => <StageCard key={s.stage} stage={s} claims={claims.data as unknown as Claim[]} places={places.data as Record<string, number>} />)}
    </>
  );
}
