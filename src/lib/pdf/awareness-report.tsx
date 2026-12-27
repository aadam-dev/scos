import { Document, Image, Link, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import type { ComposedEntry, ComposedSection, ReportModel } from "@/lib/awareness/compose";
import type { RichNode } from "@/lib/awareness/richtext";
import { NAME_SAFE } from "@/lib/pdf/fonts";
import { hasArabic, Passage, PersonName } from "@/lib/pdf/person-name";

/**
 * The Awareness Month report as a PDF: cover, contents with page numbers, numbered
 * sections, photo grids with captions, and the contributors appendix.
 * Contents page numbers come from a first render pass that records where each
 * section starts; the second pass prints them.
 */

const BLUE = "#1f6fd4";
const INK = "#12141a";
const MUTED = "#555d6e";
const LINE = "#e3e6ec";

const s = StyleSheet.create({
  // No lineHeight here: on a page it makes react-pdf drop everything pinned to the bottom, so `body` sets it.
  page: { paddingTop: 48, paddingBottom: 56, paddingHorizontal: 48, fontSize: 10.5, color: INK, fontFamily: NAME_SAFE },
  // lineHeight is worked out from this box's own fontSize and handed down, so both are needed.
  body: { fontSize: 10.5, lineHeight: 1.45 },
  header: { position: "absolute", top: 22, left: 48, right: 48, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: MUTED },
  footer: { position: "absolute", bottom: 26, left: 48, right: 48, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: MUTED },
  cover: { flex: 1, fontSize: 10.5, lineHeight: 1.45, justifyContent: "space-between", paddingVertical: 40 },
  coverKicker: { fontSize: 10, color: BLUE, letterSpacing: 1.5, textTransform: "uppercase" },
  coverTitle: { fontSize: 30, fontWeight: 600, marginTop: 14, lineHeight: 1.15 },
  coverSub: { fontSize: 14, color: MUTED, marginTop: 10 },
  coverMeta: { fontSize: 10, color: MUTED, borderTop: `1 solid ${LINE}`, paddingTop: 12 },
  h1: { fontSize: 18, fontWeight: 600, marginBottom: 10, color: INK },
  sectionNo: { fontSize: 11, color: BLUE, marginBottom: 2 },
  h2: { fontSize: 13, fontWeight: 600, marginTop: 14, marginBottom: 4 },
  h3: { fontSize: 11.5, fontWeight: 600, marginTop: 10, marginBottom: 3 },
  p: { marginBottom: 7 },
  li: { flexDirection: "row", marginBottom: 3 },
  bullet: { width: 14 },
  meta: { fontSize: 9, color: MUTED, marginBottom: 6 },
  tocRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4, borderBottom: `1 solid ${LINE}` },
  tocChild: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2, paddingLeft: 18, fontSize: 9, color: MUTED },
  figGrid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4, marginTop: 4 },
  figCard: { width: "33.33%", padding: 4 },
  figInner: { border: `1 solid ${LINE}`, borderRadius: 4, padding: 8 },
  figValue: { fontSize: 18, lineHeight: 1.2, fontWeight: 600, color: BLUE },
  figLabel: { fontSize: 8.5, color: MUTED },
  entry: { marginTop: 12, paddingTop: 10, borderTop: `1 solid ${LINE}` },
  photos: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4, marginTop: 6 },
  photo: { width: "50%", padding: 4 },
  photoImg: { width: "100%", height: 150, objectFit: "cover", borderRadius: 3 },
  caption: { fontSize: 8.5, color: MUTED, marginTop: 3 },
  placeholder: { height: 60, backgroundColor: "#f3f5f8", borderRadius: 3, justifyContent: "center", alignItems: "center", fontSize: 8, color: MUTED },
  table: { marginTop: 6 },
  tr: { flexDirection: "row", borderBottom: `1 solid ${LINE}`, paddingVertical: 4 },
  th: { fontWeight: 600, fontSize: 9 },
  note: { marginTop: 8, padding: 8, backgroundColor: "#f3f9ff", border: "1 solid #c2e0ff", fontSize: 9, color: "#184a8c" },
});

export interface PdfImage {
  data: Buffer;
  format: "jpg" | "png";
}

export interface AwarenessPdfInput {
  model: ReportModel;
  status: string;
  generatedAt: string;
  approvedBy: string | null;
  images: Map<string, PdfImage>;
}

// ---------- rich text ----------

const PLAIN = /^[\x20-\x7e\xa0-\xff]*$/;
const BODY = { fontSize: 10.5, lineHeight: 1.45 };
const flat = (n: RichNode): string => (n.type === "hardBreak" ? "\n" : n.type === "text" ? (n.text ?? "") : (n.content ?? []).map(flat).join(""));

