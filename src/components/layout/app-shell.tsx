"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "@/components/workspace/link";
import { usePathname } from "next/navigation";
import { Bell, LayoutGrid, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search, X } from "lucide-react";
import { Drawer } from "@base-ui/react/drawer";
import { ThemeSwitcher } from "@/components/layout/theme";
import { signOut } from "@/actions/auth";
import { forgetOfflinePages } from "@/components/pwa/register-sw";
import { InstallButton } from "@/components/pwa/install-button";
import { APP_ICONS, locate, type ShellApp, type ShellDestination } from "@/lib/apps";
import { land } from "@/lib/after-action";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/layout/brand-logo";
import { ScosMark } from "@/components/layout/scos-mark";
import { CommandPalette, openPalette } from "@/components/layout/command-palette";
import { toneOf } from "@/components/layout/app-art";
import { GuideButton, GuideDock, type GuideProps } from "@/components/guide/guide-dock";

const RAIL_STORAGE_KEY = "scos:rail-collapsed";

export interface ShellViewer {
  name: string;
  initials: string;
  /** "Chair, Accra SC" or "IOU SC Officer". */
  title: string;
}

type AppShellProps = {
  apps: ShellApp[];
  viewer: ShellViewer | null;
  unread: number;
  /** The guided tours for this person; absent when signed out. */
  guide?: GuideProps | null;
  children?: ReactNode;
  /** Rendered below the window on the canvas (footer, disclaimers). */
  footer?: ReactNode;
};

/**
 * The workspace frame (Mirepa D52/D114): one window on a quiet canvas. A rail of
 * the apps this person can open, then a panel with the current app's pages, then
 * the page. The rail and panel never move between pages; only the highlight
 * changes. Everything shown comes from `lib/apps.ts`.
 */
