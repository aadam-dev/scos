import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import { hours, monthName, plural, shortDate } from "@/lib/dates";
import { NAME_SAFE } from "@/lib/pdf/fonts";
import { PersonName } from "@/lib/pdf/person-name";
import { PACK_NOTES, periodText, shortName, type ReportPack } from "@/lib/report-pack-model";
import { fallingText } from "@/lib/taking-part";
import { pct, STANDING_RULES } from "@/lib/standing";

/** The semester report pack for officers and the university: cover, summary, committees, Awareness Month, notes. */

const BLUE = "#1f6fd4";
const NAVY = "#12386f";
const INK = "#12141a";
const MUTED = "#555d6e";
const LINE = "#e3e6ec";
const TONE = { well: "#1c7a45", watch: "#9a5b00", quiet: "#b3261e", not_started: MUTED } as const;

const s = StyleSheet.create({
  // No lineHeight here: on a page it makes react-pdf drop everything pinned to the bottom, so `body` sets it.
  page: { paddingTop: 52, paddingBottom: 56, paddingHorizontal: 48, fontSize: 10, color: INK, fontFamily: NAME_SAFE },
  header: { position: "absolute", top: 24, left: 48, right: 48, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: MUTED },
  footer: { position: "absolute", bottom: 26, left: 48, right: 48, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: MUTED },
  // lineHeight is worked out from this box's own fontSize and handed down, so both are needed.
  body: { fontSize: 10, lineHeight: 1.45 },
  cover: { fontSize: 10, color: INK, fontFamily: NAME_SAFE },
  coverBand: { backgroundColor: NAVY, color: "#ffffff", height: 430, paddingHorizontal: 48, paddingTop: 56, paddingBottom: 40, justifyContent: "space-between" },
  kicker: { fontSize: 11 },
  coverTitle: { fontSize: 44, fontWeight: 600, lineHeight: 1.1 },
  coverSub: { fontSize: 15, marginTop: 12 },
  coverFigures: { flexDirection: "row", paddingHorizontal: 48, paddingTop: 40 },
  coverFigure: { width: "33.33%", paddingRight: 12 },
  coverMeta: { position: "absolute", bottom: 48, left: 48, right: 48, fontSize: 10, color: MUTED, borderTop: `1 solid ${LINE}`, paddingTop: 12 },
  h1: { fontSize: 18, fontWeight: 600, marginBottom: 8, lineHeight: 1.2 },
  h2: { fontSize: 12, fontWeight: 600, marginTop: 18, marginBottom: 6 },
  lead: { fontSize: 11, marginBottom: 4 },
  muted: { fontSize: 9, color: MUTED },
  figures: { flexDirection: "row", flexWrap: "wrap", marginTop: 12, borderTop: `1 solid ${LINE}` },
  figure: { width: "33.33%", paddingVertical: 10, paddingRight: 10, borderBottom: `1 solid ${LINE}` },
  figureValue: { fontSize: 20, lineHeight: 1.2 },
  figureLabel: { fontSize: 9, color: MUTED },
  tr: { flexDirection: "row", alignItems: "flex-start", borderBottom: `1 solid ${LINE}`, paddingVertical: 5 },
  cell: { fontSize: 8.5, paddingRight: 6 },
  right: { textAlign: "right" },
  bold: { fontWeight: 600 },
  bar: { height: 9, backgroundColor: BLUE, borderRadius: 1.5 },
  note: { flexDirection: "row", marginBottom: 5 },
});

export interface PackPdfInput {
  pack: ReportPack;
  preparedBy: string;
  generatedAt: string;
}

const num = (n: number) => n.toLocaleString("en-GB");
const percent = (v: number | null) => (v === null ? "-" : `${v}%`);