function inline(nodes: RichNode[] | undefined, key = "i"): ReactNode[] {
  return (nodes ?? []).map((n, i) => {
    const k = `${key}-${i}`;
    if (n.type === "hardBreak") return "\n";
    if (n.type !== "text") return <Text key={k}>{inline(n.content, k)}</Text>;
    const marks = new Set((n.marks ?? []).map((m) => m.type));
    const link = n.marks?.find((m) => m.type === "link")?.attrs?.href as string | undefined;
    const style = {
      fontWeight: marks.has("bold") ? 600 : undefined,
      // The name-safe font has no slanted letters. Helvetica's is used where it can write every letter.
      fontFamily: marks.has("italic") && PLAIN.test(n.text ?? "") ? (marks.has("bold") ? "Helvetica-BoldOblique" : "Helvetica-Oblique") : undefined,
      textDecoration: marks.has("underline") ? ("underline" as const) : marks.has("strike") ? ("line-through" as const) : undefined,
    };
    if (link && /^https?:\/\//.test(link)) {
      return (
        <Link key={k} src={link} style={{ ...style, color: BLUE }}>
          {n.text}
        </Link>
      );
    }
    return (
      <Text key={k} style={style}>
        {n.text}
      </Text>
    );
  });
}

function blocks(nodes: RichNode[] | undefined, key = "b"): ReactNode[] {
  return (nodes ?? []).map((n, i) => {
    const k = `${key}-${i}`;
    switch (n.type) {
      case "heading":
        if (hasArabic(flat(n))) return <Passage key={k} text={flat(n)} style={{ fontSize: 13, lineHeight: 1.45, marginTop: 12, marginBottom: 4 }} />;
        return (
          <Text key={k} style={Number(n.attrs?.level) <= 2 ? s.h2 : s.h3}>
            {inline(n.content, k)}
          </Text>
        );
      case "bulletList":
      case "orderedList":
        return (
          <View key={k} style={{ marginBottom: 6 }}>
            {(n.content ?? []).map((li, j) => (
              <View key={`${k}-${j}`} style={s.li}>
                <Text style={s.bullet}>{n.type === "orderedList" ? `${j + 1}.` : "•"}</Text>
                <View style={{ flex: 1 }}>{blocks(li.content, `${k}-${j}`)}</View>
              </View>
            ))}
          </View>
        );
      case "blockquote":
        return (
          <View key={k} style={{ borderLeft: `2 solid ${LINE}`, paddingLeft: 8, marginBottom: 6 }}>
            {blocks(n.content, k)}
          </View>
        );
      case "horizontalRule":
        return <View key={k} style={{ borderBottom: `1 solid ${LINE}`, marginVertical: 8 }} />;
      case "paragraph":
      default:
        if (hasArabic(flat(n))) return <Passage key={k} text={flat(n)} style={{ ...BODY, marginBottom: 7 }} />;
        return n.content?.length ? (
          <Text key={k} style={s.p}>
            {inline(n.content, k)}
          </Text>
        ) : null;
    }
  });
}

function RichBody({ body }: { body: unknown }) {
  const doc = body as RichNode;
  if (!doc || doc.type !== "doc") return null;
  return <View>{blocks(doc.content)}</View>;
}

// ---------- pieces ----------

const fmt = (n: number) => n.toLocaleString("en-GB");
const date = (d: string | null) =>
  d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : null;

function Photos({ entry, images }: { entry: ComposedEntry; images: Map<string, PdfImage> }) {
  if (!entry.images.length) return null;
  return (
    <View style={s.photos}>
      {entry.images.map((img) => {
        const pdf = images.get(img.id);
        return (
          <View key={img.id} style={s.photo} wrap={false}>
            {pdf ? (
              // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt; the caption follows it.
              <Image src={{ data: pdf.data, format: pdf.format }} style={s.photoImg} />
            ) : (
              <View style={s.placeholder}>
                <Text>Photo available in SCOS</Text>
              </View>
            )}
            {img.caption ? <Passage text={img.caption} style={{ fontSize: 8.5, lineHeight: 1.45, color: MUTED, marginTop: 3 }} /> : null}
          </View>
        );
      })}
    </View>
  );
}

