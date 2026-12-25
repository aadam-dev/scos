import { addRosterInvite, revokeRosterInvite } from "@/actions/membership";
import { ManageMembers, type ManagedMember, type MembershipEvent } from "@/components/members/manage-members";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ButtonLink, PageHeader, Section, StatusChip, TwoColumn, type StatusTone } from "@/components/workspace";
import { getCommitteeRoster, getPendingMembershipRequests } from "@/lib/data";
import { plural } from "@/lib/dates";
import { requireAdminProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Members | SCOS" };

const INVITE: Record<string, { label: string; tone: StatusTone }> = {
  invited: { label: "Not signed in yet", tone: "warn" },
  claimed: { label: "Joined", tone: "pos" },
  revoked: { label: "Withdrawn", tone: "neutral" },
};

/** Request time, so the latest change can be pointed out. */
const requestTime = () => Date.now();

export default async function MembersPage({ searchParams }: PageProps<"/admin/members">) {
  const viewer = await requireAdminProfile();
  const [params, roster, requests, supabase] = await Promise.all([searchParams, getCommitteeRoster(), getPendingMembershipRequests(), createClient()]);
  const [{ data: everyone }, { data: events }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, email, role, position, platform_role, membership_status, status_reason, status_changed_at")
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
  const open = roster.filter((r) => r.status === "invited");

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
          <Section id="members" title="The committee" description="Open a name to change a role, or to suspend or remove someone. Their hours and past records always stay.">
            <ManageMembers
              members={members}
              events={(events ?? []) as MembershipEvent[]}
              viewerId={viewer.id}
              viewerIsOfficer={viewer.platform_role === "officer"}
              nameOf={(id) => (id ? (names.get(id) ?? "An IOU officer") : "SCOS")}
              now={requestTime()}
            />
          </Section>
        }
        side={
          <>
            <Section id="invite" title="Invite someone" description="They join as soon as they sign in with this address.">
              <form action={addRosterInvite} className="grid gap-4">
                <Field id="email" label="Gmail address">
                  <Input id="email" name="email" type="email" required placeholder="name@gmail.com" />
                </Field>
                <Field id="fullName" label="Name (optional)">
                  <Input id="fullName" name="fullName" />
                </Field>
                <Field id="suggestedRole" label="Joins as">
                  <Select id="suggestedRole" name="suggestedRole" defaultValue="member">
                    <option value="member">Member</option>
                    <option value="secretary">Secretary</option>
                    <option value="chair">Chair</option>
                  </Select>
                </Field>
                <FormSubmitButton pendingLabel="Saving..." className="justify-self-start">Add to the list</FormSubmitButton>
              </form>
            </Section>
            <Section id="roster" title="Invited" description={open.length ? `${open.length} still to sign in` : "Everyone invited has joined"}>
              {roster.length ? (
                <ul role="list" className="grid divide-y divide-line">
                  {roster.map((r) => (
                    <li key={r.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                      <div className="grid min-w-0 flex-1">
                        <span className="truncate text-sm font-medium">{r.full_name ?? r.email}</span>
                        {r.full_name ? <span className="truncate text-xs text-ink-3">{r.email}</span> : null}
                      </div>
                      <StatusChip label={INVITE[r.status]?.label ?? r.status} tone={INVITE[r.status]?.tone ?? "neutral"} />
                      {r.status === "invited" ? (
                        <form action={revokeRosterInvite}>
                          <input type="hidden" name="rosterId" value={r.id} />
                          <FormSubmitButton size="sm" variant="ghost" pendingLabel="..." aria-label={`Withdraw the invitation for ${r.full_name ?? r.email}`}>
                            Withdraw
                          </FormSubmitButton>
                        </form>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[0.8125rem] text-ink-3">Nobody has been invited yet.</p>
              )}
            </Section>
          </>
        }
      />
    </>
  );
}