interface Col {
  label: string;
  width?: number;
  right?: boolean;
}
function Table({ cols, rows, total }: { cols: Col[]; rows: { key: string; cells: ReactNode[] }[]; total?: ReactNode[] }) {
  const cell = (c: Col) => [s.cell, c.width ? { width: c.width } : { flex: 1 }, ...(c.right ? [s.right] : [])];
  const line = (cells: ReactNode[], bold = false) =>
    cells.map((v, i) =>
      typeof v === "string" || typeof v === "number" ? (
        <Text key={i} style={[...cell(cols[i]!), ...(bold ? [s.bold] : [])]}>
          {v}
        </Text>
      ) : (
        <View key={i} style={cell(cols[i]!)}>
          {v}
        </View>
      ),
    );
  return (
    <View>
      <View style={s.tr} fixed>
        {cols.map((c) => (
          <Text key={c.label} style={[...cell(c), { color: MUTED }]}>
            {c.label}
          </Text>
        ))}
      </View>
      {rows.map((r) => (
        <View key={r.key} style={s.tr} wrap={false}>
          {line(r.cells)}
        </View>
      ))}
      {total ? (
        <View style={s.tr} wrap={false}>
          {line(total, true)}
        </View>
      ) : null}
    </View>
  );
}

/** Labelled bars: they read the same in black and white, and no number hides behind a colour. */
function Bars({ rows }: { rows: { label: string; value: number; text: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <View>
      {rows.map((r) => (
        <View key={r.label} style={{ flexDirection: "row", alignItems: "center", marginBottom: 6 }} wrap={false}>
          <Text style={{ width: 78, fontSize: 9, lineHeight: 1 }}>{r.label}</Text>
          <View style={{ flex: 1 }}>{r.value > 0 ? <View style={[s.bar, { width: `${Math.max(1, (r.value / max) * 100)}%` }]} /> : null}</View>
          <Text style={{ width: 130, fontSize: 9, lineHeight: 1, textAlign: "right" }}>{r.text}</Text>
        </View>
      ))}
    </View>
  );
}

function Sheet({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Page size="A4" style={s.page} wrap>
      <View style={s.header} fixed>
        <Text>IOU Student Committees</Text>
        <Text>{title}</Text>
      </View>
      <View style={s.body}>{children}</View>
      <View style={s.footer} fixed>
        <Text>Made with SCOS. Hours are claimed; IOU gives final approval.</Text>
        <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
      </View>
    </Page>
  );
}

function PackDocument({ pack, preparedBy, generatedAt }: PackPdfInput) {
  const { totals, committees, months, kinds, awareness } = pack;
  const period = periodText(pack.period);
  const figures = [
    { label: "Service hours claimed", value: hours(totals.minutes_claimed) },
    { label: "Hours reviewed by IOU", value: hours(totals.minutes_reviewed) },
    { label: "Active committees", value: num(committees.length) },
    { label: "Members", value: num(totals.members) },
    { label: "Reached 10 h and 60% attendance", value: num(totals.members_on_track) },
    { label: "Attendance", value: percent(pack.attendance) },
    { label: "Meetings held", value: num(totals.meetings_held) },
    { label: "Service logs", value: num(totals.logs) },
    { label: "Logs with evidence", value: percent(pack.evidence) },
  ];
  return (
    <Document title={`Semester report, ${period}`} author={preparedBy} subject="IOU Student Committees" creator="SCOS">
      <Page size="A4" style={s.cover}>
        <View style={s.coverBand}>
          <Text style={s.kicker}>IOU Student Committees</Text>
          <View>
            <Text style={s.coverTitle}>Semester report</Text>
            <Text style={s.coverSub}>{period}</Text>
            {pack.running ? <Text style={{ fontSize: 11, marginTop: 8 }}>Figures so far. This period is still running.</Text> : null}
          </View>
        </View>
        <View style={s.coverFigures}>
          {figures.slice(0, 1).concat(figures.slice(2, 4)).map((f) => (
            <View key={f.label} style={s.coverFigure}>
              <Text style={{ fontSize: 34, lineHeight: 1.15 }}>{f.value}</Text>
              <Text style={{ fontSize: 10, color: MUTED, marginTop: 4 }}>{f.label}</Text>
            </View>
          ))}
        </View>
        <View style={s.coverMeta}>
          <PersonName name={`Prepared by ${preparedBy}, IOU SC Officer`} style={{ fontSize: 10, lineHeight: 1.3, color: MUTED }} />
          <Text style={{ marginTop: 4 }}>Made on {generatedAt} from the committees&apos; own records in SCOS</Text>
        </View>
      </Page>

      <Sheet title={period}>
        <Text style={s.h1}>At a glance</Text>
        {pack.headlines.length ? (
          pack.headlines.map((h) => (
            <Text key={h} style={s.lead}>
              {h}
            </Text>
          ))
        ) : (
          <Text style={s.lead}>No committee has any records in this period.</Text>
        )}
        <View style={s.figures}>
          {figures.map((f) => (
            <View key={f.label} style={s.figure} wrap={false}>
              <Text style={s.figureValue}>{f.value}</Text>
              <Text style={s.figureLabel}>{f.label}</Text>
            </View>
          ))}
        </View>
        {months.length ? (
          <View wrap={false}>
            <Text style={s.h2}>Hours claimed each month</Text>
            <Bars rows={months.map((m) => ({ label: `${monthName(m.month)} ${m.month.slice(0, 4)}`, value: m.minutes_claimed, text: `${hours(m.minutes_claimed)} h, ${plural(m.meetings_held, "meeting")}` }))} />
          </View>
        ) : null}
        {kinds.length ? (
          <View wrap={false}>
            <Text style={s.h2}>What the service was</Text>
            <Bars rows={kinds.map((k) => ({ label: k.label, value: k.minutes, text: `${hours(k.minutes)} h, ${k.share}%` }))} />
          </View>
        ) : null}
      </Sheet>

      {committees.length ? (
        <Sheet title={period}>
          <Text style={s.h1}>Committees compared</Text>
          <Text style={[s.muted, { marginBottom: 8 }]}>Those who need help come first.</Text>
          <Table
            cols={[{ label: "Committee" }, { label: "Standing", width: 66 }, { label: "Members", width: 46, right: true }, { label: "Reached minimum", width: 50, right: true }, { label: "Hours claimed", width: 46, right: true }, { label: "Reviewed by IOU", width: 52, right: true }, { label: "Attendance", width: 54, right: true }, { label: "Evidence", width: 46, right: true }, { label: "Meetings", width: 46, right: true }]}
            rows={committees.map(({ row, standing }) => ({
              key: row.committee_id,
              cells: [
                <View key="n">
                  <Text style={s.bold}>{shortName(row.name)}</Text>
                  {row.country ? <Text style={{ color: MUTED }}>{row.country}</Text> : null}
                </View>,
                <Text key="s" style={{ color: TONE[standing.key], fontWeight: 600 }}>
                  {standing.label}
                </Text>,
                num(row.members),
                num(row.members_on_track),
                hours(row.minutes_claimed),
                hours(row.minutes_reviewed),
                percent(pct(row.attendance_present, row.attendance_expected)),
                percent(pct(row.logs_with_evidence, row.logs)),
                num(row.meetings_held),
              ],
            }))}
            total={["All committees", "", num(totals.members), num(totals.members_on_track), hours(totals.minutes_claimed), hours(totals.minutes_reviewed), percent(pack.attendance), percent(pack.evidence), num(totals.meetings_held)]}
          />
          {committees.some((c) => c.standing.reasons.length) ? (
            <View>
              <Text style={s.h2} minPresenceAhead={60}>
                What fell short
              </Text>
              {committees
                .filter((c) => c.standing.reasons.length)
                .map(({ row, standing }) => (
                  <View key={row.committee_id} style={[s.note, { fontSize: 9 }]} wrap={false}>
                    <Text style={[s.bold, { width: 90 }]}>{shortName(row.name)}</Text>
                    <Text style={{ flex: 1 }}>{standing.reasons.map((r, i) => (i ? r.charAt(0).toLowerCase() + r.slice(1) : r)).join("; ")}.</Text>
                  </View>
                ))}
            </View>
          ) : null}
          {pack.falling && (pack.falling.slipping || pack.falling.fallen) ? (
            <View>
              <Text style={s.h2} minPresenceAhead={60}>
                Members falling away today
              </Text>
              {committees
                .filter((c) => fallingText(pack.falling!.byCommittee.get(c.row.committee_id)))
                .map(({ row }) => (
                  <View key={row.committee_id} style={[s.note, { fontSize: 9 }]} wrap={false}>
                    <Text style={[s.bold, { width: 90 }]}>{shortName(row.name)}</Text>
                    <Text style={{ flex: 1 }}>{fallingText(pack.falling!.byCommittee.get(row.committee_id))}.</Text>
                  </View>
                ))}
            </View>
          ) : null}
          {pack.silent.length ? <Text style={[s.muted, { marginTop: 8 }]}>No members or records in this period: {pack.silent.join(", ")}.</Text> : null}
        </Sheet>
      ) : null}

      {awareness.map((a) => (
        <Sheet key={a.title} title={period}>
          <Text style={s.h1}>{a.title}</Text>
          {a.deadline ? <Text style={[s.muted, { marginBottom: 8 }]}>Reports due {shortDate(a.deadline)} {a.deadline.slice(0, 4)}.</Text> : null}
          <Table
            cols={[{ label: "Committee" }, { label: "Report", width: 110 }, { label: "Sent in", width: 70 }, { label: "Activities", width: 54, right: true }, { label: "Members\ninvolved", width: 58, right: true }, { label: "People reached (estimate)", width: 76, right: true }]}
            rows={a.rows.map((r) => ({
              key: r.committeeId,
              cells: [shortName(r.committee), r.late ? `${r.stage}, late` : r.stage, r.submittedAt ? shortDate(r.submittedAt) : "-", r.activities === null ? "-" : num(r.activities), r.people === null ? "-" : num(r.people), r.reach === null ? "-" : num(r.reach)],
            }))}
            total={["All committees", "", "", num(a.rows.reduce((n, r) => n + (r.activities ?? 0), 0)), num(a.rows.reduce((n, r) => n + (r.people ?? 0), 0)), num(a.rows.reduce((n, r) => n + (r.reach ?? 0), 0))]}
          />
        </Sheet>
      ))}

      <Sheet title={period}>
        <Text style={s.h1}>How this was counted</Text>
        {PACK_NOTES.map((n) => (
          <View key={n} style={s.note} wrap={false}>
            <Text style={{ width: 12 }}>•</Text>
            <Text style={{ flex: 1 }}>{n}</Text>
          </View>
        ))}
        <Text style={s.h2}>What standing means</Text>
        <Text style={{ marginBottom: 5 }}>
          Every committee is checked against the same five rules{pack.running ? ", as of the day this was made" : ", as of the last day of the period"}:
        </Text>
        {STANDING_RULES.map((r) => (
          <View key={r} style={s.note} wrap={false}>
            <Text style={{ width: 12 }}>•</Text>
            <Text style={{ flex: 1 }}>{r}</Text>
          </View>
        ))}
        <Text style={{ marginTop: 3 }}>Missing none or one is &quot;Going well&quot;. Missing two or more is &quot;Needs a word&quot;. No meeting and no service for more than 45 days is &quot;Gone quiet&quot;.</Text>
      </Sheet>
    </Document>
  );
}

export async function renderReportPackPdf(input: PackPdfInput): Promise<Buffer> {
  return renderToBuffer(<PackDocument {...input} />);
}
