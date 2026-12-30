import { SafeForm } from "@/components/ui/safe-form";
import Link from "@/components/workspace/link";
import { Bell, CheckCheck, Settings2 } from "lucide-react";
import { markNotificationsRead } from "@/actions/notifications";
import { DataList, DataRow, EmptyState, PageHeader, Section, Segmented, buttonClass } from "@/components/workspace";
import { getNotifications, type InboxItem } from "@/lib/data";
import { CATEGORY_LABELS, NOTIFICATION_CATEGORIES, type NotificationCategory } from "@/lib/notification-categories";
import { cn } from "@/lib/utils";

const TZ = "Africa/Accra";

function dayKey(iso: string) {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
}

function dayLabel(key: string) {
  const today = dayKey(new Date().toISOString());
  const yesterday = dayKey(new Date(Date.now() - 86_400_000).toISOString());
  if (key === today) return "Today";
  if (key === yesterday) return "Yesterday";
  return new Date(`${key}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}

function timeOf(iso: string) {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
}

function categoryLabel(category: string) {
  return CATEGORY_LABELS[category as NotificationCategory]?.label ?? "Update";
}

function hrefFor(params: { view?: string; category?: string }) {
  const q = new URLSearchParams();
  if (params.view && params.view !== "all") q.set("view", params.view);
  if (params.category) q.set("category", params.category);
  const s = q.toString();
  return s ? `/notifications?${s}` : "/notifications";
}

export const metadata = { title: "Notifications | SCOS" };

export default async function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  const params = await searchParams;
  const view = params.view === "unread" ? "unread" : "all";
  const category = typeof params.category === "string" && (NOTIFICATION_CATEGORIES as readonly string[]).includes(params.category) ? params.category : undefined;

  const items = await getNotifications({ unreadOnly: view === "unread", category });
  const unread = items.filter((n) => !n.read_at).length;

  const groups = new Map<string, InboxItem[]>();
  for (const item of items) {
    const key = dayKey(item.created_at);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }

  return (
    <div className="grid gap-2">
      <PageHeader
        title="Notifications"
        description="Everything SCOS has told you, newest first. Decisions about your own record always arrive, whatever your settings."
        actions={
          <>
            {unread > 0 ? (
              <SafeForm action={markNotificationsRead}>
                <button type="submit" className={buttonClass("secondary", "sm")}>
                  <CheckCheck aria-hidden /> Mark all read
                </button>
              </SafeForm>
            ) : null}
            <Link href="/profile#notifications" className={buttonClass("quiet", "sm")}>
              <Settings2 aria-hidden /> Settings
            </Link>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2 pt-2">
        <Segmented
          label="Which notifications"
          items={[
            { href: hrefFor({ view: "all", category }), label: "All", current: view === "all" },
            { href: hrefFor({ view: "unread", category }), label: "Unread", current: view === "unread" },
          ]}
        />
        <nav aria-label="Filter by area" className="flex flex-wrap gap-1.5">
          <Link
            href={hrefFor({ view })}
            aria-current={!category ? "page" : undefined}
            className={cn("rounded-full px-3 py-1 text-[0.8125rem]", !category ? "bg-brand-soft font-medium text-brand" : "text-ink-2 hover:bg-surface-2 hover:text-ink")}
          >
            Every area
          </Link>
          {NOTIFICATION_CATEGORIES.map((c) => (
            <Link
              key={c}
              href={hrefFor({ view, category: c })}
              aria-current={category === c ? "page" : undefined}
              className={cn(
                "rounded-full px-3 py-1 text-[0.8125rem]",
                category === c ? "bg-brand-soft font-medium text-brand" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
              )}
            >
              {CATEGORY_LABELS[c].label}
            </Link>
          ))}
        </nav>
      </div>

      {items.length === 0 ? (
        <Section>
          <div className="p-2">
            <EmptyState icon={<Bell />} title={view === "unread" ? "You're up to date" : "Nothing here yet"}>
              {view === "unread"
                ? "No unread notifications. New ones appear here and on the bell the moment they are sent."
                : "Meeting check-ins, minutes, Awareness Month deadlines and updates about your record will appear here."}
            </EmptyState>
          </div>
        </Section>
      ) : (
        [...groups.entries()].map(([key, rows]) => (
          <Section key={key} title={dayLabel(key)} description={`${rows.length} notification${rows.length === 1 ? "" : "s"}`}>
            <div className="rounded-card bg-surface p-1.5 shadow-card">
              <DataList label={`Notifications, ${dayLabel(key)}`} showHeader={false}>
                {rows.map((n) => (
                  <DataRow
                    key={n.id}
                    href={n.href ?? undefined}
                    lead={
                      <span
                        role="img"
                        aria-label={n.read_at ? "Read" : "Unread"}
                        className={cn("block size-2 rounded-full", n.read_at ? "bg-transparent ring-1 ring-line-strong" : n.priority === "high" ? "bg-warn" : "bg-brand")}
                      />
                    }
                    title={<span className={cn(!n.read_at && "font-semibold")}>{n.title}</span>}
                    meta={[n.body, categoryLabel(n.category), timeOf(n.created_at)]}
                    trailing={
                      !n.read_at ? (
                        <SafeForm action={markNotificationsRead}>
                          <input type="hidden" name="id" value={n.id} />
                          <button type="submit" className={buttonClass("quiet", "sm")} aria-label={`Mark “${n.title}” read`}>
                            Mark read
                          </button>
                        </SafeForm>
                      ) : null
                    }
                  />
                ))}
              </DataList>
            </div>
          </Section>
        ))
      )}
    </div>
  );
}
