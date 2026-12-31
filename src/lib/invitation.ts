import { POSITION_LABEL } from "@/lib/positions";
import type { CommitteePosition, CommitteeRole } from "@/lib/types";

const ROLE: Record<CommitteeRole, string> = { member: "Member", secretary: "Secretary", chair: "Chair" };

/** "Secretary", "Assistant treasurer" or "Member": what someone will be when they join. */
export const placeTitle = (role: CommitteeRole, position: CommitteePosition) =>
  [role !== "member" ? ROLE[role] : null, position !== "none" ? POSITION_LABEL[position] : null].filter(Boolean).join(", ") || "Member";

/** One line, whatever was typed: names go into the subject and the first lines of an email. */
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

export interface Invitation {
  name: string | null;
  email: string;
  title: string;
  committee: string;
  site: string;
}

/** Plain words, one thing to do, and the exact address to do it with: signing in with another one is what goes wrong. */
export function invitationEmail(i: Invitation) {
  const committee = oneLine(i.committee);
  return {
    subject: `Your place on SCOS: ${committee}`,
    text: `Assalaamu alaikum${i.name ? ` ${oneLine(i.name)}` : ""},

You have a place on the Student Committee Operating System (SCOS) with ${committee}, as ${i.title}.

SCOS is one place for the committee's meetings, service hours, events and Awareness Month work. Your role is already set up.

To join:
1. Open ${i.site}/login
2. Press "Continue with Google"
3. Choose this address: ${i.email}

You need to use that address, because it is the one your place is saved under. A short orientation then shows you what your role does.

To look around first, without signing in: ${i.site}/demo

If you weren't expecting this, you can ignore it. No account is made unless you sign in.

SCOS, for IOU Student Committees`,
  };
}
