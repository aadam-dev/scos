import { Document, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { hours, plainDate } from "@/lib/dates";
import { Letter, LINE, MUTED, sectionTitle } from "@/lib/pdf/letter";
import { Passage, PersonName } from "@/lib/pdf/person-name";
import { attendanceOf, reached, type SemesterFigures } from "@/lib/semester";

const s = StyleSheet.create({
  figures: { flexDirection: "row", borderBottom: `1 solid ${LINE}`, paddingBottom: 16 },
  figure: { width: "25%", paddingRight: 10 },
  value: { fontSize: 24, lineHeight: 1.2 },
  label: { fontSize: 9, color: MUTED, marginTop: 2 },
  tr: { flexDirection: "row", borderBottom: `1 solid ${LINE}`, paddingVertical: 6 },
  th: { fontSize: 8.5, color: MUTED },
  name: { flex: 1, paddingRight: 10 },
  num: { width: 66, textAlign: "right" },
  met: { width: 92, textAlign: "right" },
  small: { fontSize: 9, color: MUTED },
});
const body = { fontSize: 10, lineHeight: 1.45 };

export interface SemesterRecordInput {
  committee: string;
  from: string;
  to: string;
  closedBy: string;
  closedOn: string;
  note: string | null;
  figures: SemesterFigures;
}

export function SemesterRecordDocument({ input }: { input: SemesterRecordInput }) {
  const f = input.figures;
  return (
    <Document title={`Semester record, ${input.committee}`} author={input.committee} creator="SCOS">
      <Letter committee={input.committee} title="Semester record" about={`${plainDate(input.from)} to ${plainDate(input.to)}`}>
        <View style={s.figures}>
          {[
            [hours(f.claimed), "Hours claimed"],
            [hours(f.reviewed), "Of those, reviewed by IOU"],
            [String(f.meetings), "Meetings held"],
            [`${f.people.filter(reached).length} of ${f.people.length}`, "Reached 10 h and 60%"],
          ].map(([value, label]) => (
            <View key={label} style={s.figure}>
              <Text style={s.value}>{value}</Text>
              <Text style={s.label}>{label}</Text>
            </View>
          ))}
        </View>

        {input.note ? (
          <View>
            <Text style={sectionTitle}>From the committee</Text>
            <Passage text={input.note} style={body} />
          </View>
        ) : null}

        <Text style={sectionTitle}>Members</Text>
        <View>
          <View style={s.tr} fixed>
            <Text style={[s.th, s.name]}>Name</Text>
            <Text style={[s.th, s.num]}>Claimed</Text>
            <Text style={[s.th, s.num]}>Reviewed</Text>
            <Text style={[s.th, s.num]}>Attendance</Text>
            <Text style={[s.th, s.met]}>10 h and 60%</Text>
          </View>
          {f.people.map((p, i) => {
            const came = attendanceOf(p);
            return (
              <View key={i} style={s.tr} wrap={false}>
                <View style={s.name}>
                  <PersonName name={p.name} style={body} />
                </View>
                <Text style={s.num}>{hours(p.claimed)} h</Text>
                <Text style={s.num}>{hours(p.reviewed)} h</Text>
                <Text style={s.num}>{came === null ? "No record" : `${came}%`}</Text>
                <Text style={s.met}>{reached(p) ? "Reached" : "Not reached"}</Text>
              </View>
            );
          })}
        </View>

        {f.kinds.length ? (
          <View wrap={false}>
            <Text style={sectionTitle}>What the service was</Text>
            {f.kinds.map((k) => (
              <View key={k.label} style={s.tr}>
                <Text style={s.name}>{k.label}</Text>
                <Text style={s.num}>{hours(k.minutes)} h</Text>
              </View>
            ))}
          </View>
        ) : null}

        <Text style={[s.small, { marginTop: 18 }]}>
          Closed by {input.closedBy} on {plainDate(input.closedOn)}. {f.logs_with_evidence} of {f.logs} logs have evidence. Hours are what members claimed and the committee recorded. The university decides on community service credit, outside SCOS.
        </Text>
      </Letter>
    </Document>
  );
}

export const buildSemesterRecord = (input: SemesterRecordInput) => renderToBuffer(<SemesterRecordDocument input={input} />);
