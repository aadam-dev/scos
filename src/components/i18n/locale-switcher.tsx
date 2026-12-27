"use client";

import { setLocale } from "@/actions/locale";
import type { Locale } from "@/lib/i18n/messages";
import { cn } from "@/lib/utils";

const OPTIONS: { value: Locale; label: string; name: string }[] = [
  { value: "en", label: "EN", name: "English" },
  { value: "fr", label: "FR", name: "Français" },
  { value: "ar", label: "ع", name: "العربية" },
];

export function LocaleSwitcher({ current }: { current: Locale }) {
  return (
    <div className="inline-flex w-fit rounded-full bg-surface-2 p-0.5" role="group" aria-label="Language">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          lang={o.value}
          aria-label={o.name}
          title={o.name}
          aria-pressed={current === o.value}
          onClick={() => void setLocale(o.value)}
          className={cn("press h-7 min-w-8 cursor-pointer rounded-full px-2 text-xs font-medium", current === o.value ? "bg-surface text-ink shadow-card" : "text-ink-3 hover:text-ink")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
