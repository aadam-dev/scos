import { Path, Svg, Text, View } from "@react-pdf/renderer";
import { openSync } from "fontkit";
import { file, wholeWords } from "@/lib/pdf/fonts";

const ARABIC = /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/;
type NameStyle = { fontSize: number; lineHeight: number; marginTop?: number; marginBottom?: number; color?: string };

let naskh: ReturnType<typeof openSync> | undefined;

/** One Arabic word as a shape: its letters joined up, dots and all. */
function drawWord(word: string) {
  naskh ??= openSync(file("noto-naskh-arabic-400-normal.woff"));
  const { glyphs, positions } = naskh.layout(word);
  let width = 0;
  let d = "";
  for (const [i, glyph] of glyphs.entries()) {
    const at = positions[i];
    d += glyph.path.translate(width + at.xOffset, at.yOffset).scale(1, -1).toSVG();
    width += at.xAdvance;
  }
  return { d, width, up: naskh.ascent, tall: naskh.ascent - naskh.descent, em: naskh.unitsPerEm };
}

function ArabicWord({ word, size, color = "#111418" }: { word: string; size: number; color?: string }) {
  const { d, width, up, tall, em } = drawWord(word);
  return (
    <Svg viewBox={`0 ${-up} ${width} ${tall}`} width={(width * size) / em} height={(tall * size) / em}>
      <Path d={d} fill={color} />
    </Svg>
  );
}

/**
 * A person's name, or a line of anything else people type, in whatever script
 * they write it. The PDF library cuts Arabic text short, so words in Arabic
 * letters are drawn, reading from the right.
 */
export function PersonName({ name, style }: { name: string; style: NameStyle }) {
  const words = name.split(/\s+/).filter(Boolean);
  if (!words.some((w) => ARABIC.test(w))) {
    return (
      <Text style={style} hyphenationCallback={wholeWords}>
        {name}
      </Text>
    );
  }
  const fromRight = ARABIC.test(words[0]);
  // Neighbouring words of one script stay together, so each part reads in its own direction.
  const parts: { arabic: boolean; words: string[] }[] = [];
  for (const w of words) {
    const arabic = ARABIC.test(w);
    const last = parts.at(-1);
    // In a line that reads from the left, Latin words stand alone so a long one can wrap.
    if (last?.arabic === arabic && (arabic || fromRight)) last.words.push(w);
    else parts.push({ arabic, words: [w] });
  }
  const gap = style.fontSize * 0.28;
  return (
    <View style={{ marginTop: style.marginTop, marginBottom: style.marginBottom, flexDirection: fromRight ? "row-reverse" : "row", justifyContent: fromRight ? "flex-end" : "flex-start", alignItems: "center", flexWrap: "wrap", columnGap: gap }}>
      {parts.map((p, i) =>
        p.arabic ? (
          <View key={i} style={{ flexDirection: "row-reverse", flexWrap: "wrap", columnGap: gap, maxWidth: "100%" }}>
            {p.words.map((w, j) => (
              <ArabicWord key={j} word={w} size={style.fontSize} color={style.color} />
            ))}
          </View>
        ) : (
          <Text key={i} style={{ fontSize: style.fontSize, lineHeight: style.lineHeight, color: style.color }}>
            {p.words.join(" ")}
          </Text>
        ),
      )}
    </View>
  );
}

export const hasArabic = (text: string) => ARABIC.test(text);

/** A passage of free text, line by line, so Arabic in it survives. */
export function Passage({ text, style }: { text: string; style: NameStyle }) {
  if (!hasArabic(text)) return <Text style={style}>{text}</Text>;
  const { marginTop, marginBottom, ...line } = style;
  return (
    <View style={{ marginTop, marginBottom }}>
      {text.split("\n").map((t, i) => (
        <PersonName key={i} name={t} style={line} />
      ))}
    </View>
  );
}