function EntryBlock({ entry, images, anchor }: { entry: ComposedEntry; images: Map<string, PdfImage>; anchor?: string }) {
  const metaBits = [
    date(entry.happenedOn),
    entry.place,
    entry.platform,
    entry.reachEstimate ? `about ${fmt(entry.reachEstimate)} reached` : null,
  ].filter(Boolean);
  return (
    <View style={s.entry} id={anchor ?? entry.anchor}>
      {hasArabic(entry.title) ? <PersonName name={entry.title} style={{ fontSize: 11.5, lineHeight: 1.45, marginTop: 10, marginBottom: 3 }} /> : <Text style={s.h3}>{entry.title}</Text>}
      {metaBits.length ? <Text style={s.meta}>{metaBits.join(" · ")}</Text> : null}
      {entry.description ? <Passage text={entry.description} style={{ ...BODY, marginBottom: 7 }} /> : null}
      <PersonName name={`With ${entry.people.map((p) => p.name).join(", ")}`} style={{ fontSize: 9, lineHeight: 1.45, color: MUTED, marginBottom: 6 }} />
      <Photos entry={entry} images={images} />
      {entry.withheldImages ? (
        <Text style={s.caption}>
          {entry.withheldImages} photo{entry.withheldImages === 1 ? "" : "s"} kept out of the report until consent is confirmed.
        </Text>
      ) : null}
    </View>
  );
}

