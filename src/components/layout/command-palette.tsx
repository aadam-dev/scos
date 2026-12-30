"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@base-ui/react/dialog";
import { CornerDownLeft, Search } from "lucide-react";
import type { ShellApp } from "@/lib/apps";
import { cn } from "@/lib/utils";

type PaletteRoute = { href: string; label: string; group: string; keywords: string };

const PUBLIC: PaletteRoute[] = [
  { href: "/events", label: "Public events calendar", group: "Public site", keywords: "calendar" },
  { href: "/committees", label: "Committees map", group: "Public site", keywords: "map directory" },
];

/** Opens the palette from anywhere (the search buttons in the shell). */
export const PALETTE_EVENT = "scos:palette";
export function openPalette() {
  window.dispatchEvent(new Event(PALETTE_EVENT));
}

/**
 * ⌘K / Ctrl+K: go to any page this person can open. Built from the same app
 * registry as the rail, so it never lists a page the person cannot reach.
 */
export function CommandPalette({ apps }: { apps: ShellApp[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const routes = useMemo<PaletteRoute[]>(
    () => [
      ...apps.flatMap((a) =>
        a.destinations.map((d) => ({
          href: d.href,
          label: d.label,
          group: a.label,
          keywords: [a.label, ...(d.keywords ?? [])].join(" ").toLowerCase(),
        })),
      ),
      ...PUBLIC,
    ],
    [apps],
  );

  const items = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return routes;
    return routes.filter(
      (r) => r.label.toLowerCase().includes(needle) || r.keywords.includes(needle) || r.href.includes(needle),
    );
  }, [query, routes]);

  useEffect(() => {
    const show = () => {
      setQuery("");
      setActive(0);
      setOpen(true);
    };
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
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(PALETTE_EVENT, show);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(PALETTE_EVENT, show);
    };
  }, []);

  useEffect(() => {
    if (open) document.getElementById(`palette-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function go(route: PaletteRoute | undefined) {
    if (!route) return;
    setOpen(false);
    router.push(route.href);
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[90] bg-[oklch(0.2_0.02_265/0.35)] backdrop-blur-[2px]" />
        <Dialog.Popup initialFocus={inputRef} className="workspace-canvas in-page fixed inset-x-4 top-[14vh] z-[91] mx-auto max-w-lg overflow-hidden rounded-panel border border-line bg-surface text-ink shadow-pop outline-none">
        <Dialog.Title className="sr-only">Go to a page</Dialog.Title>
        <div className="flex items-center gap-2 border-b border-line px-4">
          <Search className="size-4 text-ink-3" aria-hidden="true" />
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
            placeholder="Go to… logs, meetings, approvals"
            aria-label="Search pages"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-results"
            aria-activedescendant={items.length ? `palette-${active}` : undefined}
            className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-ink-3"
          />
          <kbd className="rounded-[6px] border border-line px-1.5 py-0.5 text-[10px] text-ink-3">esc</kbd>
        </div>
        <ul id="palette-results" className="max-h-80 overflow-auto p-1.5" role="listbox" aria-label="Pages">
          {items.length === 0 ? (
            <li className="px-3 py-6 text-center text-sm text-ink-3">No page matches “{query}”.</li>
          ) : (
            items.map((item, index) => (
              <li key={`${item.group}-${item.href}`} id={`palette-${index}`} role="option" aria-selected={index === active}>
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => go(item)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-[10px] px-3 py-2 text-left text-sm",
                    index === active ? "bg-brand-tint text-ink" : "text-ink-2",
                  )}
                >
                  <span className="truncate">{item.label}</span>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-ink-3">
                    {item.group}
                    {index === active ? <CornerDownLeft className="size-3.5" aria-hidden /> : null}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
