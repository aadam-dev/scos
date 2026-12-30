import { Document, Image, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { checkUrl, showCode } from "@/lib/certificate";
import { plainDate, plural, shortDate } from "@/lib/dates";
import { NAME_SAFE } from "@/lib/pdf/fonts";
import { INK, LINE, MUTED, NAVY } from "@/lib/pdf/letter";
import { Passage, PersonName } from "@/lib/pdf/person-name";
import { QrCode } from "@/lib/pdf/qr";
import { AFFIRMATION, exactHours, GRADED, GRADES, type ServiceForm } from "@/lib/service-form";

const s = StyleSheet.create({
  // No lineHeight on the page: it makes react-pdf drop what is pinned to the bottom.
  page: { fontFamily: NAME_SAFE, fontSize: 9.5, color: INK, paddingTop: 34, paddingHorizontal: 44, paddingBottom: 58 },
  over: { fontSize: 9, letterSpacing: 0.9, color: MUTED },
  title: { fontSize: 17, fontWeight: 600, lineHeight: 1.2, letterSpacing: -0.2, color: NAVY, marginTop: 3, marginBottom: 14 },
  group: { fontSize: 10.5, fontWeight: 600, color: NAVY, marginBottom: 5, marginTop: 11 },
  grid: { flexDirection: "row", flexWrap: "wrap", borderTopWidth: 1, borderLeftWidth: 1, borderColor: LINE },
  cell: { width: "50%", borderRightWidth: 1, borderBottomWidth: 1, borderColor: LINE, paddingHorizontal: 8, paddingTop: 5, paddingBottom: 6, minHeight: 34 },
  wide: { width: "100%" },
  label: { fontSize: 7.8, color: MUTED, marginBottom: 2.5 },
  row: { flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderColor: LINE, minHeight: 21 },
  mark: { width: 9, height: 9, borderWidth: 1, borderColor: "#8b94a5", borderRadius: 5, alignItems: "center", justifyContent: "center" },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: NAVY },
  box: { width: 9, height: 9, borderWidth: 1, borderColor: "#8b94a5", alignItems: "center", justifyContent: "center" },
  fill: { width: 5, height: 5, backgroundColor: NAVY },
  foot: { position: "absolute", bottom: 24, left: 44, right: 44, flexDirection: "row", justifyContent: "space-between", fontSize: 7.8, color: MUTED },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderColor: LINE, paddingVertical: 5 },
});
const value = { fontSize: 10, lineHeight: 1.35 };

function Cell({ label, text, wide = false }: { label: string; text: string; wide?: boolean }) {
  return <View style={wide ? [s.cell, s.wide] : s.cell}><Text style={s.label}>{label}</Text><Passage text={text} style={value} /></View>;
}
const Tick = ({ on, label }: { on: boolean; label: string }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginRight: 16 }}><View style={s.box}>{on ? <View style={s.fill} /> : null}</View><Text>{label}</Text></View>
);