function Figures({ model }: { model: ReportModel }) {
  const f = model.figures;
  const cards = [
    { label: "Team activities", value: fmt(f.teamActivities) },
    { label: "Individual outreach", value: fmt(f.individualOutreach) },
    { label: "Promotion and media", value: fmt(f.promoPosts) },
    { label: "People reached (estimate)", value: fmt(f.estimatedReach) },
    { label: "Members involved", value: fmt(f.membersInvolved) },
    { label: "Photos", value: fmt(f.images) },
  ];
  return (
    <View>
      <View style={s.figGrid}>
        {cards.map((c) => (
          <View key={c.label} style={s.figCard}>
            <View style={s.figInner}>
              <Text style={s.figValue}>{c.value}</Text>
              <Text style={s.figLabel}>{c.label}</Text>
            </View>
          </View>
        ))}
      </View>
      {f.places.length ? (
        <View style={s.table}>
          <View style={s.tr}>
            <Text style={[s.th, { flex: 1 }]}>Where</Text>
            <Text style={[s.th, { width: 80, textAlign: "right" }]}>Activities</Text>
          </View>
          {f.places.map((p) => (
            <View key={p.label} style={s.tr}>
              <Text style={{ flex: 1 }}>{p.label}</Text>
              <Text style={{ width: 80, textAlign: "right" }}>{p.count}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Funds({ model }: { model: ReportModel }) {
  const f = model.figures;
  const money = (n: number) => `${f.currency} ${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return (
    <View style={s.table}>
      {[
        ["Raised", money(f.fundsCollected)],
        ["Spent", money(f.fundsSpent)],
        ["Balance", money(f.fundsCollected - f.fundsSpent)],
      ].map(([label, value]) => (
        <View key={label} style={s.tr}>
          <Text style={{ flex: 1 }}>{label}</Text>
          <Text style={{ width: 140, textAlign: "right" }}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

function SectionBlock({ section, number, model, images }: { section: ComposedSection; number: number; model: ReportModel; images: Map<string, PdfImage> }) {
  return (
    <View id={section.anchor}>
      <Text style={s.sectionNo}>Section {number}</Text>
      <Text style={s.h1}>{section.title}</Text>
      <RichBody body={section.body} />
      {section.source === "figures" ? <Figures model={model} /> : null}
      {section.source === "funds" ? <Funds model={model} /> : null}
      {section.source === "team" || section.source === "promo"
        ? section.entries.length
          ? section.entries.map((e) => <EntryBlock key={e.id} entry={e} images={images} />)
          : <Text style={s.meta}>No entries in this section.</Text>
        : null}
      {section.source === "individual"
        ? section.groups.map((g) => (
            <View key={g.member.id} id={`${section.anchor}-${g.member.id.slice(0, 8)}`}>
              {hasArabic(g.member.name) ? <PersonName name={g.member.name} style={{ fontSize: 13, lineHeight: 1.45, marginTop: 14, marginBottom: 4 }} /> : <Text style={s.h2}>{g.member.name}</Text>}
              {g.entries.map((e) => (
                <EntryBlock key={e.id} entry={e} images={images} />
              ))}
            </View>
          ))
        : null}
      {section.source === "credits" ? (
        <View style={s.table}>
          <View style={s.tr}>
            <Text style={[s.th, { flex: 1 }]}>Member</Text>
            <Text style={[s.th, { width: 70, textAlign: "right" }]}>Added</Text>
            <Text style={[s.th, { width: 70, textAlign: "right" }]}>Tagged in</Text>
          </View>
          {model.credits.map((c) => (
            <View key={c.id} style={s.tr}>
              <View style={{ flex: 1 }}>
                <PersonName name={c.name} style={BODY} />
              </View>
              <Text style={{ width: 70, textAlign: "right" }}>{c.authored}</Text>
              <Text style={{ width: 70, textAlign: "right" }}>{c.tagged}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * Sections worth a page in print. The builder shows every section so the team can
 * fill them in; the PDF leaves out optional ones that ended up with nothing in them.
 */
export function printableSections(model: ReportModel): ComposedSection[] {
  return model.sections.filter((sec) => {
    if (sec.required || sec.hasText) return true;
    switch (sec.source) {
      case "figures":
      case "credits":
        return true;
      case "funds":
        return model.figures.fundsCollected > 0 || model.figures.fundsSpent > 0;
      case "team":
      case "promo":
        return sec.entries.length > 0;
      case "individual":
        return sec.groups.length > 0;
      default:
        return false;
    }
  });
}

function ReportDocument({ input, pages, record }: { input: AwarenessPdfInput; pages: Map<string, number>; record: (key: string, page: number) => void }) {
  const { model } = input;
  const printable = printableSections(model);
  const numberOf = new Map(printable.map((sec, i) => [sec.anchor, i + 1]));
  const toc = model.toc.filter((t) => numberOf.has(t.anchor));
  return (
    <Document title={model.title} author={model.committeeName} subject="Awareness Month report" creator="SCOS">
      <Page size="A4" style={s.page}>
        <View style={s.cover}>
          <View>
            <Text style={s.coverKicker}>IOU Student Committee · Awareness Month</Text>
            <Text style={s.coverTitle}>{model.committeeName}</Text>
            <Text style={s.coverSub}>{model.cycleTitle}</Text>
            {model.theme ? <PersonName name={`Theme: ${model.theme}`} style={{ fontSize: 12, lineHeight: 1.45, color: MUTED, marginTop: 10 }} /> : null}
          </View>
          <View style={s.coverMeta}>
            <Text>Status: {input.status}</Text>
            {input.approvedBy ? <PersonName name={`Approved for submission by ${input.approvedBy}`} style={{ fontSize: 10, lineHeight: 1.45, color: MUTED }} /> : null}
            <Text>Generated {input.generatedAt} from evidence recorded in SCOS</Text>
          </View>
        </View>
      </Page>

      <Page size="A4" style={s.page}>
        <View style={s.body}>
          <Text style={s.h1}>Contents</Text>
          {toc.map((t) => (
            <View key={t.anchor} wrap={false}>
              <Link src={`#${t.anchor}`} style={{ color: INK, textDecoration: "none" }}>
                <View style={s.tocRow}>
                  <Text>
                    {numberOf.get(t.anchor)}. {t.title}
                  </Text>
                  <Text>{pages.get(t.anchor) ?? ""}</Text>
                </View>
              </Link>
              {t.children.slice(0, 12).map((c) => (
                <View key={c.anchor} style={s.tocChild}>
                  <PersonName name={c.title} style={{ fontSize: 9, lineHeight: 1.45, color: MUTED }} />
                </View>
              ))}
              {t.children.length > 12 ? (
                <View style={s.tocChild}>
                  <Text>and {t.children.length - 12} more</Text>
                </View>
              ) : null}
            </View>
          ))}
        </View>
      </Page>

      {printable.map((sec) => (
        <Page key={sec.key} size="A4" style={s.page} wrap>
          <View style={s.header} fixed>
            <Text>{model.committeeName}</Text>
            <Text>{model.cycleTitle}</Text>
          </View>
          <View style={s.body}>
            <SectionBlock section={sec} number={numberOf.get(sec.anchor)!} model={model} images={input.images} />
          </View>
          <View style={s.footer} fixed>
            <Text>SCOS · Awareness Month report</Text>
            {/* Fixed elements render on every page with its real number, so the first call is where the section starts. */}
            <Text
              render={({ pageNumber, totalPages }) => {
                record(sec.anchor, pageNumber);
                return `Page ${pageNumber} of ${totalPages}`;
              }}
            />
          </View>
        </Page>
      ))}
    </Document>
  );
}

export async function renderAwarenessReportPdf(input: AwarenessPdfInput): Promise<Buffer> {
  const pages = new Map<string, number>();
  const record = (key: string, page: number) => {
    const seen = pages.get(key);
    if (seen === undefined || page < seen) pages.set(key, page);
  };
  // Pass 1 finds the page each section starts on; pass 2 prints them in the contents.
  await renderToBuffer(<ReportDocument input={input} pages={new Map()} record={record} />);
  return renderToBuffer(<ReportDocument input={input} pages={pages} record={() => {}} />);
}