export function AppShell({ apps, viewer, unread, guide, children, footer }: AppShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [seen, setSeen] = useState(pathname);
  if (seen !== pathname) {
    // Close the drawer when the page changes, so a menu never sits over the page it opened.
    setSeen(pathname);
    setDrawerOpen(false);
  }

  // Restore after mount so server and first client render agree.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        if (window.localStorage.getItem(RAIL_STORAGE_KEY) === "1") setCollapsed(true);
      } catch {
        /* storage unavailable: keep default */
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const { app, destination } = locate(apps, pathname);

  // On a short screen the rail scrolls, so bring the app someone is in back into sight.
  useEffect(() => {
    const rail = document.getElementById("rail");
    const here = rail?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!rail || !here) return;
    const r = rail.getBoundingClientRect(), h = here.getBoundingClientRect();
    if (h.top < r.top || h.bottom > r.bottom) rail.scrollTop += h.top - r.top - (r.height - h.height) / 2;
  }, [app?.key]);

  // A new page: if what was pressed has gone, carry on from the top of the page rather than the browser.
  useEffect(() => {
    const later = setTimeout(() => {
      if (!document.activeElement || document.activeElement === document.body) land(document.getElementById("main"));
    }, 400);
    return () => clearTimeout(later);
  }, [pathname]);

  function togglePanel() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(RAIL_STORAGE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  const home = apps.length ? "/dashboard" : "/";
  const tabs = mobileTabs(apps);

  return (
    <div className="workspace-canvas min-h-screen md:p-3 print:bg-bg print:p-0">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[60] focus:rounded-control focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-ink focus:shadow-pop"
      >
        Skip to content
      </a>
      <p id="said" role="status" className="sr-only" />
      <CommandPalette apps={apps} />

      <div className="flex min-h-screen bg-bg md:min-h-[calc(100vh-1.5rem)] md:rounded-window md:shadow-window print:shadow-none">
        {/* The rail: every app this person can open, one icon each. */}
        {apps.length ? (
          <aside aria-label="Apps" className="sticky top-3 hidden h-[calc(100vh-1.5rem)] w-[4.25rem] shrink-0 flex-col items-center gap-2 py-3 md:flex print:hidden">
            <BrandLogo href={home} size="sm" showWordmark={false} showScos={false} />
            <nav id="rail" aria-label="Your apps" data-tour="apps" className="-mx-1 mt-2 flex min-h-0 flex-1 flex-col items-center gap-1.5 overflow-y-auto px-1 py-1 [scrollbar-width:none]">
              {apps.map((a) => (
                <RailApp key={a.key} app={a} active={a.key === app?.key} />
              ))}
            </nav>
            <div className="flex shrink-0 flex-col items-center gap-1.5 pt-2">
              {guide?.tours.length ? <GuideButton className="rounded-full hover:bg-surface" /> : null}
              <BellLink unread={unread} />
              <form action={signOut} onSubmit={() => void forgetOfflinePages()}>
                <button className="inline-flex size-10 items-center justify-center rounded-full text-ink-2 hover:bg-surface hover:text-ink" aria-label="Sign out" title="Sign out">
                  <LogOut className="size-4" aria-hidden />
                </button>
              </form>
              {viewer ? (
                <span title={`${viewer.name}, ${viewer.title}`} className="mt-1 flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-strong">
                  {viewer.initials}
                  <span className="sr-only">{viewer.name}</span>
                </span>
              ) : null}
            </div>
          </aside>
        ) : null}

        {/* The panel: the current app's pages, floating on the window. */}
        {apps.length && !collapsed ? (
          <aside aria-label={app ? `${app.label} pages` : "Workspace"} className="sticky top-6 my-3 hidden h-[calc(100vh-3rem)] w-60 shrink-0 flex-col rounded-panel bg-panel lg:flex print:hidden">
            <div className="flex h-16 shrink-0 items-center gap-1 pr-2 pl-4">
              <Link href={app?.href ?? home} className="flex min-w-0 items-center gap-2.5 rounded-control py-1 pr-1 hover:opacity-80">
                {app ? <AppMark app={app} /> : null}
                <span className="truncate text-[1.0625rem] font-medium tracking-[-0.015em]">{app ? app.label : "SCOS"}</span>
              </Link>
              <button type="button" onClick={togglePanel} aria-label="Hide page panel" title="Hide page panel" className="ml-auto inline-flex size-7 shrink-0 items-center justify-center rounded-[8px] text-ink-3 hover:bg-surface hover:text-ink">
                <PanelLeftClose className="size-4" aria-hidden />
              </button>
            </div>
            <div className="px-3">
              <SearchButton />
            </div>
            <nav aria-label={app ? app.label : "Pages"} className="flex-1 overflow-y-auto px-3 py-4">
              {app ? <Rows rows={app.destinations} current={destination?.href ?? null} /> : null}
            </nav>
            <div className="px-3 pb-1"><InstallButton className="h-9 w-full rounded-control px-2.5 text-[0.8125rem] text-ink-2 hover:bg-surface hover:text-ink" /></div>
            <div className="flex items-center justify-between gap-2 px-3 pb-1">
              <ThemeSwitcher />
            </div>
            {viewer ? (
              <Link
                href="/profile"
                className="m-2 flex shrink-0 items-center gap-2.5 rounded-card bg-surface p-2.5 shadow-card transition-shadow duration-150 hover:shadow-pop focus-visible:outline-2 focus-visible:outline-[var(--focus)]"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-strong" aria-hidden>
                  {viewer.initials}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.8125rem] font-medium text-ink">{viewer.name}</span>
                  <span className="block truncate text-xs leading-snug text-ink-3">{viewer.title}</span>
                </span>
              </Link>
            ) : null}
          </aside>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Phone and tablet bar. On wide screens the panel carries the location. */}
          <header className={cn("sticky top-0 z-30 flex h-14 items-center gap-1 material px-2 print:hidden", apps.length && !collapsed ? "lg:hidden" : "")}>
            {apps.length ? (
              <>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label="Menu"
                  aria-expanded={drawerOpen}
                  className="inline-flex size-10 items-center justify-center rounded-control text-ink-2 hover:bg-surface-2 hover:text-ink lg:hidden"
                >
                  <Menu className="size-5" aria-hidden />
                </button>
                {collapsed ? (
                  <button
                    type="button"
                    onClick={togglePanel}
                    aria-label="Show page panel"
                    title="Show page panel"
                    className="hidden size-10 items-center justify-center rounded-control text-ink-2 hover:bg-surface-2 hover:text-ink lg:inline-flex"
                  >
                    <PanelLeftOpen className="size-5" aria-hidden />
                  </button>
                ) : null}
              </>
            ) : null}
            <Link href={app?.href ?? home} className="flex min-w-0 flex-1 items-center gap-2 px-1 text-sm font-semibold">
              {app ? null : <ScosMark size={32} className="shrink-0" />}
              <span className="truncate">{destination && app && destination.label !== app.label ? `${app.label} · ${destination.label}` : (app?.label ?? "SCOS")}</span>
            </Link>
            {apps.length ? (
              <>
                <button type="button" onClick={openPalette} data-tour="search" aria-label="Search pages" className="inline-flex size-10 items-center justify-center rounded-control text-ink-2 hover:bg-surface-2 hover:text-ink">
                  <Search className="size-[1.125rem]" aria-hidden />
                </button>
                <span className="flex md:hidden">
                  {guide?.tours.length ? <GuideButton className="rounded-control hover:bg-surface-2" /> : null}
                  <BellLink unread={unread} square />
                </span>
              </>
            ) : viewer ? null : (
              <Link href="/login" className="rounded-control px-3 py-1.5 text-sm font-medium text-brand hover:bg-brand-tint">
                Sign in
              </Link>
            )}
          </header>

          <main id="main" className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-6 pb-28 md:px-8 md:pt-8 md:pb-12">
            {children}
          </main>
        </div>
      </div>

      {footer}
      {guide ? <GuideDock {...guide} apps={apps} /> : null}

      {/* Phone: the first apps as tabs, the rest behind "More". */}
      {tabs.length ? (
        <nav aria-label="Apps" className="fixed inset-x-0 bottom-0 material z-50 pb-[env(safe-area-inset-bottom)] md:hidden print:hidden">
          <div data-tour="apps" className="mx-auto flex max-w-md justify-around px-1 py-1.5">
            {tabs.map((a) => {
              const Icon = APP_ICONS[a.key];
              const isActive = a.key === app?.key;
              return (
                <Link
                  key={a.key}
                  href={a.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn("relative flex min-w-0 flex-1 flex-col items-center gap-0.5 press rounded-xl px-1 py-1.5", isActive ? "bg-[var(--rail-active)] text-[var(--rail-active-ink)]" : "text-ink-2 hover:text-ink")}
                >
                  <Icon className="size-5" strokeWidth={isActive ? 2.25 : 1.75} aria-hidden />
                  <span className="text-[10px] font-medium">{a.label}</span>
                  {a.count ? <span className="absolute top-1 right-[calc(50%-1rem)] size-2 rounded-full bg-neg ring-2 ring-surface" aria-label={`${a.count} waiting`} /> : null}
                </Link>
              );
            })}
            <button type="button" onClick={() => setDrawerOpen(true)} className="press flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-ink-2 hover:text-ink">
              <LayoutGrid className="size-5" strokeWidth={1.75} aria-hidden />
              <span className="text-[10px] font-medium">More</span>
            </button>
          </div>
        </nav>
      ) : null}

      <AppDrawer open={drawerOpen} onOpenChange={setDrawerOpen} apps={apps} current={app?.key ?? null} currentHref={destination?.href ?? null} viewer={viewer} />
    </div>
  );
}

