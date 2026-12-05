import type { CSSProperties, ReactNode } from "react";
import {
  AbsoluteFill,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { FPS, type Scene } from "./script";

/** Brand tokens (hex approximations of the OKLCH tokens in src/app/globals.css). */
export const theme = {
  paper: "#f4f1ea",
  surface: "#ffffff",
  ink: "#1a1d26",
  ink2: "#4a5163",
  line: "#d9d6cd",
  brand: "#1f6fd4",
  brandDeep: "#0c2447",
  brass: "#b8893a",
  font: 'Archivo, "Helvetica Neue", Arial, sans-serif',
  mono: '"JetBrains Mono", ui-monospace, Menlo, monospace',
} as const;

export const FadeIn = ({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: CSSProperties }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const progress = spring({ frame: frame - delay, fps, config: { damping: 200 }, durationInFrames: 18 });
  return (
    <div style={{ opacity: progress, transform: `translateY(${(1 - progress) * 18}px)`, ...style }}>
      {children}
    </div>
  );
};

const BrowserFrame = ({ route, capture, label }: { route?: string; capture?: string; label: string }) => (
  <div
    style={{
      background: theme.surface,
      border: `2px solid ${theme.line}`,
      borderRadius: 24,
      overflow: "hidden",
      boxShadow: "0 40px 90px -30px rgba(12,36,71,0.35)",
      width: "100%",
      height: 640,
      display: "flex",
      flexDirection: "column",
    }}
  >
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 20px", background: "#ece9e0", borderBottom: `2px solid ${theme.line}` }}>
      {["#e0645c", "#e5b94b", "#6cbf6a"].map((c) => (
        <span key={c} style={{ width: 14, height: 14, borderRadius: 999, background: c }} />
      ))}
      <span style={{ marginLeft: 16, flex: 1, fontFamily: theme.mono, fontSize: 22, color: theme.ink2, background: theme.surface, borderRadius: 10, padding: "6px 14px" }}>
        scos.app{route ?? "/"}
      </span>
    </div>
    <div style={{ flex: 1, position: "relative", background: theme.paper }}>
      {capture ? (
        <Img src={staticFile(capture)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }} />
      ) : (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center", color: theme.ink2, fontSize: 28, padding: 40 }}>
          <div>
            <div style={{ fontFamily: theme.mono, fontSize: 22, letterSpacing: "0.08em", textTransform: "uppercase", color: theme.brand }}>
              Capture placeholder
            </div>
            <div style={{ marginTop: 16 }}>{label}</div>
            <div style={{ marginTop: 12, fontSize: 22, opacity: 0.7 }}>
              Drop a 1920×1200 screenshot in film/public/captures and set <code>capture</code> on this scene.
            </div>
          </div>
        </div>
      )}
    </div>
  </div>
);

const SceneView = ({ scene, label, index, count }: { scene: Scene; label: string; index: number; count: number }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const fadeOut = interpolate(frame, [durationInFrames - 8, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ opacity: fadeOut, padding: "72px 96px 200px", fontFamily: theme.font, color: theme.ink }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, letterSpacing: "0.12em", textTransform: "uppercase", color: theme.ink2 }}>
        <span>{label}</span>
        <span style={{ fontFamily: theme.mono }}>
          {index + 1} / {count}
        </span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: scene.route ? "0.9fr 1.1fr" : "1fr", gap: 72, alignItems: "center", flex: 1, marginTop: 40, height: 700 }}>
        <div>
          <FadeIn>
            <div style={{ fontSize: 28, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: theme.brand }}>
              {scene.kicker}
            </div>
          </FadeIn>
          <FadeIn delay={4}>
            <h1 style={{ fontSize: scene.route ? 76 : 96, lineHeight: 1.05, fontWeight: 600, letterSpacing: "-0.02em", margin: "20px 0 0", textWrap: "balance" as CSSProperties["textWrap"] }}>
              {scene.headline}
            </h1>
          </FadeIn>
          {scene.body ? (
            <FadeIn delay={10}>
              <p style={{ fontSize: 36, lineHeight: 1.35, color: theme.ink2, marginTop: 28, maxWidth: 820 }}>{scene.body}</p>
            </FadeIn>
          ) : null}
        </div>
        {scene.route ? (
          <FadeIn delay={8}>
            <BrowserFrame route={scene.route} capture={scene.capture} label={scene.headline} />
          </FadeIn>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

const Captions = ({ text }: { text: string }) => (
  <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", padding: 56, fontFamily: theme.font }}>
    <div style={{ background: "rgba(12,36,71,0.92)", color: theme.paper, borderRadius: 20, padding: "22px 36px", fontSize: 38, lineHeight: 1.3, maxWidth: 1500, textAlign: "center" }}>
      {text}
    </div>
  </AbsoluteFill>
);

const ProgressBar = ({ total }: { total: number }) => {
  const frame = useCurrentFrame();
  const pct = Math.min(100, (frame / total) * 100);
  return (
    <div style={{ position: "absolute", left: 0, top: 0, height: 8, width: `${pct}%`, background: theme.brass }} />
  );
};

/** Plays scenes back to back with captions and a progress bar. */
export const SceneFilm = ({ scenes, label }: { scenes: Scene[]; label: string }) => {
  let from = 0;
  const total = scenes.reduce((s, sc) => s + Math.round(sc.seconds * FPS), 0);
  return (
    <AbsoluteFill style={{ background: theme.paper }}>
      {scenes.map((scene, i) => {
        const duration = Math.round(scene.seconds * FPS);
        const start = from;
        from += duration;
        return (
          <Sequence key={scene.id} from={start} durationInFrames={duration} name={scene.id}>
            <SceneView scene={scene} label={label} index={i} count={scenes.length} />
            <Captions text={scene.narration} />
          </Sequence>
        );
      })}
      <ProgressBar total={total} />
    </AbsoluteFill>
  );
};
