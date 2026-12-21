"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/actions/auth";
import { isActiveMember } from "@/lib/profile-client";
import type { Profile } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Target,
  CalendarDays,
  CalendarRange,
  ClipboardList,
  FileBarChart,
  Settings,
  Users,
  LogOut,
  ChevronRight,
  GraduationCap,
  Archive,
  Video,
  Inbox,
  Megaphone,
  Wallet,
  ShieldCheck,
  HeartHandshake,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  type LucideIcon,
} from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";
import { LocaleSwitcher } from "@/components/i18n/locale-switcher";
import type { Locale } from "@/lib/i18n/messages";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

type NavLink = { href: string; label: string; icon: LucideIcon };

/* ── Navigation ─────────────────────────────────────── */

const memberLinks: NavLink[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/planning", label: "Planning", icon: Target },
  { href: "/meetings", label: "Meetings", icon: CalendarDays },
  { href: "/activities", label: "Logbook", icon: ClipboardList },
  { href: "/academy", label: "Academy", icon: GraduationCap },
  { href: "/archive", label: "Archive", icon: Archive },
  { href: "/reports", label: "Reports", icon: FileBarChart },
];

const adminLinks: NavLink[] = [
  { href: "/admin", label: "Admin", icon: Settings },
  { href: "/admin/planning", label: "Planning", icon: Target },
  { href: "/admin/activities", label: "SC Logs", icon: ClipboardList },
  { href: "/admin/events", label: "Events", icon: CalendarRange },
  { href: "/admin/awareness", label: "Awareness", icon: HeartHandshake },
  { href: "/admin/webinars", label: "Webinars", icon: Video },
  { href: "/admin/intake", label: "Intake", icon: Inbox },
  { href: "/admin/members", label: "Members", icon: Users },
  { href: "/admin/handover", label: "Handover", icon: HeartHandshake },
];

/* Routes landing soon. Rendered only for the roles that will use them. */
const eventLink: NavLink = { href: "/my-events", label: "Events", icon: CalendarRange };
const announcementLink: NavLink = { href: "/announcements", label: "Announcements", icon: Megaphone };
const financeLink: NavLink = { href: "/finance", label: "Finance", icon: Wallet };
const adminEventsLink: NavLink = { href: "/admin/events", label: "Manage events", icon: CalendarRange };

const officerLinks: NavLink[] = [
  { href: "/officer", label: "Officer desk", icon: ShieldCheck },
  { href: "/officer/awareness", label: "Awareness", icon: HeartHandshake },
  { href: "/officer/committees", label: "Committees", icon: Network },
];

type ProfileWithPlatform = Profile & {
  platform_role?: string | null;
  position?: string | null;
};

/* ── Breadcrumbs ────────────────────────────────────── */

type Crumb = { label: string; href?: string };

function getBreadcrumbs(pathname: string): Crumb[] {
  if (pathname === "/dashboard") return [{ label: "Dashboard" }];

  const crumbs: Crumb[] = [{ label: "Dashboard", href: "/dashboard" }];

  const segments = pathname.split("/").filter(Boolean);
  if (segments[0] === "admin") {
    crumbs.push({ label: "Admin" });
    if (segments[1]) {
      const sectionMap: Record<string, string> = {
        activities: "SC Logs",
        members: "Members",
        planning: "Planning",
        meetings: "Meetings",
        attendance: "Attendance",
        committee: "Settings",
        reports: "Reports",
        intake: "Intake",
        outreach: "Outreach",
        webinars: "Webinars",
        archive: "Archive",
        events: "Events",
      };
      crumbs.push({ label: sectionMap[segments[1]] || segments[1] });
    }
  } else if (segments[0] === "officer") {
    crumbs.push({ label: "Officer" });
    if (segments[1]) {
      const sectionMap: Record<string, string> = {
        awareness: "Awareness",
        committees: "Committees",
      };
      crumbs.push({ label: sectionMap[segments[1]] || segments[1] });
    }
  } else {
    const sectionMap: Record<string, string> = {
      planning: "Planning",
      meetings: "Meetings",
      activities: "Logbook",
      reports: "Reports",
      notifications: "Notifications",
      membership: "Membership",
      onboarding: "Onboarding",
      orientation: "Orientation",
      academy: "Academy",
      archive: "Archive",
      events: "Events",
      finance: "Finance",
      announcements: "Announcements",
    };
    if (segments[0] && sectionMap[segments[0]]) {
      crumbs.push({ label: sectionMap[segments[0]] });
    }
  }

  return crumbs;
}

/* ── Shell ──────────────────────────────────────────── */

