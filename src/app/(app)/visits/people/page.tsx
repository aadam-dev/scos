import { UserRoundCheck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { buttonClass, EmptyState, PageHeader, Section, Sections, Segmented, WButton } from "@/components/workspace";
import { PeopleTable } from "@/components/outreach/people-table";
import { plural } from "@/lib/dates";
import { safeRows } from "@/lib/ops";
import { isOutreachLead, OPEN_STATUSES, type PersonMet } from "@/lib/outreach";
import { committeeMates, nameMap } from "@/lib/outreach-data";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Follow-ups | SCOS" };

const VIEWS = { open: "To follow up", due: "Due now", mine: "Mine", joined: "Joined", all: "Everyone" } as const;
type View = keyof typeof VIEWS;

export default async function FollowUpsPage({ searchParams }: PageProps<"/visits/people">) {
  const [profile, params] = await Promise.all([requireProfile(), searchParams]);
  const view: View = typeof params.show === "string" && params.show in VIEWS ? (params.show as View) : "open";
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const supabase = await createClient();
  const [people, visits, mates] = await Promise.all([
    safeRows<PersonMet>(() => supabase.from("outreach_contacts").select("*").order("next_on", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false }).limit(1000)),
    safeRows<{ id: string; title: string }>(() => supabase.from("outreach_visits").select("id, title")),
    committeeMates(supabase),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const titles = new Map(visits.map((v) => [v.id, v.title]));
  const open = (p: PersonMet) => OPEN_STATUSES.includes(p.status);
  const pick: Record<View, (p: PersonMet) => boolean> = {
    open,
    due: (p) => open(p) && Boolean(p.next_on && p.next_on <= today),
    mine: (p) => open(p) && p.assigned_to === profile.id,
    joined: (p) => p.status === "joined",
    all: () => true,
  };
  const words = q.toLowerCase();
  const list = people.filter(pick[view]).filter((p) => !words || [p.full_name, p.phone, p.email, p.interest, titles.get(p.visit_id)].some((v) => v?.toLowerCase().includes(words)));
  const lead = isOutreachLead(profile);
  const href = (v: View) => `/visits/people?${new URLSearchParams({ ...(v === "open" ? {} : { show: v }), ...(q ? { q } : {}) })}`.replace(/\?$/, "");

  return (
    <>
      <PageHeader
        title="Follow-ups"
        description={lead ? "Everyone the committee has met, what was said and what happens next." : "The people you met or are following up, what was said and what happens next."}
        actions={
          lead && people.length ? (
            <a href="/api/exports/outreach" className={buttonClass("secondary")}>
              Export to Excel
            </a>
          ) : undefined
        }
      />
      <Sections>
        <Section
          id="follow-ups"
          title={VIEWS[view]}
          description={plural(list.length, "person", "people")}
          actions={
            <Segmented
              label="Show"
              items={(Object.keys(VIEWS) as View[]).map((v) => {
                const n = v === "due" || v === "mine" ? people.filter(pick[v]).length : 0;
                return { href: href(v), label: n ? `${VIEWS[v]} (${n})` : VIEWS[v], current: v === view };
              })}
            />
          }
        >
          <form role="search" className="flex max-w-md gap-2">
            {view !== "open" ? <input type="hidden" name="show" value={view} /> : null}
            <Input name="q" type="search" defaultValue={q} aria-label="Search people" placeholder="Name, number, interest or visit" />
            <WButton type="submit" variant="secondary" className="h-10">
              Search
            </WButton>
          </form>
          {list.length ? (
            <PeopleTable people={list} names={nameMap(mates)} visits={titles} caption={VIEWS[view]} />
          ) : (
            <EmptyState icon={<UserRoundCheck />} title={q ? "Nobody matches that" : view === "due" ? "Nothing due" : "Nobody here yet"}>
              {q ? "Try part of a name or number." : view === "due" ? "Everyone with a date has been followed up." : "Record a visit, then add the people you met."}
            </EmptyState>
          )}
        </Section>
      </Sections>
    </>
  );
}
