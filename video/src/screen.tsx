import { CanvasImage, staticFile, useCurrentFrame } from "remotion";
import { C, go, mix, MOVE } from "./look";
import { PRESS, SHOTS, type Placed } from "./plan";

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** A real screen: seen whole, then closer, with the pointer going to what the line is about. */
export const Screen = ({ line }: { line: Placed }) => {
  const f = useCurrentFrame();
  const shot = SHOTS[line.shot!]!;
  const phone = shot.w < 500;
  const frame = phone ? { x: 650, y: 76, w: 620, h: 772 } : { x: 160, y: 76, w: 1600, h: 772 };
  const fit = frame.w / shot.w;
  const spot = shot.spots[line.at!]!;
  const closer = go(f, 16, 50, MOVE);
  const scale = fit * mix(1, line.zoom ?? 1, closer);
  const cx = line.look?.[0] ?? spot.x + Math.min(spot.w, 420) / 2;
  const cy = line.look?.[1] ?? spot.y + spot.h / 2;
  // Where the page sits in its frame. It never shows an edge of itself.
  const x = mix(0, clamp(frame.w * 0.5 - cx * scale, frame.w - shot.w * scale, 0), closer);
  const y = mix(0, clamp(frame.h * 0.5 - cy * scale, frame.h - shot.h * scale, 0), closer);
  const arrive = go(f, 0, 16);
  const at = { x: spot.x + Math.min(spot.w * 0.72, 150), y: spot.y + spot.h * 0.92 };
  const reach = go(f, 24, 52, MOVE);
  // A gentle arc, as a hand would move.
  const px = mix(shot.w * 0.72, at.x, reach);
  const py = mix(shot.h * 0.92, at.y, reach) - Math.sin(Math.PI * reach) * 26;
  const pressed = line.click ? Math.sin(Math.PI * go(f, PRESS - 4, PRESS + 6, (t) => t)) : 0;
  const ripple = line.click ? go(f, PRESS, PRESS + 20) : 0;
  const ring = line.ring ? go(f, 46, 60) : 0;
  const pad = 9;
  return (
    <div style={{ position: "absolute", left: frame.x, top: frame.y, width: frame.w, height: frame.h, overflow: "hidden", borderRadius: phone ? 44 : 22, backgroundColor: "#eef2f8", boxShadow: "0 24px 60px -20px rgb(0 0 0 / 0.55)", scale: String(mix(0.985, 1, arrive)) }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: shot.w, height: shot.h, transformOrigin: "0 0", transform: `translate(${x}px, ${y}px) scale(${scale})` }}>
        <CanvasImage src={staticFile(`shots/${line.shot}.jpg`)} width={shot.w * 2} height={shot.h * 2} style={{ width: shot.w, height: shot.h, display: "block" }} />
        {line.ring ? <div style={{ position: "absolute", left: spot.x - pad, top: spot.y - 4, width: Math.min(spot.w, 520) + pad * 2, height: spot.h + 8, borderRadius: 12, border: `3px solid ${C.blue}`, opacity: ring, scale: String(mix(1.06, 1, ring)) }} /> : null}
        {line.click ? (
          <>
            <div style={{ position: "absolute", left: at.x - 30, top: at.y - 30, width: 60, height: 60, borderRadius: 60, border: `3px solid ${C.blue}`, opacity: ripple ? 1 - ripple : 0, scale: String(mix(0.3, 1.25, ripple)) }} />
            <svg width={26} height={30} viewBox="0 0 26 30" style={{ position: "absolute", left: px - 2, top: py - 2, opacity: go(f, 20, 28), transformOrigin: "2px 2px", scale: String(1 - pressed * 0.16), filter: "drop-shadow(0 1px 2px rgb(0 0 0 / 0.35))" }}>
              <path d="M2 2 L2 23 L7.6 18 L11.4 27 L15.6 25.2 L11.9 16.6 L19.6 16.2 Z" fill="#111827" stroke="#fff" strokeWidth={2} strokeLinejoin="round" />
            </svg>
          </>
        ) : null}
      </div>
    </div>
  );
};