/** The four apps used daily: a member's own record and dates, or an officer's desk. */
function mobileTabs(apps: ShellApp[]) {
  const officer = apps.some((a) => a.key === "officer");
  const order = officer ? ["home", "officer", "awareness", "meetings"] : ["home", "logbook", "meetings", "events"];
  return order.map((k) => apps.find((a) => a.key === k)).filter((a): a is ShellApp => Boolean(a));
}

function AppMark({ app }: { app: ShellApp }) {
  const Icon = APP_ICONS[app.key];
  const tone = toneOf(app.hue);
  return (
    <span className={cn("inline-flex size-7 shrink-0 items-center justify-center rounded-[9px] bg-[var(--app-field-2)] text-[var(--app-ink)]", tone.className)} style={tone.style} aria-hidden>
      <Icon className="size-4" />
    </span>
  );
}

function RailApp({ app, active }: { app: ShellApp; active: boolean }) {
  const Icon = APP_ICONS[app.key];
  return (
    <Link
      href={app.href}
      aria-current={active ? "page" : undefined}
      title={app.label}
      className={cn(
        "relative inline-flex size-10 shrink-0 items-center justify-center rounded-full transition-colors duration-150",
        active ? "bg-[var(--rail-active)] text-[var(--rail-active-ink)]" : "text-ink-2 hover:bg-surface hover:text-ink",
      )}
    >
      <Icon className="size-[1.125rem]" strokeWidth={active ? 2.25 : 1.75} aria-hidden />
      <span className="sr-only">
        {app.label}
        {app.count ? `, ${app.count} waiting` : ""}
      </span>
      {app.count ? <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-neg ring-2 ring-bg" aria-hidden /> : null}
    </Link>
  );
}

function BellLink({ unread, square = false }: { unread: number; square?: boolean }) {
  return (
    <Link
      href="/notifications"
      data-tour="bell"
      aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      title="Notifications"
      className={cn("relative inline-flex size-10 items-center justify-center text-ink-2 hover:bg-surface hover:text-ink", square ? "rounded-control" : "rounded-full")}
    >
      <Bell className="size-[1.125rem]" aria-hidden />
      {unread ? <span className="absolute top-2 right-2.5 size-2 rounded-full bg-neg ring-2 ring-bg" aria-hidden /> : null}
    </Link>
  );
}

function SearchButton() {
  return (
    <button
      type="button"
      onClick={openPalette}
      data-tour="search"
      className="flex h-9 w-full items-center gap-2 rounded-control border border-line bg-surface px-3 text-[0.8125rem] text-ink-3 hover:border-line-strong hover:text-ink-2"
    >
      <Search className="size-3.5" aria-hidden />
      <span className="flex-1 text-left">Go to…</span>
      <kbd className="rounded-[5px] border border-line px-1 text-[10px]">⌘K</kbd>
    </button>
  );
}

function Rows({ rows, current }: { rows: ShellDestination[]; current: string | null }) {
  const use = rows.filter((r) => r.group !== "manage");
  const manage = rows.filter((r) => r.group === "manage");
  return (
    <div className="grid gap-5">
      {use.length ? <RowGroup rows={use} current={current} /> : null}
      {manage.length ? <RowGroup heading="Manage" rows={manage} current={current} /> : null}
    </div>
  );
}

function RowGroup({ heading, rows, current }: { heading?: string; rows: ShellDestination[]; current: string | null }) {
  return (
    <div className="grid gap-0.5">
      {heading ? <p className="px-2.5 pb-1.5 text-[0.6875rem] font-medium tracking-[0.06em] text-ink-3 uppercase">{heading}</p> : null}
      {rows.map((r) => {
        const active = r.href === current;
        return (
          <Link
            key={r.href}
            href={r.href}
            data-tour={r.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-9 items-center gap-2 rounded-control px-2.5 text-[0.8125rem] transition-colors duration-150",
              active ? "bg-surface font-medium text-ink shadow-card" : "text-ink-2 hover:bg-surface/70 hover:text-ink",
            )}
          >
            <span className="flex-1 truncate">{r.label}</span>
            {r.count ? <span className="num inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-neg-soft px-1.5 text-[11px] font-medium text-neg">{r.count}</span> : null}
          </Link>
        );
      })}
    </div>
  );
}

