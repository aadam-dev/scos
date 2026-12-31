import Link from "@/components/workspace/link";
import { Check, X } from "lucide-react";
import { CommitteeTable } from "@/components/officer/committee-table";
import { InviteAll, MemberPlaces, PlaceForm, type MemberPlace } from "@/components/members/member-places";
import { PartList } from "@/components/members/part-list";
import { byDistance, isFalling, PART_RULES } from "@/lib/taking-part";
import { peopleStanding } from "@/lib/taking-part-data";
import { SemesterPanel } from "@/components/semester/semester-panel";
import { AreaChart, ButtonLink, EmptyState, Metric, MetricGroup, PageHeader, Section, Segmented, StatusChip } from "@/components/workspace";
import { hours, monthName, plural, shortDate } from "@/lib/dates";
import { monthsFor } from "@/lib/home";
import { requireOfficerProfile } from "@/lib/officer";
import { loadProgramme } from "@/lib/programme";
import { pct } from "@/lib/standing";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Committees | SCOS" };

const FILTERS = [
  { key: "all", label: "All" },
  { key: "watch", label: "Needs a word" },
  { key: "quiet", label: "Gone quiet" },
  { key: "well", label: "Going well" },
];

export default async function OfficerCommitteesPage({ searchParams }: PageProps<"/officer/committees">) {
  const [officer, params, programme] = await Promise.all([requireOfficerProfile(), searchParams, loadProgramme()]);
  const { parts, active, waiting, reportOf, reports } = programme;
  const show = FILTERS.find((f) => f.key === params.show)?.key ?? "all";
  const list = show === "all" ? active : active.filter((a) => a.standing.key === show);
  const open = typeof params.c === "string" ? active.find((a) => (a.row.slug ?? a.row.committee_id) === params.c) : undefined;
  const months = open ? await monthsFor(open.row.committee_id) : [];
  const falling = open ? ((await peopleStanding(open.row.committee_id)) ?? []).filter(isFalling).sort(byDistance) : [];
  const report = open ? reports.find((r) => r.committee_id === open.row.committee_id) : undefined;

  // Names and addresses are readable by SC Officers only; the database returns nothing to anyone else.
  const { data: contacts } = officer.platform_role === "officer" ? await (await createClient()).from("committee_contacts").select("id, committee_id, full_name, title, email").order("title") : { data: [] };
  const inTouch = (contacts ?? []) as { id: string; committee_id: string; full_name: string; title: string; email: string }[];
  const { data: leaders } = open && officer.platform_role === "officer"
    ? await (await createClient()).from("profiles").select("id, full_name, role, position, email, phone").eq("committee_id", open.row.committee_id).eq("membership_status", "active").or("role.in.(chair,secretary),position.eq.vice_chair").order("role", { ascending: false })
    : { data: [] };
  const talkTo = [
    ...(leaders ?? []).map((p) => ({ id: p.id as string, name: p.full_name as string, title: p.role === "chair" ? "Chair" : p.role === "secretary" ? "Secretary" : "Vice chair", email: p.email as string | null, phone: p.phone as string | null })),
    ...inTouch.filter((c) => c.committee_id === open?.row.committee_id && !leaders?.some((p) => p.email === c.email)).map((c) => ({ id: c.id, name: c.full_name, title: c.title, email: c.email as string | null, phone: null })),
  ];
  // Who a committee is expecting. A committee nobody has joined can still be opened, to invite its first people.
  const unopened = !open && typeof params.c === "string" ? waiting.find((a) => (a.row.slug ?? a.row.committee_id) === params.c) : undefined;
  const chosen = open ?? unopened;
  const { data: expected } = chosen && officer.platform_role === "officer"
    ? await (await createClient()).from("committee_roster").select("id, email, full_name, suggested_role, position, emailed_at").eq("committee_id", chosen.row.committee_id).eq("status", "invited").order("created_at")
    : { data: [] };
  const places = (expected ?? []) as MemberPlace[];
  const needEmail = places.filter((p) => !p.email).length;
  const nameOf = new Map([...active, ...waiting].map((c) => [c.row.committee_id, c.row.name]));

  return (
    <>
      <PageHeader title="Committees" description="Every Student Committee side by side. Open one to see its semester and what is holding it back." />

      {open ? (
        <Section
          id="committee"
          title={open.row.name}
          description={[open.row.city, open.row.country].filter(Boolean).join(", ")}
          actions={
            <>
              <StatusChip label={open.standing.label} tone={open.standing.tone} />
              {report && report.status !== "draft" ? <ButtonLink href={`/officer/awareness/${report.id}`} variant="secondary" size="sm">Awareness report</ButtonLink> : null}
              <ButtonLink href="/officer/committees" variant="quiet" size="sm">
                <X aria-hidden /> Close
              </ButtonLink>
            </>
          }
        >
          <MetricGroup>
            <Metric label="Hours claimed" value={hours(Number(open.row.minutes_claimed))} context={plural(Number(open.row.logs), "log")} />
            <Metric label="On course" value={`${open.row.members_on_track}/${open.row.members}`} context="Members for 10 hours" />
            <Metric label="Attendance" value={pct(Number(open.row.attendance_present), Number(open.row.attendance_expected))} unit="%" context="60% needed" />
            <Metric label="Meetings held" value={open.row.meetings_held} context={open.row.last_meeting_on ? `Last on ${shortDate(open.row.last_meeting_on)}` : "None yet"} />
          </MetricGroup>
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <AreaChart label={`Hours claimed each month by ${open.row.name}`} points={months.map((m) => ({ label: monthName(m.month), value: Math.round(Number(m.minutes_claimed) / 6) / 10 }))} format={(n) => `${n} h`} height={190} />
            <div className="grid content-start gap-2">
              <h3 className="text-sm font-semibold">{open.standing.reasons.length ? "What to ask about" : "Every rule is met"}</h3>
              {open.standing.reasons.length ? (
                <ul role="list" className="grid gap-1.5 text-[0.8125rem] text-ink-2">
                  {open.standing.reasons.map((r) => (
                    <li key={r} className="flex items-start gap-2">
                      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-warn" aria-hidden />
                      {r}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="flex items-center gap-2 text-[0.8125rem] text-ink-2">
                  <Check className="size-4 text-pos" aria-hidden /> Meetings, service, attendance and evidence are all where they should be.
                </p>
              )}
            </div>
          </div>
          <div className="grid gap-3 border-t border-line pt-4">
            <div className="grid gap-0.5">
              <h3 className="text-sm font-semibold">{falling.length ? `Member engagement: ${falling.length} to follow up` : "Member engagement: nobody to follow up"}</h3>
              <p className="max-w-[72ch] text-[0.8125rem] text-ink-3">{PART_RULES.slice(0, 2).map((r) => `${r.label}: ${r.text.charAt(0).toLowerCase()}${r.text.slice(1)}`).join(" ")}</p>
            </div>
            {falling.length ? <PartList label="Members to follow up" people={falling} /> : null}
          </div>
          {officer.platform_role === "officer" ? (
            <div className="grid gap-2 border-t border-line pt-4">
              <h3 className="text-sm font-semibold">Who to talk to</h3>
              {talkTo.length ? (
                <ul role="list" className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
                  {talkTo.map((p) => (
                    <li key={p.id} className="grid min-w-0 gap-0.5">
                      <span className="text-ink">{p.name} <span className="text-ink-3">{p.title}</span></span>
                      {p.phone ? <a href={`tel:${p.phone.replace(/[^+\d]/g, "")}`} className="w-fit text-brand hover:underline">{p.phone}</a> : null}
                      {p.email ? <a href={`mailto:${p.email}`} className="w-fit max-w-full truncate text-brand hover:underline">{p.email}</a> : null}
                    </li>
                  ))}
                </ul>
              ) : <p className="text-[0.8125rem] text-ink-2">Nobody leads this committee on SCOS yet.</p>}
            </div>
          ) : null}
        </Section>
      ) : null}
      {unopened ? (
        <Section id="committee" title={unopened.row.name} description={[unopened.row.city, unopened.row.country].filter(Boolean).join(", ")} actions={<><StatusChip label="Not started" tone="neutral" /><ButtonLink href="/officer/committees" variant="quiet" size="sm">Close</ButtonLink></>}>
          <p className="max-w-[60ch] text-sm text-ink-2">Nobody has joined this committee on SCOS yet. Invite the chair first: they approve anyone who asks to join.</p>
        </Section>
      ) : null}
      {chosen && officer.platform_role === "officer" ? (
        <Section id="roster" title="Still to join" description={places.length ? `${plural(places.length, "person", "people")}${needEmail ? `, ${needEmail} still without an email` : ""}. Each has their role ready, and it is theirs when they sign in with Google.` : "Nobody is on the list. Add a name and email, then send the invitation."} actions={<InviteAll places={places} />}>
          <MemberPlaces places={places} mayNameChair committeeId={chosen.row.committee_id} />
          <details className="border-t border-line pt-3">
            <summary className="w-fit cursor-pointer text-sm font-medium text-brand hover:underline focus-visible:outline-2 focus-visible:outline-[var(--focus)]">Add someone</summary>
            <div className="max-w-xl pt-4"><PlaceForm mayNameChair committeeId={chosen.row.committee_id} /></div>
          </details>
        </Section>
      ) : null}
      {open && officer.platform_role === "officer" ? <SemesterPanel committeeId={open.row.committee_id} officer /> : null}

      <Section id="all" title="Side by side" description={plural(list.length, "active committee")} actions={<Segmented label="Show" items={FILTERS.map((f) => ({ href: f.key === "all" ? "/officer/committees" : `/officer/committees?show=${f.key}`, label: f.label, current: f.key === show }))} />}>
        {list.length ? <CommitteeTable items={list} reports={reportOf} parts={parts} /> : <EmptyState title="None right now">No active committee is in this group.</EmptyState>}
      </Section>

      {inTouch.length ? (
        <Section id="contacts" title="Contacts" description="Only SC Officers can see these. To invite one, open their committee and add them under Still to join.">
          <details>
            <summary className="w-fit cursor-pointer text-sm font-medium text-brand hover:underline focus-visible:outline-2 focus-visible:outline-[var(--focus)]">Show {plural(inTouch.length, "contact")}</summary>
            <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-x-8 lg:grid-cols-2">
              {[...inTouch].sort((a, b) => (nameOf.get(a.committee_id) ?? "").localeCompare(nameOf.get(b.committee_id) ?? "")).map((c) => (
                <li key={c.id} className="grid gap-0.5 border-b border-line py-2.5">
                  <span className="text-ink">{nameOf.get(c.committee_id) ?? "Committee"}</span>
                  <span className="text-[0.8125rem] text-ink-3">{c.full_name}, {c.title}</span>
                  <a href={`mailto:${c.email}`} className="w-fit max-w-full truncate text-[0.8125rem] text-brand hover:underline">{c.email}</a>
                </li>
              ))}
            </ul>
          </details>
        </Section>
      ) : null}

      {waiting.length ? (
        <Section id="not-started" title="Not started yet" description="On the programme's list, with no members or records this semester. Open one to invite its first people.">
          <ul role="list" className="flex flex-wrap gap-2">
            {waiting.map(({ row }) => (
              <li key={row.committee_id}>
                {row.slug ? (
                  <Link href={`/officer/committees?c=${row.slug}#committee`} className="inline-flex h-8 items-center rounded-full bg-surface-2 px-3 text-[0.8125rem] text-ink-2 transition-colors hover:text-ink">
                    {row.name.replace(/ Student Committee$/, "")}
                  </Link>
                ) : (
                  <span className="inline-flex h-8 items-center rounded-full bg-surface-2 px-3 text-[0.8125rem] text-ink-2">{row.name}</span>
                )}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}
