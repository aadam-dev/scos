"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

type PaletteRoute = { href: string; label: string; group: string };

const ROUTES: PaletteRoute[] = [
  { href: "/dashboard", label: "Dashboard", group: "Member" },
  { href: "/planning", label: "Planning", group: "Member" },
  { href: "/meetings", label: "Meetings", group: "Member" },
  { href: "/activities", label: "Logbook", group: "Member" },
  { href: "/my-events", label: "Events (RSVP)", group: "Member" },
  { href: "/announcements", label: "Announcements", group: "Member" },
  { href: "/academy", label: "Academy", group: "Member" },
  { href: "/archive", label: "Archive", group: "Member" },
  { href: "/reports", label: "Reports", group: "Member" },
  { href: "/admin", label: "Admin", group: "Admin" },
  { href: "/admin/events", label: "Manage events", group: "Admin" },
  { href: "/admin/awareness", label: "Awareness report", group: "Admin" },
  { href: "/finance", label: "Finance ledger", group: "Admin" },
  { href: "/officer", label: "Officer console", group: "Officer" },
  { href: "/officer/awareness", label: "Awareness Month", group: "Officer" },
  { href: "/officer/committees", label: "Committees", group: "Officer" },
  { href: "/events", label: "Public events calendar", group: "Public" },
  { href: "/committees", label: "Public committees map", group: "Public" },
];

/**
 * ⌘K / Ctrl+K quick-jump dialog. Mount once inside the app layout.
 * Lists main routes; entries for roles you do not hold are redirected by the destination gate.
 */
export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return ROUTES;
    return ROUTES.filter(
      (r) => r.label.toLowerCase().includes(needle) || r.href.includes(needle) || r.group.toLowerCase().includes(needle),
    );
  }, [query]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => {
          if (!value) {
            setQuery("");
            setActive(0);
          }
          return !value;
        });
      } else if (event.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  function go(route: PaletteRoute | undefined) {
    if (!route) return;
    setOpen(false);
    router.push(route.href);
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[90] grid place-items-start bg-black/40 px-4 pt-[15vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      <div className="workspace-card mx-auto w-full max-w-lg overflow-hidden">
        <div className="flex items-center gap-2 border-b border-[color:var(--line,#e5e7eb)] px-4">
          <Search className="h-4 w-4 text-ink-500" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActive((i) => Math.min(i + 1, items.length - 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((i) => Math.max(i - 1, 0));
              } else if (event.key === "Enter") {
                event.preventDefault();
                go(items[active]);
              }
            }}
            placeholder="Jump to..."
            aria-label="Search pages"
            className="h-12 w-full bg-transparent text-sm outline-none"
          />
          <kbd className="rounded border border-ink-200 px-1.5 py-0.5 text-[10px] text-ink-500">esc</kbd>
        </div>
        <ul className="max-h-80 overflow-auto p-2" role="listbox">
          {items.length === 0 ? (
            <li className="px-3 py-6 text-center text-sm text-ink-500">No matching pages.</li>
          ) : (
            items.map((item, index) => (
              <li key={item.href} role="option" aria-selected={index === active}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(index)}
                  onClick={() => go(item)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm",
                    index === active ? "bg-[color:var(--brand-tint,#eef4ff)] text-ink-900" : "text-ink-700",
                  )}
                >
                  <span>{item.label}</span>
                  <span className="text-xs text-ink-500">{item.group}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
