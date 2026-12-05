"use client";

import { setLocale } from "@/actions/locale";
import type { Locale } from "@/lib/i18n/messages";
import { Button } from "@/components/ui/button";

const OPTIONS: { value: Locale; label: string }[] = [
  { value: "en", label: "EN" },
  { value: "fr", label: "FR" },
  { value: "ar", label: "ع" },
];

export function LocaleSwitcher({ current }: { current: Locale }) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Language">
      {OPTIONS.map((opt) => (
        <Button
          key={opt.value}
          type="button"
          size="sm"
          variant={current === opt.value ? "default" : "ghost"}
          className="h-7 min-w-8 px-2 text-xs"
          onClick={() => void setLocale(opt.value)}
        >
          {opt.label}
        </Button>
      ))}
    </div>
  );
}
