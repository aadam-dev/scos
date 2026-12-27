"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useLayoutEffect, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

/** Light unless someone chooses otherwise. Kept on the device: a phone at night and a projector want different things. */
type Theme = "light" | "dark" | "auto";
const KEY = "scos:theme";
const EVENT = "scos:theme";
const DARK = "(prefers-color-scheme: dark)";

function read(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    return v === "dark" || v === "auto" ? v : "light";
  } catch {
    return "light";
  }
}
const apply = () => document.documentElement.classList.toggle("dark", read() === "dark" || (read() === "auto" && matchMedia(DARK).matches));
const lighten = () => document.documentElement.classList.remove("dark");

const SCRIPT = `try{var t=localStorage.getItem("${KEY}");if(t==="dark"||(t==="auto"&&matchMedia("${DARK}").matches))document.documentElement.classList.add("dark")}catch(e){}`;

/** Sets the theme before the first paint, and takes it off again on the way out to the public site. */
export function WorkspaceTheme() {
  useLayoutEffect(() => {
    apply();
    const media = matchMedia(DARK);
    media.addEventListener("change", apply);
    window.addEventListener(EVENT, apply);
    window.addEventListener("storage", apply);
    // Paper is always light.
    window.addEventListener("beforeprint", lighten);
    window.addEventListener("afterprint", apply);
    return () => {
      media.removeEventListener("change", apply);
      window.removeEventListener(EVENT, apply);
      window.removeEventListener("storage", apply);
      window.removeEventListener("beforeprint", lighten);
      window.removeEventListener("afterprint", apply);
      lighten();
    };
  }, []);
  return <script type={typeof window === "undefined" ? "text/javascript" : "text/plain"} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

const OPTIONS = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "auto", label: "Same as this device", Icon: Monitor },
] as const;

export function ThemeSwitcher() {
  const theme = useSyncExternalStore(subscribe, read, () => "light" as Theme);
  function choose(next: Theme) {
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* storage unavailable: nothing to keep it in */
    }
    window.dispatchEvent(new Event(EVENT));
  }
  return (
    <div role="group" aria-label="Appearance" className="inline-flex w-fit rounded-full bg-surface-2 p-0.5">
      {OPTIONS.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={theme === value}
          aria-label={label}
          title={label}
          onClick={() => choose(value)}
          className={cn("press grid h-7 w-8 cursor-pointer place-items-center rounded-full", theme === value ? "bg-surface text-ink shadow-card" : "text-ink-3 hover:text-ink")}
        >
          <Icon className="size-3.5" aria-hidden />
        </button>
      ))}
    </div>
  );
}
