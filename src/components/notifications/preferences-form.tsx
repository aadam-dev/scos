"use client";

import { useActionState } from "react";
import { Lock } from "lucide-react";
import { saveNotificationPreferences } from "@/actions/notifications";
import { buttonClass } from "@/components/workspace/button";
import { CATEGORY_LABELS, MANDATORY_CATEGORIES, NOTIFICATION_CATEGORIES } from "@/lib/notification-categories";
import { attempt } from "@/lib/attempt";
import type { ActionResult } from "@/lib/types";
import { cn } from "@/lib/utils";

type Prefs = Record<string, { inApp: boolean; email: "instant" | "daily" | "off" }>;

const EMAIL_CHOICES = [
  { value: "instant", label: "Right away" },
  { value: "daily", label: "Daily summary" },
  { value: "off", label: "No email" },
] as const;

/**
 * One row per area: in the app (on or off) and by email (right away, in the
 * 08:00 summary, or not at all). Decisions about your own record, Awareness
 * Month and account security cannot be switched off.
 */
export function PreferencesForm({ prefs }: { prefs: Prefs }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(
    async (_prev, formData) => attempt(() => saveNotificationPreferences(formData)),
    null,
  );

  return (
    <form action={action} className="grid gap-0">
      <div aria-hidden className="hidden grid-cols-[minmax(0,1fr)_6rem_18rem] gap-4 border-b border-line px-4 pb-2 text-xs text-ink-3 sm:grid">
        <span>Area</span>
        <span>In SCOS</span>
        <span>Email</span>
      </div>
      <ul role="list" className="divide-y divide-line">
        {NOTIFICATION_CATEGORIES.map((category) => {
          const meta = CATEGORY_LABELS[category];
          const mandatory = MANDATORY_CATEGORIES.includes(category);
          const current = prefs[category] ?? { inApp: true, email: "instant" };
          return (
            <li key={category} className="grid gap-3 px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_6rem_18rem] sm:items-center sm:gap-4">
              <div className="grid gap-0.5">
                <p className="flex flex-wrap items-center gap-1.5 font-medium text-ink">
                  {meta.label}
                  {mandatory ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[0.6875rem] font-normal text-ink-3">
                      <Lock className="size-3" aria-hidden /> Always on
                    </span>
                  ) : null}
                </p>
                <p className="text-[0.8125rem] text-ink-3">{meta.hint}</p>
              </div>
              <label className="inline-flex items-center gap-2 text-sm text-ink-2">
                <input
                  type="checkbox"
                  name={`${category}:in_app`}
                  defaultChecked={mandatory || current.inApp}
                  disabled={mandatory}
                  className="size-4 accent-[var(--brand)]"
                />
                <span>Show</span>
              </label>
              <fieldset className="grid gap-1">
                <legend className="sr-only">Email for {meta.label}</legend>
                <div className="inline-flex min-h-8 w-fit max-w-full flex-wrap items-center gap-0.5 rounded-[1rem] bg-surface-2 p-0.5">
                  {EMAIL_CHOICES.filter((c) => !(mandatory && c.value === "off")).map((choice) => (
                    <label key={choice.value} className="cursor-pointer">
                      <input
                        type="radio"
                        name={`${category}:email`}
                        value={choice.value}
                        defaultChecked={(mandatory && current.email === "off" ? "instant" : current.email) === choice.value}
                        className="peer sr-only"
                      />
                      <span
                        className={cn(
                          "inline-flex h-7 items-center whitespace-nowrap rounded-full px-2.5 text-[0.75rem] text-ink-2 transition-colors duration-150",
                          "peer-checked:bg-surface peer-checked:font-medium peer-checked:text-ink peer-checked:shadow-[0_1px_2px_oklch(0_0_0/0.08)]",
                          "peer-focus-visible:outline-2 peer-focus-visible:outline-[var(--focus)]",
                        )}
                      >
                        {choice.label}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 pt-3.5 pb-2">
        <button type="submit" disabled={pending} className={buttonClass("primary", "md")}>
          {pending ? "Saving…" : "Save notification settings"}
        </button>
        {state ? (
          <p role="status" className={cn("text-sm", state.ok ? "text-pos" : "text-neg")}>
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