const RAIL_STORAGE_KEY = "scos:rail-collapsed";

type AppShellProps = {
  profile: Profile | null;
  locale?: Locale;
  /** Page content. Rendered inside the framed workspace window. */
  children?: ReactNode;
  /** Rendered below the window on the canvas (footer, disclaimers). */
  footer?: ReactNode;
};

export function AppShell({ profile, locale = "en", children, footer }: AppShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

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

  function toggleRail() {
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

  const active = isActiveMember(profile);
  const role = profile?.role as string | undefined;
  const position = (profile as ProfileWithPlatform | null)?.position;
  const isAdmin = active && (role === "chair" || role === "secretary");
  const isTreasurer = active && position === "treasurer";
  const isOfficer = (profile as ProfileWithPlatform | null)?.platform_role === "officer";

  // Primary group: everything an active member sees.
  const primaryLinks: NavLink[] = active ? [...memberLinks, eventLink, announcementLink] : [];
  const financeLinks: NavLink[] = isAdmin || isTreasurer ? [financeLink] : [];
  const manageLinks: NavLink[] = [
    ...(isAdmin ? adminLinks : []),
    ...(isAdmin || isOfficer ? [adminEventsLink] : []),
  ];
  const officerGroup: NavLink[] = isOfficer ? officerLinks : [];

  const groups: { id: string; label: string | null; links: NavLink[] }[] = [
    { id: "workspace", label: null, links: [...primaryLinks, ...financeLinks] },
    { id: "admin", label: "Administration", links: manageLinks },
    { id: "officer", label: "IOU SC Officer", links: officerGroup },
  ].filter((group) => group.links.length > 0);

  // Longest matching href wins so /admin/planning does not also light up /admin.
  const allHrefs = groups.flatMap((g) => g.links.map((l) => l.href));
  const activeHref = allHrefs
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];

  const breadcrumbs = getBreadcrumbs(pathname);
  const pageTitle = breadcrumbs[breadcrumbs.length - 1]?.label ?? "Dashboard";

  const userInitials =
    profile?.full_name
      ?.split(" ")
      .map((n: string) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) || "U";

  return (
    <div className="workspace-canvas min-h-screen md:p-4">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-ink focus:shadow-elevation-3"
      >
        Skip to content
      </a>

      <div className="workspace-window flex min-h-screen bg-surface-2 md:min-h-[calc(100vh-2rem)]">
        {/* Left rail */}
        <aside
          aria-label="Primary"
          className={cn(
            "sticky top-0 hidden shrink-0 flex-col border-r border-line bg-surface-2 transition-[width] duration-200 ease-[var(--ease-out)] md:flex md:h-[calc(100vh-1rem)]",
            collapsed ? "w-16" : "w-60",
          )}
        >
          <div
            className={cn(
              "flex h-14 shrink-0 items-center",
              collapsed ? "justify-center" : "px-4",
            )}
          >
            <BrandLogo
              href={active || isOfficer ? "/dashboard" : "/"}
              size="md"
              showWordmark={false}
              showScos={!collapsed}
            />
          </div>

          <nav className="flex-1 space-y-4 overflow-y-auto px-2 pb-4 pt-2">
            {groups.map((group) => (
              <div key={group.id} className="space-y-0.5">
                {group.label &&
                  (collapsed ? (
                    <div className="mx-3 mb-1 mt-2 border-t border-line" aria-hidden="true" />
                  ) : (
                    <p className="px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">
                      {group.label}
                    </p>
                  ))}
                {group.links.map((link) => {
                  const Icon = link.icon;
                  const isActive = link.href === activeHref;
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      title={collapsed ? link.label : undefined}
                      aria-label={collapsed ? link.label : undefined}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "flex h-10 items-center gap-3 rounded-full text-sm font-medium transition-colors duration-150",
                        collapsed ? "mx-auto w-10 justify-center" : "px-3",
                        isActive
                          ? "bg-[var(--rail-active)] text-[var(--rail-active-ink)]"
                          : "text-ink-2 hover:bg-surface hover:text-ink",
                      )}
                    >
                      <Icon className="size-[18px] shrink-0" strokeWidth={isActive ? 2.25 : 1.75} aria-hidden="true" />
                      {!collapsed && <span className="truncate">{link.label}</span>}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className={cn("shrink-0 border-t border-line p-2", collapsed && "flex justify-center")}>
            <button
              type="button"
              onClick={toggleRail}
              aria-pressed={collapsed}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className={cn(
                "flex h-10 items-center gap-3 rounded-full text-sm font-medium text-ink-2 transition-colors hover:bg-surface hover:text-ink",
                collapsed ? "w-10 justify-center" : "w-full px-3",
              )}
            >
              {collapsed ? (
                <PanelLeftOpen className="size-[18px]" aria-hidden="true" />
              ) : (
                <>
                  <PanelLeftClose className="size-[18px]" aria-hidden="true" />
                  <span>Collapse</span>
                </>
              )}
            </button>
          </div>
        </aside>

        {/* Page column */}
        <div className="flex min-w-0 flex-1 flex-col bg-bg">
          {/* Top bar, 56px */}
          <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur-md md:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <div className="md:hidden">
                <BrandLogo href={active ? "/dashboard" : "/"} size="sm" showWordmark={false} />
              </div>

              {/* Breadcrumbs (desktop) */}
              <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center text-sm md:flex">
                {breadcrumbs.map((crumb, index) => {
                  const isLast = index === breadcrumbs.length - 1;
                  return (
                    <div key={`${crumb.label}-${index}`} className="flex min-w-0 items-center">
                      {index > 0 && (
                        <ChevronRight className="mx-1 size-4 shrink-0 text-ink-3" aria-hidden="true" />
                      )}
                      {crumb.href && !isLast ? (
                        <Link
                          href={crumb.href}
                          className="truncate text-ink-2 transition-colors hover:text-brand-strong"
                        >
                          {crumb.label}
                        </Link>
                      ) : (
                        <span
                          aria-current={isLast ? "page" : undefined}
                          className="truncate font-semibold text-ink"
                        >
                          {crumb.label}
                        </span>
                      )}
                    </div>
                  );
                })}
              </nav>

              {/* Current page (mobile) */}
              <span className="truncate text-sm font-semibold text-ink md:hidden">{pageTitle}</span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <LocaleSwitcher current={locale} />
              {profile ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label="Account menu"
                    className="flex h-9 items-center gap-2 rounded-full pl-1 pr-1 transition-colors hover:bg-surface-2 md:pr-3"
                  >
                    <Avatar className="size-8 border border-line">
                      <AvatarFallback className="bg-brand-tint text-xs font-semibold text-brand-strong">
                        {userInitials}
                      </AvatarFallback>
                    </Avatar>
                    <span className="hidden max-w-[10rem] truncate text-sm font-medium text-ink md:inline">
                      {profile.full_name || "User"}
                    </span>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <div className="flex items-center gap-2 p-2">
                      <Avatar className="size-8">
                        <AvatarFallback className="bg-brand-tint text-xs font-semibold text-brand-strong">
                          {userInitials}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-medium">{profile.full_name || "User"}</span>
                        <span className="text-xs capitalize text-ink-2">{profile.role || "Member"}</span>
                      </div>
                    </div>
                    <DropdownMenuSeparator />
                    <Link href="/notifications" className="w-full">
                      <DropdownMenuItem className="cursor-pointer">Notifications</DropdownMenuItem>
                    </Link>
                    {isAdmin && (
                      <Link href="/admin" className="w-full">
                        <DropdownMenuItem className="cursor-pointer">Admin Panel</DropdownMenuItem>
                      </Link>
                    )}
                    <DropdownMenuSeparator />
                    <form action={signOut} className="w-full">
                      <DropdownMenuItem className="cursor-pointer text-ink-2">
                        <LogOut className="mr-2 size-4" />
                        Sign out
                      </DropdownMenuItem>
                    </form>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <Link href="/login">
                  <Button variant="outline" size="sm">
                    Sign in
                  </Button>
                </Link>
              )}
            </div>
          </header>

          <main
            id="main"
            className="mx-auto w-full max-w-[1440px] flex-1 p-4 pb-24 md:p-8 md:pb-8"
          >
            {children}
          </main>
        </div>
      </div>

      {footer}

      {/* Mobile navigation */}
      {profile && active && (
        <nav
          aria-label="Primary"
          className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-surface md:hidden"
        >
          <div className="mx-auto flex max-w-md justify-around px-1 py-1.5">
            {memberLinks.slice(0, 5).map((link) => {
              const Icon = link.icon;
              const isActive = link.href === activeHref;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex min-w-14 flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 transition-colors",
                    isActive
                      ? "bg-[var(--rail-active)] text-[var(--rail-active-ink)]"
                      : "text-ink-2 hover:text-ink",
                  )}
                >
                  <Icon className="size-5" strokeWidth={isActive ? 2.25 : 1.75} aria-hidden="true" />
                  <span className="text-[10px] font-medium">{link.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