function AppDrawer({
  open,
  onOpenChange,
  apps,
  current,
  currentHref,
  viewer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  apps: ShellApp[];
  current: string | null;
  currentHref: string | null;
  viewer: ShellViewer | null;
}) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} swipeDirection="left">
      <Drawer.Portal>
        <Drawer.Backdrop className="menu-veil fixed inset-0 z-[80] bg-[oklch(0.2_0.02_265/0.35)] lg:hidden" />
        <Drawer.Viewport className="fixed inset-0 z-[80] lg:hidden">
          <Drawer.Popup className="menu-sheet workspace-canvas absolute inset-y-0 left-0 flex w-[min(22rem,88vw)] flex-col overflow-y-auto bg-panel p-3 text-ink shadow-pop outline-none">
        <div className="flex items-center justify-between px-1 pb-3">
          <BrandLogo href="/dashboard" size="sm" showWordmark={false} />
          <Drawer.Title className="sr-only">All apps</Drawer.Title>
          <Drawer.Close aria-label="Close menu" className="press inline-flex size-10 items-center justify-center rounded-control text-ink-2 hover:bg-surface">
            <X className="size-5" aria-hidden />
          </Drawer.Close>
        </div>
        <div className="grid gap-2">
          {apps.map((a) => (
            <details key={a.key} open={a.key === current} className="rounded-card bg-surface shadow-card">
              <summary className="flex cursor-pointer list-none items-center gap-2.5 p-2.5 text-sm font-medium">
                <AppMark app={a} />
                <span className="flex-1">{a.label}</span>
                {a.count ? <span className="num rounded-full bg-neg-soft px-1.5 text-[11px] text-neg">{a.count}</span> : null}
              </summary>
              <div className="px-2 pb-2">
                <Rows rows={a.destinations} current={currentHref} />
              </div>
            </details>
          ))}
        </div>
        <div className="mt-4 grid gap-3 px-1">
          <InstallButton className="h-11 justify-center rounded-full border border-line bg-surface text-sm font-medium text-ink" />
          <div className="flex items-center justify-between gap-2">
            <ThemeSwitcher />
          </div>
          {viewer ? (
            <p className="text-xs text-ink-3">
              Signed in as <span className="font-medium text-ink-2">{viewer.name}</span>, {viewer.title}
            </p>
          ) : null}
          <form action={signOut} onSubmit={() => void forgetOfflinePages()}>
            <button className="inline-flex h-9 items-center gap-2 rounded-control px-2 text-sm text-ink-2 hover:bg-surface hover:text-ink">
              <LogOut className="size-4" aria-hidden /> Sign out
            </button>
          </form>
        </div>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
