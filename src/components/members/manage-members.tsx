import { ChevronDown } from "lucide-react";
import { correctMember, setMemberRole, setMemberStatus } from "@/actions/membership";
import { ActionForm } from "@/components/ui/action-form";
import { StatusChip, WButton } from "@/components/workspace";
import { POSITION_LABEL as LABELS } from "@/lib/positions";

export type ManagedMember = {
  id: string;
  full_name: string;
  email: string;
  joined_date?: string | null;
  role: "chair" | "secretary" | "member";
  position: string | null;
  membership_status: "active" | "suspended" | "former" | "pending_review";
  status_reason: string | null;
  status_changed_at: string | null;
};

export type MembershipEvent = {
  id: string;
  profile_id: string;
  action: string;
  from_role: string | null;
  to_role: string | null;
  from_position: string | null;
  to_position: string | null;
  reason: string | null;
  actor_id: string | null;
  created_at: string;
};

const POSITION_LABEL: Record<string, string> = LABELS;
const ROLE_LABEL: Record<string, string> = { chair: "Chair", secretary: "Secretary", member: "Member" };
const EVENT_LABEL: Record<string, string> = {
  approved: "Joined (request approved)",
  rejected: "Request rejected",
  suspended: "Suspended",
  reinstated: "Reinstated",
  offboarded: "Removed from the committee",
  role_changed: "Role changed",
  transferred_out: "Transferred to another committee",
  transferred_in: "Transferred in",
};

const field = "rounded-control border border-border bg-surface px-2 py-1.5 text-[0.875rem] text-ink";
const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const roleText = (role: string | null, position: string | null) =>
  `${ROLE_LABEL[role ?? ""] ?? role ?? ""}${position && position !== "none" ? ` (${POSITION_LABEL[position] ?? position})` : ""}`;

