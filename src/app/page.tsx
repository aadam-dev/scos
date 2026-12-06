import { redirect } from "next/navigation";
import { getCurrentProfile, isActiveMember } from "@/lib/profile";
import { HomeStage } from "@/components/marketing/home-stage";
import { MarketingHeader } from "@/components/layout/marketing-header";
import { MarketingFooter } from "@/components/layout/marketing-footer";

export const metadata = {
  title: "SCOS — Student Committee Operating System",
  description:
    "Meetings, service hours, events, and Awareness Month for IOU Student Committees.",
};

export default async function RootPage() {
  const profile = await getCurrentProfile();
  if (profile && isActiveMember(profile)) redirect("/dashboard");

  return (
    <div className="min-h-screen bg-bg text-ink">
      <MarketingHeader />
      <main>
        <HomeStage />
      </main>
      <MarketingFooter />
    </div>
  );
}
