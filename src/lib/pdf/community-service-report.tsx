import { Document, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { hours, plainDate, plural, shortDate } from "@/lib/dates";
import { STAGE } from "@/lib/log-stages";
import { Letter, LINE, MUTED, sectionTitle } from "@/lib/pdf/letter";
import { Passage, PersonName } from "@/lib/pdf/person-name";

const s = StyleSheet.create({
  figures: { flexDirection: "row", borderBottom: `1 solid ${LINE}`, paddingBottom: 16 },
  figure: { width: "33.33%", paddingRight: 12 },
  value: { fontSize: 24, lineHeight: 1.2 },
  label: { fontSize: 9, color: MUTED, marginTop: 2 },
  tr: { flexDirection: "row", borderBottom: `1 solid ${LINE}`, paddingVertical: 6 },
  th: { fontSize: 8.5, color: MUTED },
  date: { width: 48 },
  what: { flex: 1, paddingRight: 10 },
  where: { width: 96, paddingRight: 8 },
  stage: { width: 86 },
  hours: { width: 40, textAlign: "right" },
  total: { flexDirection: "row", justifyContent: "space-between", paddingTop: 8, fontWeight: 600 },
  signs: { flexDirection: "row", justifyContent: "space-between", marginTop: 44 },
  sign: { width: "44%", borderTop: `1 solid ${MUTED}`, paddingTop: 5 },
  small: { fontSize: 9, color: MUTED },
});

export interface ServiceReportInput {
  memberName: string;
  position: string;
  joined: string | null;
  committeeName: string;
  periodStart: string | null;
  periodEnd: string | null;
  attendanceRate: number;
  chairName: string | null;
  secretaryName: string | null;
  activities: { date: string; title: string; category: string; location: string; virtual: boolean; stage: string; minutes: number }[];
}

export function ServiceReportDocument({ input }: { input: ServiceReportInput }) {
  const { activities } = input;
  const total = activities.reduce((n, a) => n + a.minutes, 0);
  const reviewed = activities.filter((a) => a.stage === "iou_reviewed").reduce((n, a) => n + a.minutes, 0);
  const period = input.periodStart && input.periodEnd ? `${plainDate(input.periodStart)} to ${plainDate(input.periodEnd)}` : "This semester";
  const small = { fontSize: 10, lineHeight: 1.45 };
  return (
    <Document title={`Service report, ${input.memberName}`} author={input.committeeName} creator="SCOS">
      <Letter committee={input.committeeName} title="Community service report" about={period}>
        <PersonName name={input.memberName} style={{ fontSize: 18, lineHeight: 1.3 }} />
        <Text style={[s.small, { marginBottom: 16 }]}>{[input.position, input.joined ? `joined ${plainDate(input.joined)}` : null].filter(Boolean).join(", ")}</Text>
        <View style={s.figures}>
          {[
            [hours(total), "Hours claimed"],
            [hours(reviewed), "Of those, reviewed by IOU"],
            [`${Math.round(input.attendanceRate)}%`, "Meeting attendance"],
          ].map(([value, label]) => (
            <View key={label} style={s.figure}>
              <Text style={s.value}>{value}</Text>
              <Text style={s.label}>{label}</Text>
            </View>
          ))}
        </View>

        <Text style={sectionTitle}>{plural(activities.length, "activity", "activities")}</Text>
        {activities.length ? (
          <View>
            <View style={s.tr} fixed>
              <Text style={[s.th, s.date]}>Date</Text>
              <Text style={[s.th, s.what]}>Activity</Text>
              <Text style={[s.th, s.where]}>Place</Text>
              <Text style={[s.th, s.stage]}>Stage</Text>
              <Text style={[s.th, s.hours]}>Hours</Text>
            </View>
            {activities.map((a, i) => (
              <View key={i} style={s.tr} wrap={false}>
                <Text style={s.date}>{shortDate(a.date)}</Text>
                <View style={s.what}>
                  <Passage text={a.title} style={small} />
                  <Text style={s.small}>{a.category}</Text>
                </View>
                <View style={s.where}>
                  <Passage text={a.virtual ? `${a.location} (online)` : a.location} style={small} />
                </View>
                <Text style={s.stage}>{STAGE[a.stage]?.label ?? "Logged"}</Text>
                <Text style={s.hours}>{hours(a.minutes)}</Text>
              </View>
            ))}
            <View style={s.total}>
              <Text>Total claimed</Text>
              <Text>{hours(total)}</Text>
            </View>
          </View>
        ) : (
          <Text style={s.small}>No service was logged in this period.</Text>
        )}

        <Text style={[s.small, { marginTop: 18 }]}>Hours are what the member claimed and the committee recorded. The university decides on community service credit, outside SCOS.</Text>
        <View style={s.signs} wrap={false}>
          {[
            [input.chairName, "Chair, signature and date"],
            [input.secretaryName, "Secretary, signature and date"],
          ].map(([name, label]) => (
            <View key={label} style={s.sign}>
              {name ? <PersonName name={name} style={small} /> : null}
              <Text style={s.small}>{label}</Text>
            </View>
          ))}
        </View>
      </Letter>
    </Document>
  );
}

export const buildCommunityServiceReport = (input: ServiceReportInput) => renderToBuffer(<ServiceReportDocument input={input} />);
