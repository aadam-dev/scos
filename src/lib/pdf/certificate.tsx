import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { checkUrl, showCode, type Certificate } from "@/lib/certificate";
import { hours, plainDate, plural } from "@/lib/dates";
import { NAME_SAFE, wholeWords } from "@/lib/pdf/fonts";
import { PersonName } from "@/lib/pdf/person-name";
import { QrCode } from "@/lib/pdf/qr";

const NAVY = "#12386f";
const INK = "#111418";
const MUTED = "#4d5668";
const BRASS = "#9a7a2f";

const s = StyleSheet.create({
  page: { flexDirection: "row", fontFamily: NAME_SAFE, fontSize: 12, color: INK },
  main: { flex: 1, paddingVertical: 56, paddingLeft: 60, paddingRight: 44, justifyContent: "space-between" },
  org: { fontSize: 12, color: MUTED },
  title: { fontSize: 38, fontWeight: 600, color: NAVY, lineHeight: 1.1, letterSpacing: -0.8, marginTop: 10 },
  lead: { fontSize: 13, color: MUTED },
  name: { fontSize: 30, lineHeight: 1.2, marginTop: 8, marginBottom: 14 },
  rule: { width: 64, height: 2, backgroundColor: BRASS, marginBottom: 14 },
  body: { fontSize: 13, lineHeight: 1.55, maxWidth: 430 },
  small: { fontSize: 9.5, lineHeight: 1.5, color: MUTED, maxWidth: 430 },
  side: { width: 232, backgroundColor: NAVY, color: "#ffffff", paddingVertical: 56, paddingHorizontal: 32, justifyContent: "space-between" },
  figure: { fontSize: 64, lineHeight: 1 },
  sideLabel: { fontSize: 11, lineHeight: 1.45, marginTop: 8 },
  qr: { width: 128, height: 128, borderRadius: 6, overflow: "hidden", marginBottom: 12 },
  code: { fontSize: 13, fontFamily: "Courier-Bold", marginTop: 6 },
});

export function CertificateDocument({ c }: { c: Certificate }) {
  const url = checkUrl(c.code);
  const day = (v: string) => plainDate(v).replaceAll(" ", "\u00a0");
  const issued = day(c.issued_at);
  // A semester still running is only on record up to the day this was made.
  const running = c.issued_at.slice(0, 10) < c.period_end;
  return (
    <Document title={`Certificate of service, ${c.member_name}`} author={c.committee_name} creator="SCOS">
      <Page size="A4" orientation="landscape" style={s.page}>
        <View style={s.main}>
          <View>
            <Text style={s.org}>{c.committee_name}</Text>
            <Text style={s.title}>Certificate of service</Text>
          </View>
          <View>
            <Text style={s.lead}>This records the community service of</Text>
            <PersonName name={c.member_name} style={s.name} />
            <View style={s.rule} />
            <Text style={s.body} hyphenationCallback={wholeWords}>
              who gave {hours(c.minutes)} {c.minutes === 60 ? "hour" : "hours"} across {plural(c.logs, "activity", "activities")} with the committee, in the semester from {day(c.period_start)} to{" "}
              {day(c.period_end)}
              {running ? `, as recorded up to ${issued}` : ""}.
            </Text>
          </View>
          <Text style={s.small}>
            This is the committee&apos;s own record, kept in SCOS. It counts only activities the committee has marked as reviewed by IOU. SCOS is not part of International Open University (IOU), and decisions on community service credit are made by the university.
          </Text>
        </View>
        <View style={s.side}>
          <View>
            <Text style={s.figure}>{hours(c.minutes)}</Text>
            <Text style={s.sideLabel}>{c.minutes === 60 ? "hour" : "hours"} of service, marked{"\n"}as reviewed by IOU</Text>
            <Text style={[s.sideLabel, { marginTop: 18 }]}>Issued {issued}</Text>
          </View>
          <View>
            <View style={s.qr}>
              <QrCode text={url} width={128} />
            </View>
            <Text style={{ fontSize: 10, lineHeight: 1.45 }}>Scan to check this certificate, or go to {url.replace(/^https?:\/\//, "").replace(/\/[^/]*$/, "")} and enter</Text>
            <Text style={s.code}>{showCode(c.code)}</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}

export function certificateFileName(c: Pick<Certificate, "member_name" | "issued_at">): string {
  const slug = c.member_name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `scos-certificate-${slug || "member"}-${c.issued_at.slice(0, 10)}.pdf`;
}

export const renderCertificatePdf = (c: Certificate) => renderToBuffer(<CertificateDocument c={c} />);
