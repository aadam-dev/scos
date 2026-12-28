import { UserPlus } from "lucide-react";
import { reviewMembershipRequest } from "@/actions/membership";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { EmptyState } from "@/components/workspace";

export interface JoinRequest {
  id: string;
  full_name: string;
  email: string;
  message: string;
  positions: string[];
}

/** People who asked to join, each with their note and the two answers. */
export function JoinRequests({ requests }: { requests: JoinRequest[] }) {
  if (!requests.length)
    return (
      <EmptyState icon={<UserPlus />} title="Nobody is waiting">
        When someone asks to join from the sign-in page, their note shows here.
      </EmptyState>
    );
  return (
    <ul role="list" className="grid divide-y divide-line">
      {requests.map((r) => (
        <li key={r.id} className="grid gap-3 py-4 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-6">
          <div className="grid gap-1">
            <p className="font-medium">{r.full_name}</p>
            <p className="text-xs text-ink-3">{r.email}</p>
            <p className="mt-1 max-w-[65ch] whitespace-pre-wrap text-[0.875rem] text-ink-2">{r.message}</p>
            {r.positions.length ? <p className="mt-1 text-[0.8125rem] text-ink-3">Would like: {r.positions.join(" or ")}</p> : null}
          </div>
          <div className="flex gap-2">
            {(["approved", "rejected"] as const).map((decision) => (
              <form key={decision} action={reviewMembershipRequest}>
                <input type="hidden" name="requestId" value={r.id} />
                <input type="hidden" name="decision" value={decision} />
                <FormSubmitButton size="sm" variant={decision === "approved" ? "default" : "outline"} pendingLabel="Saving..." aria-label={`${decision === "approved" ? "Accept" : "Decline"} ${r.full_name}`}>
                  {decision === "approved" ? "Accept" : "Decline"}
                </FormSubmitButton>
              </form>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}
