import type { ReactNode } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C, go, mix, MOVE } from "./look";
import type { Placed } from "./plan";

/** Drawn scenes: the problem, the answer, and what people ask before they trust it. */
export const Art = ({ line }: { line: Placed; next?: Placed }) => {
  const f = useCurrentFrame();
  const scene: Record<string, ReactNode> = {
    send: <Groups f={f} mode="send" />, read: <Groups f={f} mode="read" />, ask: <Groups f={f} mode="ask" />,
    people: <People f={f} mode="people" />, drift: <People f={f} mode="drift" />, gone: <People f={f} mode="gone" />,
    places: <Places f={f} gather={0} />, gather: <Places f={f} gather={go(f, 8, 44, MOVE)} settled />, name: <Name f={f} />,
    roles: <Roles f={f} />, iou: <Iou f={f} />, mark: <Mark f={f} />, "ask-you": <AskYou f={f} />,
  };
  return <AbsoluteFill>{scene[line.art!]}</AbsoluteFill>;
};

export const Logo = ({ size, spin = 1 }: { size: number; spin?: number }) => (
  <svg width={size} height={size} viewBox="0 0 64 64">
    <rect width="64" height="64" rx="15" fill={C.deep} />
    <circle cx="32" cy="32" r={7.5} fill="none" stroke="#fff" strokeWidth="4.5" />
    {[[32, 12.5], [48.9, 22.25], [48.9, 41.75], [32, 51.5], [15.1, 41.75], [15.1, 22.25]].map(([x, y], i) => {
      const p = Math.max(0, Math.min(1, spin * 6 - i));
      return <circle key={i} cx={mix(32, x!, p)} cy={mix(32, y!, p)} r={5.6 * p} fill={i === 5 ? C.gold : "#fff"} />;
    })}
  </svg>
);

// ── The question: the same message, one group after another ──────────────────

const COLS = 6;
const Groups = ({ f, mode }: { f: number; mode: "send" | "read" | "ask" }) => (
  <>
    {Array.from({ length: 24 }, (_, i) => {
      const col = i % COLS, row = Math.floor(i / COLS);
      const there = mode === "send" ? go(f, i, i + 12) : 1;
      const got = mode === "send" ? go(f, 22 + i * 2, 32 + i * 2) : 1;
      const unsure = mode === "read" ? go(f, 4 + ((i * 7) % 24), 14 + ((i * 7) % 24)) : mode === "ask" ? 1 : 0;
      const turn = 12 + i * 7;
      const asked = mode === "ask" ? go(f, turn, turn + 8) : 0;
      return (
        <div key={i} style={{ position: "absolute", left: 180 + col * 264, top: 92 + row * 188, width: 240, height: 164, borderRadius: 22, backgroundColor: asked > 0 && asked < 1 ? C.blue : "#16274f", border: `2px solid ${asked ? C.sky : C.line}`, opacity: there, scale: String(mix(0.94, 1, there)) }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "18px 18px 0" }}>
            <div style={{ width: 30, height: 30, borderRadius: 30, backgroundColor: C.line }} />
            <div style={{ width: 92 + ((i * 29) % 60), height: 10, borderRadius: 6, backgroundColor: C.line }} />
          </div>
          <div style={{ position: "absolute", right: 16, bottom: 18, width: 168, height: 62, borderRadius: "16px 16px 4px 16px", backgroundColor: C.sky, opacity: got, translate: `0px ${(1 - got) * 16}px`, display: "grid", placeItems: "center" }}>
            {unsure ? <span style={{ color: C.navy, fontSize: 40, fontWeight: 600, opacity: unsure }}>?</span> : <div style={{ display: "grid", gap: 9 }}><div style={{ width: 124, height: 8, borderRadius: 5, backgroundColor: C.deep }} /><div style={{ width: 84, height: 8, borderRadius: 5, backgroundColor: C.deep }} /></div>}
          </div>
        </div>
      );
    })}
  </>
);

// ── What nobody can see: fifteen members, and the ones who drift away ────────

