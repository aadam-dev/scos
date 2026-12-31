import { ChevronDown } from "lucide-react";
import { emailInvitations, saveMemberPlace, withdrawMemberPlace } from "@/actions/membership";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { StatusChip, WButton } from "@/components/workspace";
import { shortDate } from "@/lib/dates";
import { placeTitle } from "@/lib/invitation";
import { POSITION_KEYS, POSITION_LABEL } from "@/lib/positions";
import type { CommitteePosition, CommitteeRole } from "@/lib/types";

export interface MemberPlace {
  id: string;
  email: string | null;
  full_name: string | null;
  suggested_role: CommitteeRole;
  position: CommitteePosition;
  emailed_at: string | null;
}

const ROLE: Record<CommitteeRole, string> = { member: "Member", secretary: "Secretary", chair: "Chair" };

/** Everyone with an email who hasn't been written to yet, in one press. */
export function InviteAll({ places }: { places: MemberPlace[] }) {
  const due = places.filter((p) => p.email && !p.emailed_at).slice(0, 50);
  if (!due.length) return null;
  return (
    <ActionForm action={emailInvitations}>
      {due.map((p) => <input key={p.id} type="hidden" name="placeId" value={p.id} />)}
      <FormSubmitButton size="sm" pendingLabel="Sending...">{due.length === 1 ? "Email 1 invitation" : `Email ${due.length} invitations`}</FormSubmitButton>
    </ActionForm>
  );
}

/** Someone's details before they join: used to add a person and to change them. */
export function PlaceForm({ place, mayNameChair, committeeId }: { place?: MemberPlace; mayNameChair: boolean; committeeId?: string }) {
  const id = (n: string) => `${n}-${place?.id ?? "new"}`;
  return (
    <ActionForm action={saveMemberPlace} className="grid gap-4">
      {place ? <input type="hidden" name="placeId" value={place.id} /> : null}
      {committeeId ? <input type="hidden" name="committeeId" value={committeeId} /> : null}
      <Field id={id("name")} label="Name"><Input id={id("name")} name="fullName" maxLength={120} required={!place?.email} defaultValue={place?.full_name ?? ""} autoComplete="off" /></Field>
      <Field id={id("email")} label="Google email (optional)" hint="You can add it later. They join when they sign in with this address."><Input id={id("email")} name="email" type="email" maxLength={254} defaultValue={place?.email ?? ""} placeholder="name@gmail.com" autoComplete="off" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={id("role")} label="Role">
          <Select id={id("role")} name="role" defaultValue={place?.suggested_role ?? "member"}>{(Object.keys(ROLE) as CommitteeRole[]).filter((r) => r !== "chair" || mayNameChair).map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}</Select>
        </Field>
        <Field id={id("position")} label="Position">
          <Select id={id("position")} name="position" defaultValue={place?.position ?? "none"}>{POSITION_KEYS.map((p) => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}</Select>
        </Field>
      </div>
      <WButton type="submit" variant={place ? "secondary" : "primary"} className="justify-self-start">{place ? "Save" : "Add to the list"}</WButton>
    </ActionForm>
  );
}

/** People the committee expects, until they sign in for the first time. */
export function MemberPlaces({ places, mayNameChair, committeeId }: { places: MemberPlace[]; mayNameChair: boolean; committeeId?: string }) {
  return (
    <ul role="list" className="soft-rows grid">
      {places.map((p) => {
        const name = p.full_name ?? p.email ?? "";
        return (
          <li key={p.id}>
            <details className="group rounded-[12px] px-2 open:bg-surface-2/60">
              <summary className="-mx-2 flex cursor-pointer list-none items-center gap-2.5 rounded-[12px] px-2 py-2.5 hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
                <span className="grid min-w-0 flex-1">
                  <span className="truncate text-[0.9375rem] font-medium">{name}</span>
                  <span className="truncate text-[0.8125rem] text-ink-3">{placeTitle(p.suggested_role, p.position)}{p.email && p.full_name ? ` · ${p.email}` : ""}</span>
                </span>
                <StatusChip label={!p.email ? "Needs an email" : p.emailed_at ? `Invited ${shortDate(p.emailed_at)}` : "Not invited yet"} tone={!p.email ? "warn" : p.emailed_at ? "pos" : "neutral"} />
                <ChevronDown aria-hidden className="size-4 shrink-0 text-ink-3 transition-transform duration-150 group-open:rotate-180" />
              </summary>
              <div className="grid gap-4 pt-3 pb-4">
                {p.email ? (
                  <ActionForm action={emailInvitations} className="grid gap-2 border-b border-line pb-4">
                    <input type="hidden" name="placeId" value={p.id} />
                    <p className="text-[0.8125rem] text-ink-2">{p.emailed_at ? `Invited on ${shortDate(p.emailed_at)}. They haven't signed in yet.` : `They join as ${placeTitle(p.suggested_role, p.position)} when they sign in with ${p.email}.`}</p>
                    <FormSubmitButton size="sm" variant={p.emailed_at ? "secondary" : "default"} pendingLabel="Sending..." aria-label={`${p.emailed_at ? "Send the invitation again to" : "Email an invitation to"} ${name}`} className="justify-self-start">{p.emailed_at ? "Send it again" : "Email the invitation"}</FormSubmitButton>
                  </ActionForm>
                ) : null}
                <PlaceForm place={p} mayNameChair={mayNameChair} committeeId={committeeId} />
                <ActionForm action={withdrawMemberPlace} className="border-t border-line pt-3">
                  <input type="hidden" name="placeId" value={p.id} />
                  <WButton type="submit" size="sm" variant="quiet" aria-label={`Take ${name} off the list`}>Take off the list</WButton>
                </ActionForm>
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