/** Roles, suspension, removal and reinstatement for one committee, with each person's history. */
export function ManageMembers({
  members,
  events,
  viewerId,
  viewerIsOfficer,
  viewerIsChair,
  nameOf,
  now,
}: {
  members: ManagedMember[];
  events: MembershipEvent[];
  viewerId: string;
  viewerIsOfficer: boolean;
  viewerIsChair: boolean;
  nameOf: (id: string | null) => string;
  /** Request time, so the most recent change can be pointed out. */
  now: number;
}) {
  const groups: { title: string; list: ManagedMember[] }[] = [
    { title: "Active", list: members.filter((m) => m.membership_status === "active") },
    { title: "Suspended", list: members.filter((m) => m.membership_status === "suspended") },
    { title: "Former members", list: members.filter((m) => m.membership_status === "former") },
  ];
  return (
    <div className="grid gap-4">
      {groups.map((g) =>
        g.list.length ? (
          <div key={g.title}>
            <h3 className="mb-2 text-[0.8125rem] font-medium uppercase tracking-wide text-ink-3">
              {g.title} ({g.list.length})
            </h3>
            <ul className="soft-rows grid">
              {g.list.map((m) => {
                const self = m.id === viewerId;
                const protectedChair = m.role === "chair" && !viewerIsOfficer;
                const history = events.filter((e) => e.profile_id === m.id);
                const latest = history[0];
                const justChanged = latest && now - Date.parse(latest.created_at) < 60_000 ? latest : null;
                return (
                  <li key={m.id} className="relative">
                    <details open={Boolean(justChanged)} className="group rounded-[12px] px-2 open:bg-surface-2/60">
                      <summary className="-mx-2 flex cursor-pointer list-none items-center gap-2.5 rounded-[12px] px-2 py-2.5 hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
                        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-medium text-brand-strong">{m.full_name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("")}</span>
                        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
                          <span className="text-[0.9375rem] font-medium text-ink">{m.full_name}</span>
                        <span className="text-[0.8125rem] text-ink-3">{roleText(m.role, m.position)}</span>
                        {m.membership_status === "suspended" ? <StatusChip label="Suspended" tone="warn" /> : null}
                        {m.membership_status === "former" ? <StatusChip label="Former member" tone="neutral" /> : null}
                        {self ? <span className="text-[0.75rem] text-ink-3">(you)</span> : null}
                        </span>
                        <ChevronDown aria-hidden className="size-4 shrink-0 text-ink-3 transition-transform duration-150 group-open:rotate-180" />
                      </summary>
                      <div className="grid gap-3 pt-2 pb-4 text-[0.875rem]">
                        {justChanged ? (
                          <p role="status" className="rounded-control bg-surface-2 px-2 py-1.5 text-ink">
                            {EVENT_LABEL[justChanged.action] ?? "Changed"} just now.
                          </p>
                        ) : null}
                        <p className="text-ink-3">{m.email}</p>
                        {m.status_reason && m.membership_status !== "active" ? (
                          <p className="text-ink-2">
                            Reason: {m.status_reason}
                            {m.status_changed_at ? ` (${when(m.status_changed_at)})` : ""}
                          </p>
                        ) : null}

                        {m.membership_status === "active" && (m.role !== "chair" || viewerIsChair || viewerIsOfficer) ? (
                          <ActionForm action={setMemberRole} className="flex flex-wrap items-end gap-2">
                            <input type="hidden" name="memberId" value={m.id} />
                            <label className="grid gap-1">
                              <span className="text-[0.75rem] text-ink-3">Role</span>
                              <select name="role" defaultValue={m.role} className={field} aria-label={`Role for ${m.full_name}`}>
                                <option value="member">Member</option>
                                <option value="secretary">Secretary</option>
                                {viewerIsChair || viewerIsOfficer ? <option value="chair">{m.role !== "chair" && members.some((x) => x.role === "chair" && x.membership_status === "active") ? "Chair, beside the current one" : "Chair"}</option> : null}
                              </select>
                            </label>
                            <label className="grid gap-1">
                              <span className="text-[0.75rem] text-ink-3">Position</span>
                              <select name="position" defaultValue={m.position ?? "none"} className={field} aria-label={`Position for ${m.full_name}`}>
                                {Object.entries(POSITION_LABEL).map(([v, l]) => (
                                  <option key={v} value={v}>
                                    {l}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <WButton type="submit" size="sm" variant="secondary">
                              Save role
                            </WButton>
                          </ActionForm>
                        ) : null}

                        {m.membership_status === "active" && (!self || viewerIsOfficer) ? (
                          <ActionForm action={correctMember} className="flex flex-wrap items-end gap-2">
                            <input type="hidden" name="memberId" value={m.id} />
                            <label className="grid gap-1">
                              <span className="text-[0.75rem] text-ink-3">Name on certificates</span>
                              <input name="fullName" required minLength={2} maxLength={120} defaultValue={m.full_name} className={field} aria-label={`Name on certificates for ${m.full_name}`} />
                            </label>
                            <label className="grid gap-1">
                              <span className="text-[0.75rem] text-ink-3">Joined on</span>
                              <input name="joinedDate" type="date" required defaultValue={m.joined_date ?? ""} className={field} aria-label={`Date ${m.full_name} joined`} />
                            </label>
                            <WButton type="submit" size="sm" variant="secondary">
                              Correct details
                            </WButton>
                          </ActionForm>
                        ) : null}

                        {self ? (
                          <p className="text-ink-3">You can&apos;t suspend or remove yourself. To step down as chair, name the next one under Handover.</p>
                        ) : protectedChair ? (
                          <p className="text-ink-3">Only an IOU officer can suspend or remove the chair.</p>
                        ) : (
                          <div className="flex flex-wrap gap-3">
                            {m.membership_status === "active" ? (
                              <ActionForm action={setMemberStatus} className="flex flex-wrap items-end gap-2">
                                <input type="hidden" name="memberId" value={m.id} />
                                <input type="hidden" name="status" value="suspended" />
                                <input
                                  name="reason"
                                  required
                                  minLength={3}
                                  maxLength={500}
                                  placeholder="Reason for suspending"
                                  aria-label={`Reason for suspending ${m.full_name}`}
                                  className={field}
                                />
                                <WButton type="submit" size="sm" variant="secondary">
                                  Suspend
                                </WButton>
                              </ActionForm>
                            ) : null}
                            {m.membership_status === "active" || m.membership_status === "suspended" ? (
                              <ActionForm action={setMemberStatus} className="flex flex-wrap items-end gap-2">
                                <input type="hidden" name="memberId" value={m.id} />
                                <input type="hidden" name="status" value="former" />
                                <input
                                  name="reason"
                                  required
                                  minLength={3}
                                  maxLength={500}
                                  placeholder="Reason, e.g. graduated"
                                  aria-label={`Reason for removing ${m.full_name}`}
                                  className={field}
                                />
                                <WButton type="submit" size="sm" variant="danger">
                                  Remove from committee
                                </WButton>
                              </ActionForm>
                            ) : null}
                            {m.membership_status === "suspended" || m.membership_status === "former" ? (
                              <ActionForm action={setMemberStatus}>
                                <input type="hidden" name="memberId" value={m.id} />
                                <input type="hidden" name="status" value="active" />
                                <WButton type="submit" size="sm">
                                  Reinstate
                                </WButton>
                              </ActionForm>
                            ) : null}
                          </div>
                        )}

                        {history.length ? (
                          <ol className="grid gap-1 border-t border-border pt-2 text-[0.8125rem]">
                            {history.map((e) => (
                              <li key={e.id} className="text-ink-2">
                                <span className="text-ink-3">{when(e.created_at)}</span> {EVENT_LABEL[e.action] ?? e.action}
                                {e.action === "role_changed" ? `: ${roleText(e.from_role, e.from_position)} → ${roleText(e.to_role, e.to_position)}` : ""}
                                {e.reason ? ` · “${e.reason}”` : ""} <span className="text-ink-3">by {nameOf(e.actor_id)}</span>
                              </li>
                            ))}
                          </ol>
                        ) : null}
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null,
      )}
    </div>
  );
}