const LOST = [8, 2, 12, 5, 9, 14];
const People = ({ f, mode }: { f: number; mode: "people" | "drift" | "gone" }) => (
  <>
    {Array.from({ length: 15 }, (_, i) => {
      const order = LOST.indexOf(i);
      const inn = mode === "people" ? go(f, i * 2, i * 2 + 14) : 1;
      let left = 0;
      if (order >= 0 && order < 2) left = mode === "drift" ? go(f, 14 + order * 30, 44 + order * 30, MOVE) * 0.72 : mode === "gone" ? mix(0.72, 1, go(f, 0, 26)) : 0;
      if (order >= 2) left = mode === "gone" ? go(f, 6 + (order - 2) * 12, 34 + (order - 2) * 12, MOVE) : 0;
      return (
        <div key={i} style={{ position: "absolute", left: 385 + (i % 5) * 240, top: 118 + Math.floor(i / 5) * 238, width: 190, height: 190, opacity: inn * mix(1, 0.32, left), scale: String(mix(0.9, 1, inn)), translate: `0px ${left * 22}px` }}>
          <svg viewBox="0 0 100 100" width={190} height={190}>
            <circle cx="50" cy="32" r="18" fill={left > 0.6 ? "none" : C.sky} fillOpacity={1 - left} stroke={C.sky} strokeWidth="2.5" strokeDasharray={left > 0.6 ? "5 5" : undefined} />
            <path d="M14 92 C14 66 32 58 50 58 C68 58 86 66 86 92 Z" fill={C.sky} fillOpacity={1 - left} stroke={C.sky} strokeWidth="2.5" strokeDasharray={left > 0.6 ? "5 5" : undefined} />
          </svg>
        </div>
      );
    })}
  </>
);

// ── Too many places, then one ────────────────────────────────────────────────

const PLACES: { name: string; where: string; x: number; y: number; r: number }[] = [
  { name: "Attendance", where: "on paper", x: 250, y: 150, r: -4 },
  { name: "Service hours", where: "in a spreadsheet", x: 1130, y: 120, r: 3 },
  { name: "Forms", where: "in Canva", x: 690, y: 330, r: -2 },
  { name: "Minutes", where: "in someone's chat", x: 240, y: 530, r: 3 },
  { name: "Receipts", where: "in a drawer", x: 1140, y: 540, r: -3 },
];
const Places = ({ f, gather, settled = false }: { f: number; gather: number; settled?: boolean }) => (
  <>
    {PLACES.map((p, i) => {
      const inn = settled ? 1 : go(f, 4 + i * 9, 24 + i * 9);
      return (
        <div key={p.name} style={{ position: "absolute", left: mix(p.x, 700, gather), top: mix(p.y, 340, gather), width: 520, height: 200, borderRadius: 26, backgroundColor: C.white, color: C.navy, padding: "44px 48px", boxSizing: "border-box", rotate: `${p.r * (1 - gather)}deg`, opacity: inn * (1 - go(gather, 0.72, 1, (t) => t)), scale: String(mix(0.94, 1, inn) * mix(1, 0.4, gather)), boxShadow: "0 18px 40px -18px rgb(0 0 0 / 0.6)" }}>
          <div style={{ fontSize: 50, fontWeight: 600, letterSpacing: "-0.02em" }}>{p.name}</div>
          <div style={{ fontSize: 38, color: "#4a5a80", marginTop: 6 }}>{p.where}</div>
        </div>
      );
    })}
    {settled ? <div style={{ position: "absolute", left: 960 - 130, top: 440 - 130, opacity: go(f, 34, 50), scale: String(mix(0.7, 1, go(f, 34, 58))) }}><Logo size={260} spin={go(f, 38, 74, (t) => t)} /></div> : null}
  </>
);

const Name = ({ f }: { f: number }) => {
  const p = go(f, 0, 26, MOVE);
  const w = go(f, 16, 40);
  return (
    <>
      <div style={{ position: "absolute", left: mix(830, 290, p), top: 310 }}><Logo size={260} /></div>
      <div style={{ position: "absolute", left: 620, top: 318, opacity: w, translate: `${(1 - w) * 26}px 0px` }}>
        <div style={{ fontSize: 150, fontWeight: 600, letterSpacing: "-0.045em", lineHeight: 1 }}>SCOS</div>
        <div style={{ fontSize: 50, color: C.soft, marginTop: 22, letterSpacing: "-0.015em" }}>Student Committee Operating System</div>
      </div>
    </>
  );
};

// ── Why trust it ─────────────────────────────────────────────────────────────