/** IOU's supervisor evaluation form: every question and the affirmation in IOU's words, in a cleaner layout. */
export function SupervisorFormDocument({ form, signature }: { form: ServiceForm; signature: string }) {
  const grades = { relation: form.grade_relation, learning: form.grade_learning, quality: form.grade_quality };
  const foot = (
    <View style={s.foot} fixed>
      <Text>Filled in and signed in SCOS. Code {showCode(form.code!)}</Text>
      <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
    </View>
  );
  return (
    <Document title={`Supervisor evaluation form, ${form.student_name}`} author={form.supervisor_name ?? undefined} creator="SCOS">
      <Page size="A4" style={s.page}>
        <Text style={s.over}>INTERNATIONAL OPEN UNIVERSITY</Text>
        <Text style={s.title}>Community Service Supervisor Evaluation Form</Text>
        <View style={s.grid}>
          <Cell label="Student's Name" text={form.student_name} />
          <Cell label="Student's ID Number" text={form.student_number} />
          <View style={s.cell}><Text style={s.label}>Type of Community Service</Text><View style={{ flexDirection: "row", marginTop: 2 }}><Tick on={form.work_type !== "ground"} label="Online Work" /><Tick on={form.work_type !== "online"} label="Ground Work" /></View></View>
          <Cell label="Organization's Name" text={form.organisation} />
          <Cell label="Supervisor's Name" text={form.supervisor_name ?? ""} />
          <Cell label="Supervisor's Email" text={form.supervisor_email ?? ""} />
          <Cell label="Country" text={form.country} />
          <Cell label="City" text={form.city} />
          <Cell label="Starting Date" text={plainDate(form.starts_on)} />
          <Cell label="Ending Date" text={plainDate(form.ends_on)} />
          <Cell label="Total Hours Worked" text={exactHours(form.minutes)} wide />
          <Cell label="Student's Job Description" text={form.job_description} wide />
        </View>
        <View wrap={false}>
          <Text style={s.group}>Performance of the student</Text>
          <View style={[s.row, { borderTopWidth: 1 }]}>
            <Text style={{ width: "30%" }} />
            {Object.values(GRADES).map((g) => <Text key={g} style={{ width: "14%", textAlign: "center", fontSize: 8.5, color: MUTED }}>{g}</Text>)}
          </View>
          {Object.entries(GRADED).map(([key, label]) => (
            <View key={key} style={s.row}>
              <Text style={{ width: "30%" }}>{label}</Text>
              {Object.keys(GRADES).map((g) => <View key={g} style={{ width: "14%", alignItems: "center" }}><View style={s.mark}>{grades[key as keyof typeof grades] === g ? <View style={s.dot} /> : null}</View></View>)}
            </View>
          ))}
        </View>
        <View wrap={false}>
          <Text style={s.group}>Additional Remarks</Text>
          <Passage text={form.remarks ?? "None."} style={{ fontSize: 9.5, lineHeight: 1.4 }} />
        </View>
        <View wrap={false} style={{ marginTop: 14, borderTopWidth: 1, borderColor: LINE, paddingTop: 11 }}>
          <Text>{AFFIRMATION}</Text>
          <View style={{ flexDirection: "row", alignItems: "flex-end", marginTop: 6 }}>
            <View style={{ width: "46%" }}>
              <View style={{ height: 58, justifyContent: "flex-end" }}>
                {/* eslint-disable-next-line jsx-a11y/alt-text -- a PDF image has no alt */}
                <Image src={{ data: Buffer.from(signature, "base64"), format: "png" }} style={{ height: 56, objectFit: "contain", objectPosition: "left bottom" }} />
              </View>
              <View style={{ borderTopWidth: 1, borderColor: INK, paddingTop: 4 }}><Text style={s.label}>Signature of Supervisor</Text><PersonName name={form.supervisor_name ?? ""} style={{ fontSize: 9.5, lineHeight: 1.3 }} /></View>
            </View>
            <View style={{ width: "24%", marginLeft: 20 }}>
              <Text style={{ marginBottom: 4 }}>{plainDate(form.signed_at!)}</Text>
              <View style={{ borderTopWidth: 1, borderColor: INK, paddingTop: 4 }}><Text style={s.label}>Date</Text><Text> </Text></View>
            </View>
            <View style={{ marginLeft: "auto", alignItems: "center" }}><QrCode text={checkUrl(form.code!)} width={58} /><Text style={{ fontSize: 7.2, color: MUTED, marginTop: 3 }}>Scan to check</Text></View>
          </View>
        </View>
        {foot}
      </Page>
      {form.activities.length ? (
        <Page size="A4" style={s.page} wrap>
          <Text style={s.title}>Activities behind the hours</Text>
          <Text style={{ fontSize: 9.5, lineHeight: 1.4, color: MUTED, marginBottom: 10 }}>{plural(form.activities.length, "activity", "activities")} from the student&apos;s logbook. Meetings are taken from the attendance register. Photos or files for the rest are kept in SCOS and can be shown to IOU.</Text>
          <View style={[s.tr, { borderTopWidth: 1 }]} fixed>
            <Text style={{ width: "14%", color: MUTED }}>Date</Text><Text style={{ width: "46%", color: MUTED }}>Activity</Text><Text style={{ width: "30%", color: MUTED }}>Kind</Text><Text style={{ width: "10%", color: MUTED, textAlign: "right" }}>Hours</Text>
          </View>
          {form.activities.map((a) => (
            <View key={a.id} style={s.tr} wrap={false}>
              <Text style={{ width: "14%" }}>{shortDate(a.date)}</Text>
              <View style={{ width: "46%", paddingRight: 8 }}><Passage text={a.title} style={{ fontSize: 9.5, lineHeight: 1.3 }} /></View>
              <Text style={{ width: "30%", paddingRight: 8 }}>{a.kind}</Text>
              <Text style={{ width: "10%", textAlign: "right" }}>{exactHours(a.minutes)}</Text>
            </View>
          ))}
          <View style={[s.tr, { justifyContent: "space-between" }]} wrap={false}><Text style={{ fontWeight: 600 }}>Total</Text><Text style={{ fontWeight: 600 }}>{exactHours(form.minutes)}</Text></View>
          {foot}
        </Page>
      ) : null}
    </Document>
  );
}

export const buildSupervisorForm = (form: ServiceForm, signature: string) => renderToBuffer(<SupervisorFormDocument form={form} signature={signature} />);
