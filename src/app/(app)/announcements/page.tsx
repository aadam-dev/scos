import { Megaphone, PenLine } from "lucide-react";
import { ButtonLink, DataList, DataRow, EmptyState, PageHeader, Section, StatusChip } from "@/components/workspace";
import { messagesFor, reachOfAll } from "@/lib/announcement-data";
import { myState, needsMyReply, percent, type Reach } from "@/lib/announcements";
import { dayTime, whenText } from "@/lib/dates";
import { officerDesk } from "@/lib/officer-desk";
import { requireProfile } from "@/lib/profile";

export const metadata = { title: "Announcements | SCOS" };

export default async function AnnouncementsPage() {
  const profile = await requireProfile();
  const officer = officerDesk(profile);
  const admin = profile.role === "chair" || profile.role === "secretary";
  const [items, reach] = await Promise.all([messagesFor(profile.id, { officer, committeeId: profile.committee_id }), admin ? reachOfAll() : new Map<string, Reach>()]);
  const waiting = items.filter((m) => needsMyReply(m, m.mine));
  const rest = items.filter((m) => !waiting.includes(m));

  const rows = (list: typeof items, label: string) => (
    <DataList label={label}>
      {list.map((m) => {
        const state = myState(m, m.mine);
        const r = reach.get(m.id);
        return (
          <DataRow
            key={m.id}
            id={m.id}
            href={`/announcements/${m.id}`}
            title={m.title}
            meta={[m.scope === "global" ? "SC Officers" : "Our committee", m.happens_at ? `${dayTime(m.happens_at)} GMT` : whenText(m.published_at ?? m.created_at), admin && r ? `seen by ${percent(r.opened, r.sent)}% of our committee` : null]}
            status={<>{m.urgent && !m.withdrawn_at ? <StatusChip label="Urgent" tone="neg" /> : null}{state ? <StatusChip {...state} /> : null}</>}
          />
        );
      })}
    </DataList>
  );

  return (
    <>
      <PageHeader
        title="Announcements"
        description="News, invitations and questions from your committee and the SC Officers."
        actions={officer ? <ButtonLink href="/officer/messages">Messages you sent</ButtonLink> : admin ? <ButtonLink href="/announcements/new"><PenLine aria-hidden /> Write to the committee</ButtonLink> : null}
      />
      {waiting.length ? <Section id="waiting" title="Waiting for your reply">{rows(waiting, "Waiting for your reply")}</Section> : null}
      <Section id="news" title={waiting.length ? "Everything else" : "Latest"}>
        {rest.length ? rows(rest, "Announcements") : <EmptyState icon={<Megaphone />} title={waiting.length ? "Nothing else" : "No announcements yet"}>News from your chair or the SC Officers shows here, and you&apos;ll be told when there is some.</EmptyState>}
      </Section>
    </>
  );
}