const RULES: [string, boolean, boolean, boolean][] = [
  ["Which members are slipping", false, true, true],
  ["Why someone is away", false, true, false],
  ["How every committee is doing", false, false, true],
];
const Roles = ({ f }: { f: number }) => (
  <div style={{ position: "absolute", left: 160, top: 130, width: 1600, display: "grid", gridTemplateColumns: "1.5fr 0.8fr 1fr 0.9fr", rowGap: 0 }}>
    {["", "Another member", "Chair, secretary", "SC Officer"].map((h, i) => <div key={i} style={{ fontSize: 36, color: C.soft, paddingBottom: 26, textAlign: "center", opacity: go(f, 0, 14) }}>{h}</div>)}
    {RULES.flatMap(([name, ...can], r) => {
      const p = go(f, 8 + r * 10, 28 + r * 10);
      return [
        <div key={name} style={{ fontSize: 44, padding: "46px 0", borderTop: `2px solid ${C.line}`, opacity: p, letterSpacing: "-0.015em" }}>{name}</div>,
        ...can.map((y, i) => (
          <div key={`${name}${i}`} style={{ borderTop: `2px solid ${C.line}`, display: "grid", placeItems: "center", opacity: p }}>
            {y ? <svg width={62} height={62} viewBox="0 0 40 40"><circle cx="20" cy="20" r="19" fill={C.sky} /><path d="M12 21 L18 27 L29 14" fill="none" stroke={C.navy} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg> : <svg width={62} height={62} viewBox="0 0 40 40" fill="none" stroke="#7387b6" strokeWidth="3"><rect x="10" y="18" width="20" height="15" rx="3" /><path d="M14 18 V13 a6 6 0 0 1 12 0 V18" /></svg>}
          </div>
        )),
      ];
    })}
  </div>
);

const Iou = ({ f }: { f: number }) => {
  const steps = [["The student", "sends the form"], ["The SC Officer", "checks and signs"], ["IOU", "decides"]] as const;
  return (
    <>
      {steps.map(([who, what], i) => {
        const p = go(f, i * 14, i * 14 + 20);
        const last = i === 2;
        return (
          <div key={who} style={{ position: "absolute", left: 160 + i * 560, top: 300, width: 480, height: 270, borderRadius: 30, boxSizing: "border-box", padding: "72px 46px", backgroundColor: last ? C.gold : "#16274f", color: last ? C.navy : C.white, border: `2px solid ${last ? C.gold : C.line}`, opacity: p, translate: `${(1 - p) * -30}px 0px`, scale: String(last ? mix(1, 1.05, go(f, 48, 66)) : 1) }}>
            <div style={{ fontSize: 52, fontWeight: 600, letterSpacing: "-0.02em" }}>{who}</div>
            <div style={{ fontSize: 40, marginTop: 8, opacity: 0.85 }}>{what}</div>
          </div>
        );
      })}
      {[0, 1].map((i) => <svg key={i} width={56} height={40} viewBox="0 0 56 40" style={{ position: "absolute", left: 652 + i * 560, top: 415, opacity: go(f, 12 + i * 14, 26 + i * 14) }}><path d="M4 20 H48 M34 6 L50 20 L34 34" fill="none" stroke={C.soft} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /></svg>)}
    </>
  );
};

const Mark = ({ f }: { f: number }) => <div style={{ position: "absolute", left: 960 - 150, top: 440 - 150, opacity: go(f, 0, 14), scale: String(mix(0.9, 1, go(f, 0, 24))) }}><Logo size={300} spin={go(f, 6, 46, (t) => t)} /></div>;

const AskYou = ({ f }: { f: number }) => {
  const up = go(f, 0, 24, MOVE);
  const w = go(f, 16, 38);
  return (
    <>
      <div style={{ position: "absolute", left: 960 - 150, top: mix(290, 130, up), scale: String(mix(1, 0.72, up)) }}><Logo size={300} /></div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 470, textAlign: "center", opacity: w, translate: `0px ${(1 - w) * 18}px` }}>
        <div style={{ fontSize: 76, fontWeight: 600, letterSpacing: "-0.03em" }}>scos.aadambuilds.dev/demo</div>
        <div style={{ fontSize: 42, color: C.soft, marginTop: 22 }}>No account needed. Nothing you do there is saved.</div>
      </div>
    </>
  );
};
