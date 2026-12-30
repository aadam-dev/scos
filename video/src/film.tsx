import { loadFont } from "@remotion/fonts";
import { Audio } from "@remotion/media";
import { AbsoluteFill, Sequence, staticFile, useCurrentFrame } from "remotion";
import { Art } from "./art";
import { C, go } from "./look";
import { LINES, PRESS, TOTAL, type Placed } from "./plan";
import { Screen } from "./screen";

loadFont({ family: "Inter", url: staticFile("fonts/inter-latin-400-normal.woff"), weight: "400" });
loadFont({ family: "Inter", url: staticFile("fonts/inter-latin-600-normal.woff"), weight: "600" });

/** How long a picture stays underneath while the next one arrives over it. */
const OVER = 10;

const Caption = ({ line, last }: { line: Placed; last: boolean }) => {
  const f = useCurrentFrame();
  const inn = go(f, 2, 16);
  const out = last ? 0 : go(f, line.frames - 5, line.frames);
  return (
    <div style={{ position: "absolute", left: 110, right: 110, bottom: 0, height: 226, display: "grid", placeItems: "center", opacity: inn * (1 - out), translate: `0px ${(1 - inn) * 14}px` }}>
      <p style={{ margin: 0, fontSize: 62, lineHeight: 1.18, letterSpacing: "-0.02em", textAlign: "center", textWrap: "balance" }}>{line.t}</p>
    </div>
  );
};

const Tag = ({ text }: { text: string }) => {
  const f = useCurrentFrame();
  return <div style={{ position: "absolute", left: 160, top: 26, fontSize: 30, fontWeight: 600, color: C.gold, opacity: go(f, 4, 18), translate: `${(1 - go(f, 4, 18)) * -12}px 0px` }}>{text}</div>;
};

const Picture = ({ line, next }: { line: Placed; next?: Placed }) => {
  const f = useCurrentFrame();
  // Drawn scenes follow on from each other, so they change at once. Screens fade in over the last one.
  const cut = Boolean(line.art) && !line.first;
  return <AbsoluteFill style={{ backgroundColor: C.navy, opacity: cut ? 1 : go(f, 0, OVER) }}>{line.shot ? <Screen line={line} /> : <Art line={line} next={next} />}</AbsoluteFill>;
};

export const Film = ({ nasheed }: { nasheed: boolean }) => (
  <AbsoluteFill style={{ backgroundColor: C.navy, color: C.white, fontFamily: "Inter" }}>
    {LINES.map((l, i) => (
      <Sequence key={l.from} from={l.from} durationInFrames={Math.min(l.frames + OVER, TOTAL - l.from)} name={l.t.slice(0, 40)}><Picture line={l} next={LINES[i + 1]} /></Sequence>
    ))}
    {LINES.map((l, i) => (
      <Sequence key={l.from} from={l.from} durationInFrames={l.frames} name="Caption"><Caption line={l} last={i === LINES.length - 1} /></Sequence>
    ))}
    {LINES.filter((l) => l.first && l.tag).map((l) => {
      const end = LINES.find((n) => n.part === l.part + 1)?.from ?? TOTAL;
      return <Sequence key={l.from} from={l.from} durationInFrames={end - l.from} name={l.tag}><Tag text={l.tag!} /></Sequence>;
    })}
    {LINES.filter((l) => l.click).map((l) => <Sequence key={l.from} from={l.from + PRESS} durationInFrames={12} name="Click"><Audio src={staticFile("sounds/click.wav")} volume={0.5} /></Sequence>)}
    {LINES.filter((l) => l.first && l.from).map((l) => <Sequence key={l.from} from={l.from - 4} durationInFrames={18} name="New part"><Audio src={staticFile("sounds/page.wav")} volume={0.35} /></Sequence>)}
    {LINES.filter((l) => l.art === "send").flatMap((l) => [0, 1, 2, 3, 4].map((n) => <Sequence key={n} from={l.from + 24 + n * 9} durationInFrames={8} name="Sent"><Audio src={staticFile("sounds/pop.wav")} volume={0.3} /></Sequence>))}
    {LINES.filter((l) => l.art === "name" || l.art === "ask-you").map((l) => <Sequence key={l.from} from={l.from + 4} durationInFrames={54} name="Arrive"><Audio src={staticFile("sounds/arrive.wav")} volume={0.4} /></Sequence>)}
    {nasheed ? <Audio src={staticFile("nasheed.mp3")} volume={0.16} /> : null}
  </AbsoluteFill>
);
