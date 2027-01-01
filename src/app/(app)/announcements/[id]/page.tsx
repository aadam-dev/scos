import { notFound } from "next/navigation";
import { CalendarClock, ExternalLink } from "lucide-react";
import { withdrawAnnouncement } from "@/actions/announcements";
import { MarkOpened } from "@/components/announcements/mark-opened";
import { ReachBar } from "@/components/announcements/reach-bar";
import { Remind } from "@/components/announcements/remind";
import { ReplyCard } from "@/components/announcements/reply-card";
import { ShareButton } from "@/components/share/share-button";
import { ActionForm } from "@/components/ui/action-form";
import { ButtonLink, EmptyState, Metric, MetricGroup, PageHeader, Section, Segmented, StatusChip, TwoColumn, WButton, buttonClass } from "@/components/workspace";
import { reachByCommittee } from "@/lib/announcement-data";
import { REPLIES, audienceLabel, isOpen, percent, waitingFor, type Message, type Receipt } from "@/lib/announcements";
import { dayTime, plural, shortDate, whenText } from "@/lib/dates";
import { requireProfile } from "@/lib/profile";
import { shareText } from "@/lib/share-text";
import { siteUrl } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Announcement | SCOS" };
const short = (n: string) => n.replace(/ Student Committee$/, "");
type Person = Receipt & { profile_id: string; committee_id: string | null; reminders: number; profiles: { full_name: string } | null; committees: { name: string } | null };

