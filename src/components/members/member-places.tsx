import { ChevronDown } from "lucide-react";
import { saveMemberPlace, withdrawMemberPlace } from "@/actions/membership";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { StatusChip, WButton } from "@/components/workspace";
import { POSITION_KEYS, POSITION_LABEL } from "@/lib/positions";
import type { CommitteePosition, CommitteeRole } from "@/lib/types";

export interface MemberPlace {
  id: string;
  email: string | null;
  full_name: string | null;
  suggested_role: CommitteeRole;
  position: CommitteePosition;
}

const ROLE: Record<CommitteeRole, string> = { member: "Member", secretary: "Secretary", chair: "Chair" };
const titleOf = (p: MemberPlace) => [p.suggested_role !== "member" ? ROLE[p.suggested_role] : null, p.position !== "none" ? POSITION_LABEL[p.position] : null].filter(Boolean).join(", ") || "Member";

/** Someone's details before they join: used to add a person and to change them. */
export function PlaceForm({ place, mayNameChair }: { place?: MemberPlace; mayNameChair: boolean }) {
  const id = (n: string) => `${n}-${place?.id ?? "new"}`;
  return (
    <ActionForm action={saveMemberPlace} className="grid gap-4">
      {place ? <input type="hidden" name="placeId" value={place.id} /> : null}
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
export function MemberPlaces({ places, mayNameChair }: { places: MemberPlace[]; mayNameChair: boolean }) {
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
                  <span className="truncate text-[0.8125rem] text-ink-3">{titleOf(p)}{p.email && p.full_name ? ` · ${p.email}` : ""}</span>
                </span>
                <StatusChip label={p.email ? "Can sign in" : "Needs an email"} tone={p.email ? "neutral" : "warn"} />
                <ChevronDown aria-hidden className="size-4 shrink-0 text-ink-3 transition-transform duration-150 group-open:rotate-180" />
              </summary>
              <div className="grid gap-4 pt-3 pb-4">
                <PlaceForm place={p} mayNameChair={mayNameChair} />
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
