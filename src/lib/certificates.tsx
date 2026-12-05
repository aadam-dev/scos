import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
  renderToBuffer,
} from "@react-pdf/renderer";
import { createHash } from "node:crypto";

export type CertificateData = {
  memberName: string;
  committeeName: string;
  /** Approved, verified hours (not drafts or pending). */
  hours: number;
  /** ISO date (YYYY-MM-DD). */
  issuedOn: string;
  /** Short verification reference printed on the certificate. */
  reference: string;
};

const styles = StyleSheet.create({
  page: {
    padding: 48,
    fontSize: 12,
    color: "#12141a",
    fontFamily: "Helvetica",
    backgroundColor: "#f7f4ee",
    justifyContent: "center",
  },
  frame: {
    border: "2 solid #1f6fd4",
    padding: 36,
    minHeight: 420,
    justifyContent: "space-between",
  },
  kicker: {
    fontSize: 10,
    letterSpacing: 2,
    textTransform: "uppercase",
    color: "#184a8c",
  },
  title: {
    marginTop: 18,
    fontSize: 28,
    fontFamily: "Helvetica-Bold",
    color: "#0c2447",
  },
  recipient: {
    marginTop: 28,
    fontSize: 22,
    fontFamily: "Helvetica-Bold",
  },
  body: {
    marginTop: 12,
    fontSize: 12,
    lineHeight: 1.5,
    color: "#3a4150",
    maxWidth: 520,
  },
  hours: {
    marginTop: 20,
    fontSize: 16,
    fontFamily: "Helvetica-Bold",
    color: "#1f6fd4",
  },
  footer: {
    marginTop: 36,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 9,
    color: "#555d6e",
  },
});

function CertificateDocument({ data }: { data: CertificateData }) {
  return (
    <Document title={`Certificate — ${data.memberName}`}>
      <Page size="A4" orientation="landscape" style={styles.page}>
        <View style={styles.frame}>
          <View>
            <Text style={styles.kicker}>Islamic University · Student Committees</Text>
            <Text style={styles.title}>Certificate of Service</Text>
            <Text style={styles.recipient}>{data.memberName}</Text>
            <Text style={styles.body}>
              has completed verified community service with {data.committeeName}, recognised by the
              Student Committee Operating System.
            </Text>
            <Text style={styles.hours}>
              {data.hours.toFixed(1)} approved hours · issued {data.issuedOn}
            </Text>
          </View>
          <View style={styles.footer}>
            <Text>SCOS · ref {data.reference}</Text>
            <Text>Verify with your committee chair or SC Officer</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}

export function certificateFileName(data: Pick<CertificateData, "memberName" | "issuedOn">): string {
  const slug = data.memberName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `scos-certificate-${slug || "member"}-${data.issuedOn}.pdf`;
}

export function certificateReference(memberId: string, issuedOn: string, hours: number): string {
  return createHash("sha256")
    .update(`${memberId}:${issuedOn}:${hours.toFixed(1)}`)
    .digest("hex")
    .slice(0, 10)
    .toUpperCase();
}

export async function buildCertificatePdf(data: CertificateData): Promise<Uint8Array> {
  const buffer = await renderToBuffer(<CertificateDocument data={data} />);
  return new Uint8Array(buffer);
}