export default async function AnnouncementPage({ params, searchParams }: PageProps<"/announcements/[id]">) {
  const [{ id }, query, profile] = await Promise.all([params, searchParams, requireProfile()]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await createClient();
  const [{ data }, receipt] = await Promise.all([
    db.from("announcements").select("*").eq("id", id).maybeSingle(),
    db.from("announcement_recipients").select("opened_at, reply, note, replied_at").eq("announcement_id", id).eq("profile_id", profile.id).maybeSingle(),
  ]);
  if (!data) notFound();
  const m = data as Message;
  const mine = receipt.data as Receipt | null;
  const officer = profile.platform_role === "officer" || profile.sandbox_view === "officer";
  const admin = profile.role === "chair" || profile.role === "secretary";
  const canManage = m.scope === "global" ? officer : admin && m.committee_id === profile.committee_id;
  const open = isOpen(m);

  const committees = officer || admin ? (await reachByCommittee(id)).sort((a, b) => waitingFor(m.ask, b) - waitingFor(m.ask, a) || a.name.localeCompare(b.name)) : [];
  const total = committees.reduce((t, c) => ({ sent: t.sent + c.sent, opened: t.opened + c.opened, replied: t.replied + c.replied, yes: t.yes + c.yes, maybe: t.maybe + c.maybe, no: t.no + c.no, day: t.day + c.opened_in_a_day }), { sent: 0, opened: 0, replied: 0, yes: 0, maybe: 0, no: 0, day: 0 });
  const left = waitingFor(m.ask, total);
  const only = committees.find((c) => c.committee_id && c.committee_id === query.committee)?.committee_id ?? null;
  const show = query.show === "replied" ? "replied" : "waiting";
  let people: Person[] = [];
  if (total.sent) {
    let q = db.from("announcement_recipients").select("profile_id, committee_id, opened_at, reply, note, replied_at, reminders, profiles(full_name), committees(name)").eq("announcement_id", id);
    if (only) q = q.eq("committee_id", only);
    q = m.ask === "none" ? (show === "waiting" ? q.is("opened_at", null) : q.not("opened_at", "is", null)) : show === "waiting" ? q.is("replied_at", null) : q.not("replied_at", "is", null);
    people = ((await q.order("replied_at", { ascending: false, nullsFirst: false }).order("profile_id").limit(200)).data ?? []) as unknown as Person[];
  }
  const link = (next: { show?: string; committee?: string | null }) => {
    const p = new URLSearchParams({ show: next.show ?? show });
    const c = next.committee === undefined ? only : next.committee;
    if (c) p.set("committee", c);
    return `/announcements/${id}?${p}#people`;
  };
  const canRemind = !m.withdrawn_at && left > 0 && !(m.happens_at && !open && m.ask === "coming");
  const share = <ShareButton label={m.title} text={shareText({ title: m.title, body: m.body, startsAt: m.happens_at, joinUrl: m.link, pageUrl: siteUrl(`/announcements/${m.id}`), from: m.scope === "global" ? "IOU SC Officers" : null })} />;

  const message = (
    <>
      <Section id="message" title={m.scope === "global" ? "From the SC Officers" : "From our committee"} description={whenText(m.published_at ?? m.created_at)} actions={<>{m.urgent ? <StatusChip label="Urgent" tone="neg" /> : null}{m.withdrawn_at ? <StatusChip label="Withdrawn" tone="neutral" /> : null}</>}>
        {m.happens_at ? <p className="flex items-center gap-2 font-medium text-ink"><CalendarClock className="size-4 text-brand" aria-hidden /> {dayTime(m.happens_at)} GMT</p> : null}
        <p className="max-w-[65ch] text-[0.9375rem] leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap text-ink">{m.body}</p>
        {m.link ? <a href={m.link} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "md", "justify-self-start")}><ExternalLink aria-hidden /> {m.ask === "coming" ? "Join" : "Open the link"}</a> : null}
      </Section>
      {mine && m.ask !== "none" && !m.withdrawn_at ? (
        <Section id="reply" title={{ coming: "Can you come?", confirm: "Please confirm", answer: "Your answer" }[m.ask]} description={open && m.reply_by ? `Reply by ${shortDate(m.reply_by)}. You can change it later.` : undefined}>
          {open ? <ReplyCard id={m.id} ask={m.ask} mine={mine} /> : <p className="text-sm text-ink-2">{mine.reply ? `You said ${REPLIES[mine.reply].toLowerCase()}. ` : ""}Replies are closed.</p>}
        </Section>
      ) : null}
    </>
  );

  if (!total.sent)
    return (
      <div className="mx-auto max-w-3xl">
        <MarkOpened id={m.id} />
        <PageHeader title={m.title} actions={<ButtonLink href="/announcements" variant="quiet">All announcements</ButtonLink>} />
        {message}
      </div>
    );

  return (
    <>
      {mine ? <MarkOpened id={m.id} /> : null}
      <PageHeader title={m.title} description={canManage ? `Sent to ${audienceLabel(m).toLowerCase()}, ${plural(total.sent, "person", "people")}.` : undefined} actions={<ButtonLink href={officer && m.scope === "global" ? "/officer/messages" : "/announcements"} variant="quiet">{officer && m.scope === "global" ? "All messages" : "All announcements"}</ButtonLink>} />
      {query.sent ? (
        <div role="status" className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-card bg-pos-tint px-4 py-3 text-sm text-ink">
          <span><strong className="font-medium">Sent to {plural(total.sent, "person", "people")}.</strong> For anyone who isn&apos;t on SCOS yet, share it on WhatsApp too.</span>{share}
        </div>
      ) : null}
      <TwoColumn
        main={
          <>
            <Section id="reach" title={officer && m.scope === "global" ? "Who it has reached" : "Our committee"} actions={canRemind ? <Remind id={m.id} label={`Remind ${left}`} name={`Remind the ${left} still to act`} /> : left === 0 ? <StatusChip label={m.ask === "none" ? "Everyone has seen it" : "Everyone replied"} tone="pos" /> : null}>
              <MetricGroup>
                <Metric label="Seen" value={`${percent(total.opened, total.sent)}%`} size="lg" context={`${total.opened} of ${total.sent}, ${total.day} within a day`} />
                {m.ask === "none" ? <Metric label="Not opened yet" value={left} /> : <Metric label="Replied" value={`${percent(total.replied, total.sent)}%`} context={`${left} still to reply`} />}
                {m.ask === "coming" ? <Metric label="Coming" value={total.yes} context={`${total.maybe} maybe, ${total.no} can't`} /> : null}
              </MetricGroup>
            </Section>
            {committees.length > 1 ? (
              <Section id="committees" title="By committee" description="Those with most people still to act come first.">
                <ul role="list" className="grid divide-y divide-line">
                  {committees.map((c) => (
                    <li key={c.committee_id ?? "none"} className="grid items-center gap-x-6 gap-y-2.5 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_6.5rem]">
                      <a href={link({ committee: c.committee_id })} className="truncate font-medium text-ink hover:text-brand">{short(c.name)}</a>
                      <span className="grid gap-0.5"><span className="text-xs text-ink-3">Seen</span><ReachBar part={c.opened} whole={c.sent} label={`${short(c.name)}, seen`} /></span>
                      {m.ask === "none" ? <span className="hidden sm:block" /> : <span className="grid gap-0.5"><span className="text-xs text-ink-3">Replied</span><ReachBar part={c.replied} whole={c.sent} label={`${short(c.name)}, replied`} /></span>}
                      <span className="sm:justify-self-end">{canRemind && c.committee_id && waitingFor(m.ask, c) ? <Remind id={m.id} committee={c.committee_id} quiet label="Remind" name={`Remind ${short(c.name)}`} /> : null}</span>
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}
            <Section id="people" title="People" description={only ? short(committees.find((c) => c.committee_id === only)!.name) : undefined} actions={<>{only ? <ButtonLink href={link({ committee: null })} variant="quiet" size="sm">All committees</ButtonLink> : null}<Segmented label="People" items={[{ href: link({ show: "waiting" }), label: m.ask === "none" ? "Not opened" : "No reply yet", current: show === "waiting" }, { href: link({ show: "replied" }), label: m.ask === "none" ? "Seen" : "Replied", current: show === "replied" }]} /></>}>
              {people.length ? (
                <ul role="list" className="grid divide-y divide-line">
                  {people.map((p) => (
                    <li key={p.profile_id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
                      <div className="grid min-w-0 gap-0.5"><p className="font-medium text-ink">{p.profiles?.full_name || "A member"}</p>{committees.length > 1 && !only && p.committees ? <p className="text-xs text-ink-3">{short(p.committees.name)}</p> : null}{p.note ? <p className="max-w-[60ch] text-sm [overflow-wrap:anywhere] text-ink-2">{p.note}</p> : null}</div>
                      <span className="flex items-center gap-2 text-xs text-ink-3">{p.reminders && !p.replied_at ? `Reminded ${p.reminders === 1 ? "once" : `${p.reminders} times`}` : null}{p.reply ? <StatusChip label={REPLIES[p.reply]} tone={p.reply === "maybe" || p.reply === "no" ? "neutral" : "pos"} /> : p.opened_at ? <StatusChip label="Seen" tone="brand" /> : <StatusChip label="Not opened" tone="neutral" />}</span>
                    </li>
                  ))}
                </ul>
              ) : <EmptyState title={show === "waiting" ? "Nobody is left" : "Nobody yet"} />}
              {people.length === 200 ? <p className="text-[0.8125rem] text-ink-3">Showing the first 200. Open a committee above to see its people.</p> : null}
            </Section>
          </>
        }
        side={
          <>
            {message}
            {canManage && !m.withdrawn_at ? (
              <Section id="more" title="More">
                <div className="flex flex-wrap items-start gap-2">
                  {share}
                  <ActionForm action={withdrawAnnouncement}><input type="hidden" name="id" value={m.id} /><WButton type="submit" variant="quiet" size="sm">Withdraw it</WButton></ActionForm>
                </div>
                <p className="text-[0.8125rem] text-ink-3">Withdrawing hides the message from everyone and clears unread notices. Emails already sent stay sent.</p>
              </Section>
            ) : null}
          </>
        }
      />
    </>
  );
}
