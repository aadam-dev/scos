import { Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import { NAME_SAFE } from "@/lib/pdf/fonts";
import { PersonName } from "@/lib/pdf/person-name";

/** The sheet every committee document is written on. The committee is the author: SCOS and the university are not. */

export const NAVY = "#12386f";
export const INK = "#111418";
export const MUTED = "#4d5668";
export const LINE = "#dfe3ea";

const s = StyleSheet.create({
  // No lineHeight here: on a page it makes react-pdf drop everything pinned to the bottom, so `body` sets it.
  page: { fontFamily: NAME_SAFE, fontSize: 10, color: INK, paddingBottom: 64 },
  head: { backgroundColor: NAVY, color: "#ffffff", paddingHorizontal: 48, paddingTop: 40, paddingBottom: 28, marginBottom: 28 },
  title: { fontSize: 26, fontWeight: 600, lineHeight: 1.15, letterSpacing: -0.4, marginTop: 6 },
  body: { fontSize: 10, lineHeight: 1.45, paddingHorizontal: 48 },
  foot: { position: "absolute", bottom: 26, left: 48, right: 48, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: MUTED },
  top: { height: 40 },
});

export function Letter({ committee, title, about, children }: { committee: string; title: string; about: string; children: ReactNode }) {
  return (
    <Page size="A4" style={s.page} wrap>
      {/* Room at the top of every page after the first, where there is no band. */}
      <View fixed render={({ pageNumber }) => (pageNumber > 1 ? <View style={s.top} /> : null)} />
      <View style={s.head}>
        <PersonName name={committee} style={{ fontSize: 11, lineHeight: 1.3, color: "#ffffff" }} />
        <Text style={s.title}>{title}</Text>
        <PersonName name={about} style={{ fontSize: 11, lineHeight: 1.4, color: "#ffffff", marginTop: 6 }} />
      </View>
      <View style={s.body}>{children}</View>
      <View style={s.foot} fixed>
        <Text>The committee&apos;s own record, kept in SCOS. SCOS is not part of IOU.</Text>
        <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
      </View>
    </Page>
  );
}

export const sectionTitle = { fontSize: 13, fontWeight: 600, lineHeight: 1.3, marginTop: 20, marginBottom: 6, color: INK } as const;
