import { BellRing } from "lucide-react";
import { remindAnnouncement } from "@/actions/announcements";
import { ActionForm } from "@/components/ui/action-form";
import { WButton } from "@/components/workspace";

/** Reminds only the people still to act, and nobody more than once in 12 hours. */
export function Remind({ id, committee, label, name, quiet = false }: { id: string; committee?: string | null; label: string; name?: string; quiet?: boolean }) {
  return (
    <ActionForm action={remindAnnouncement}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="committee" value={committee ?? ""} />
      <WButton type="submit" size={quiet ? "sm" : "md"} variant={quiet ? "secondary" : "primary"} aria-label={name}>{quiet ? null : <BellRing aria-hidden />} {label}</WButton>
    </ActionForm>
  );
}
