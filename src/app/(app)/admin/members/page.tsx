import { ManageMembers, type ManagedMember, type MembershipEvent } from "@/components/members/manage-members";
import { InviteAll, MemberPlaces, PlaceForm, type MemberPlace } from "@/components/members/member-places";
import { Alert } from "@/components/ui/alert";
import { ButtonLink, PageHeader, Section, TwoColumn } from "@/components/workspace";
import { getCommitteeRoster, getPendingMembershipRequests } from "@/lib/data";
import { plural } from "@/lib/dates";
import { requireAdminProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Members | SCOS" };

/** Request time, so the latest change can be pointed out. */
const requestTime = () => Date.now();

export default async function MembersPage({ searchParams }: PageProps<"/admin/members">) {
  const viewer = await requireAdminProfile();
  const [params, roster, requests, supabase] = await Promise.all([searchParams, getCommitteeRoster(), getPendingMembershipRequests(), createClient()]);
  const [{ data: everyone }, { data: events }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, email, role, position, platform_role, membership_status, joined_date, status_reason, status_changed_at")
      .eq("committee_id", viewer.committee_id)
      .in("membership_status", ["active", "suspended", "former"])
      .order("full_name"),
    supabase
      .from("membership_events")
      .select("id, profile_id, action, from_role, to_role, from_position, to_position, reason, actor_id, created_at")
      .eq("committee_id", viewer.committee_id)
      .order("created_at", { ascending: false })
      .limit(500),
  ]);
  // IOU officers oversee the committee; they are not on its team.
  const members = ((everyone ?? []) as (ManagedMember & { platform_role: string | null })[]).filter((m) => m.platform_role !== "officer");
  const names = new Map(members.map((m) => [m.id, m.full_name]));
  const places = roster as MemberPlace[];
  const needEmail = places.filter((p) => !p.email).length;

  return (
    <>
      <PageHeader
        title="Members"
        description="Who is on the committee, what they do, and who is still to join."
        actions={
          requests.length ? (
            <ButtonLink href="/admin/intake">{plural(requests.length, "join request")}</ButtonLink>
          ) : (
            <ButtonLink href="/admin/intake" variant="secondary">Join requests</ButtonLink>
          )
        }
      />
      {typeof params.message === "string" ? <Alert className="mt-4">{params.message}</Alert> : null}
      <TwoColumn
        main={
          <>
          <Section id="members" title="The committee" description="Open a name to change a role, or to suspend or remove someone. Their hours and past records always stay.">
            <ManageMembers
              members={members}
              events={(events ?? []) as MembershipEvent[]}
              viewerId={viewer.id}
              viewerIsOfficer={viewer.platform_role === "officer"}
              viewerIsChair={viewer.role === "chair"}
              nameOf={(id) => (id ? (names.get(id) ?? "An IOU officer") : "SCOS")}
              now={requestTime()}
            />
          </Section>
          {places.length ? (
            <Section id="roster" title="Still to join" description={`${plural(places.length, "person", "people")}${needEmail ? `, ${needEmail} still without an email` : ""}. Each has their role ready, and it is theirs when they sign in with Google.`} actions={<InviteAll places={places} />}>
              <MemberPlaces places={places} mayNameChair={viewer.role === "chair" || viewer.platform_role === "officer"} />
            </Section>
          ) : null}
          </>
        }
        side={
          <Section id="invite" title="Add someone" description="A name is enough to start. They join once their email is here and they sign in with it.">
            <PlaceForm mayNameChair={viewer.role === "chair" || viewer.platform_role === "officer"} />
          </Section>
        }
      />
    </>
  );
}
