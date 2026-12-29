import { Document, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { plainDate } from "@/lib/dates";
import type { StructuredMinutes } from "@/lib/meeting-minutes";
import { Letter, LINE, MUTED, sectionTitle } from "@/lib/pdf/letter";
import { hasArabic, Passage, PersonName } from "@/lib/pdf/person-name";

const text = { fontSize: 10, lineHeight: 1.5 };
const s = StyleSheet.create({
  item: { borderTop: `1 solid ${LINE}`, marginTop: 14, paddingTop: 2 },
  row: { flexDirection: "row", marginBottom: 5 },
  label: { width: 76, fontSize: 9, lineHeight: 1.6, color: MUTED },
  value: { flex: 1 },
});

export type MeetingMinutesPdfInput = {
  committeeName: string;
  meetingTitle: string;
  /** Already written out for people, in the committee's time zone. */
  scheduledAt: string;
  location: string;
  publishedAt: string;
  secretaryName: string;
  attendees: string[];
  excused?: string[];
  absent?: string[];
  nameOf?: (id: string) => string | null;
  summary: string;
  structured: StructuredMinutes;
};

function Row({ label, value }: { label: string; value?: string }) {
  if (!value?.trim()) return null;
  return (
    <View style={s.row}>
      <Text style={s.label}>{label}</Text>
      <View style={s.value}>
        <Passage text={value.trim()} style={text} />
      </View>
    </View>
  );
}

const Title = ({ children }: { children: string }) =>
  hasArabic(children) ? <PersonName name={children} style={{ fontSize: 13, lineHeight: 1.3, marginTop: 20, marginBottom: 6 }} /> : <Text style={sectionTitle}>{children}</Text>;

export function MinutesDocument({ input }: { input: MeetingMinutesPdfInput }) {
  const { structured } = input;
  return (
    <Document title={`Minutes, ${input.meetingTitle}`} author={input.committeeName} creator="SCOS">
      <Letter committee={input.committeeName} title="Meeting minutes" about={input.meetingTitle}>
        <Row label="When" value={input.scheduledAt} />
        <Row label="Where" value={input.location} />
        <Row label="Present" value={input.attendees.join(", ") || "Not recorded"} />
        <Row label="Apologies" value={input.excused?.join(", ")} />
        <Row label="Absent" value={input.absent?.join(", ")} />
        <Row label="Minutes by" value={`${input.secretaryName}, published ${input.publishedAt}`} />
        {(structured.agenda_items ?? []).map((item) => (
          <View key={item.order} style={s.item}>
            <Title>{`${item.order}. ${item.topic}`}</Title>
            <Row label="Speaker" value={item.speaker} />
            <Row label="Time" value={item.time_noted} />
            <Row label="Discussion" value={item.discussion} />
            <Row label="Decisions" value={item.decisions} />
            <Row label="To do" value={item.action_items} />
            <Row label="Who, by when" value={[item.action_owner ? input.nameOf?.(item.action_owner) : null, item.action_due ? plainDate(item.action_due) : null].filter(Boolean).join(", ")} />
          </View>
        ))}
        {structured.closing_notes?.trim() ? (
          <View style={s.item}>
            <Title>Closing notes</Title>
            <Passage text={structured.closing_notes} style={text} />
          </View>
        ) : null}
        {/* The summary repeats the items above, so it is only needed when they say nothing. */}
        {!(structured.agenda_items ?? []).some((i) => i.discussion?.trim()) && input.summary ? (
          <View style={s.item}>
            <Title>Summary</Title>
            <Passage text={input.summary} style={text} />
          </View>
        ) : null}
      </Letter>
    </Document>
  );
}

export const buildMeetingMinutesPdf = (input: MeetingMinutesPdfInput) => renderToBuffer(<MinutesDocument input={input} />);
