import { redirect } from "next/navigation";
import { PenLine, Send } from "lucide-react";
import { ReachBar } from "@/components/announcements/reach-bar";
import { ButtonLink, DataList, DataRow, EmptyState, Metric, MetricGroup, PageHeader, Section, StatusChip, TwoColumn } from "@/components/workspace";
import { audienceSizes, committeesKeepingUp, messagesFor, reachOfAll } from "@/lib/announcement-data";
import { ASKS, audienceLabel, isOpen, percent, waitingFor } from "@/lib/announcements";
import { plural, whenText } from "@/lib/dates";
import { requireOfficerProfile } from "@/lib/officer";

export const metadata = { title: "Messages - Officer console" };
const none = { sent: 0, opened: 0, replied: 0, yes: 0, maybe: 0, no: 0 };

export default async function OfficerMessagesPage() {
  const officer = await requireOfficerProfile();
  if (officer.platform_role !== "officer") redirect("/announcements");
  const [messages, reach, keeping, sizes] = await Promise.all([messagesFor(officer.id, { sentOnly: true }), reachOfAll(), committeesKeepingUp(90), audienceSizes(officer.id)]);
  const since = new Date().getTime() - 90 * 86_400_000;
  const recent = messages.filter((m) => !m.withdrawn_at && new Date(m.published_at ?? m.created_at).getTime() > since);
  const total = keeping.reduce((t, c) => ({ sent: t.sent + c.sent, opened: t.opened + c.opened, asked: t.asked + c.asked, replied: t.replied + c.replied }), { sent: 0, opened: 0, asked: 0, replied: 0 });
  const unanswered = recent.filter((m) => isOpen(m)).reduce((n, m) => n + waitingFor(m.ask, reach.get(m.id) ?? none), 0);
  const empty = sizes.committees.filter((c) => !c.people).length;
  const columns = [{ label: "Seen" }, { label: "Replied" }];
  const slowest = [...keeping].sort((a, b) => a.opened / a.sent - b.opened / b.sent || b.sent - a.sent);

  return (
    <>
      <PageHeader title="Messages" description="Everything the officers sent, who has seen it, and who still owes a reply." actions={<ButtonLink href="/officer/messages/new"><PenLine aria-hidden /> Write a message</ButtonLink>} />
      {messages.length ? (
        <>
          <Section id="overview" title="The last 90 days">
            <MetricGroup>
              <Metric label="Seen" value={total.sent ? `${percent(total.opened, total.sent)}%` : null} size="lg" context={`${total.opened.toLocaleString("en-GB")} of ${total.sent.toLocaleString("en-GB")} opened`} />
              <Metric label="Replied" value={total.asked ? `${percent(total.replied, total.asked)}%` : null} context="Of those asked to" />
              <Metric label="Replies still to come" value={unanswered} context="On messages still open" />
              <Metric label="People you can reach" value={sizes.everyone} context={empty ? `${plural(empty, "committee has", "committees have")} nobody on SCOS yet` : "In every committee"} />
            </MetricGroup>
          </Section>
          <TwoColumn
            main={
              <Section id="sent" title="Sent">
                <DataList label="Messages sent" metrics={columns}>
                  {messages.map((m) => {
                    const r = reach.get(m.id) ?? none;
                    const left = waitingFor(m.ask, r);
                    return (
                      <DataRow
                        key={m.id}
                        id={m.id}
                        href={`/announcements/${m.id}`}
                        title={<span className="line-clamp-2 whitespace-normal">{m.title}</span>}
                        meta={[ASKS.find((a) => a.key === m.ask)!.label, audienceLabel(m), whenText(m.published_at ?? m.created_at)]}
                        columns={columns}
                        metrics={[{ value: `${percent(r.opened, r.sent)}%`, sub: `${r.opened} of ${r.sent}` }, m.ask === "none" ? null : { value: `${percent(r.replied, r.sent)}%`, sub: `${r.replied} of ${r.sent}` }]}
                        status={m.withdrawn_at ? <StatusChip label="Withdrawn" tone="neutral" /> : m.urgent ? <StatusChip label="Urgent" tone="neg" /> : left === 0 && r.sent ? <StatusChip label="Complete" tone="pos" /> : null}
                      />
                    );
                  })}
                </DataList>
              </Section>
            }
            side={
              <Section id="committees" title="How committees keep up" description="Share of your messages opened, lowest first.">
                <ul role="list" className="grid gap-4">
                  {slowest.slice(0, 12).map((c) => (
                    <li key={c.committee_id ?? "none"} className="grid gap-1"><span className="truncate text-sm font-medium text-ink">{c.name.replace(/ Student Committee$/, "")}</span><ReachBar part={c.opened} whole={c.sent} label={`${c.name}, opened`} /></li>
                  ))}
                </ul>
              </Section>
            }
          />
        </>
      ) : (
        <Section id="sent" title="Sent"><EmptyState icon={<Send />} title="Nothing sent yet" action={<ButtonLink href="/officer/messages/new" size="sm">Write the first one</ButtonLink>}>Write once instead of posting in every WhatsApp group. SCOS shows who saw it, from which committee, and reminds the rest.</EmptyState></Section>
      )}
    </>
  );
}
