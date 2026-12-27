import type { CSSProperties, ReactNode } from "react";
import type { AppKey } from "@/lib/apps";
import { cn } from "@/lib/utils";

/**
 * A picture for each app, drawn from one kit: square rules and the diamond of
 * the SCOS mark, on a field of the app's own colour. Each scene has one motion
 * that explains it, played when the tile is hovered or focused. The resting
 * frame is complete on its own, which is what reduced motion shows.
 */

const INK = "var(--app-ink)";
const ACCENT = "var(--app-accent)";
const SOFT = "var(--app-soft)";
const FIELD2 = "var(--app-field-2)";

type Move = { dx?: number; dy?: number; sx?: number; sy?: number; o?: number; d?: number; origin?: string };

function mv(m: Move): { "data-move": ""; style: CSSProperties } {
  const style: Record<string, string | number> = {};
  if (m.dx !== undefined) style["--dx"] = `${m.dx}px`;
  if (m.dy !== undefined) style["--dy"] = `${m.dy}px`;
  if (m.sx !== undefined) style["--sx"] = m.sx;
  if (m.sy !== undefined) style["--sy"] = m.sy;
  if (m.o !== undefined) style["--o"] = m.o;
  if (m.d !== undefined) style["--d"] = `${m.d}ms`;
  if (m.origin) style.transformOrigin = m.origin;
  return { "data-move": "", style: style as CSSProperties };
}

type Extra = { "data-move"?: ""; style?: CSSProperties; opacity?: number };
const R = ({ x, y, w, h, f = INK, r = 2, ...rest }: { x: number; y: number; w: number; h: number; f?: string; r?: number } & Extra) => (
  <rect x={x} y={y} width={w} height={h} rx={r} fill={f} {...rest} />
);
/** The mark's diamond, by centre and half-width. */
const D = ({ x, y, s, f = ACCENT, ...rest }: { x: number; y: number; s: number; f?: string } & Extra) => (
  <path d={`M${x} ${y - s}L${x + s} ${y}L${x} ${y + s}L${x - s} ${y}Z`} fill={f} {...rest} />
);

const SCENES: Record<AppKey, () => ReactNode> = {
  home: () => (
    <>
      <path d="M160 22 L216 60 L104 60 Z" fill={SOFT} />
      <R x={114} y={60} w={92} h={44} f={FIELD2} />
      <R x={126} y={70} w={20} h={14} />
      <R x={174} y={70} w={20} h={14} />
      <R x={151} y={78} w={18} h={26} f={ACCENT} {...mv({ sy: 1.12, origin: "center bottom" })} />
    </>
  ),
  // Entries in a ruled book; the newest one writes itself in.
  logbook: () => (
    <>
      <R x={96} y={18} w={128} h={86} f={FIELD2} r={6} />
      <R x={96} y={18} w={12} h={86} f={INK} r={4} />
      {[32, 48, 64].map((y, i) => (
        <g key={y}>
          <D x={124} y={y + 3} s={5} f={i === 0 ? INK : SOFT} />
          <R x={136} y={y} w={[70, 54, 64][i]!} h={6} f={i === 0 ? INK : SOFT} />
        </g>
      ))}
      <D x={124} y={85} s={6} />
      <R x={136} y={82} w={34} h={6} f={ACCENT} {...mv({ sx: 2, origin: "left center" })} />
    </>
  ),
  // A road between places; the pin comes down on the one being visited.
  outreach: () => (
    <>
      <R x={92} y={84} w={136} h={8} f={FIELD2} />
      <D x={106} y={88} s={9} f={SOFT} />
      <D x={214} y={88} s={9} f={SOFT} />
      <R x={150} y={84} w={20} h={8} />
      <D x={160} y={44} s={22} {...mv({ dy: 8 })} />
      <D x={160} y={44} s={9} f={INK} {...mv({ dy: 8 })} />
    </>
  ),
  // A table and its seats; people take their places.
  meetings: () => (
    <>
      <R x={100} y={50} w={120} h={20} r={6} />
      {[112, 142, 172, 202].map((x, i) => (
        <g key={x}>
          <D x={x} y={30} s={8} f={i === 1 ? ACCENT : SOFT} {...mv({ dy: 6, d: i * 40 })} />
          <D x={x} y={90} s={8} f={SOFT} {...mv({ dy: -6, d: i * 40 + 20 })} />
        </g>
      ))}
    </>
  ),
  // Three columns; a card moves across to done.
  planning: () => (
    <>
      {[86, 138, 190].map((x) => <R key={x} x={x} y={18} w={44} h={86} f={FIELD2} r={5} />)}
      <R x={92} y={26} w={32} h={16} f={SOFT} />
      <R x={92} y={48} w={32} h={16} f={SOFT} />
      <R x={196} y={26} w={32} h={16} />
      <R x={196} y={48} w={32} h={16} />
      <R x={144} y={26} w={32} h={16} f={ACCENT} {...mv({ dx: 52, dy: 44 })} />
    </>
  ),
  // A month; the day is marked.
  events: () => (
    <>
      <R x={106} y={18} w={108} h={16} r={4} />
      {[0, 1, 2].map((r) => [0, 1, 2, 3, 4].map((c) => <R key={`${r}-${c}`} x={106 + c * 22} y={42 + r * 22} w={20} h={18} f={(r + c) % 3 ? FIELD2 : SOFT} />))}
      <D x={182} y={73} s={11} {...mv({ sx: 1.25, sy: 1.25, origin: "center" })} />
    </>
  ),
  // A notice goes out.
  announcements: () => (
    <>
      <path d="M118 48 L168 28 L168 92 L118 72 Z" fill={INK} />
      <R x={100} y={48} w={18} h={24} f={SOFT} />
      <R x={124} y={74} w={12} h={26} f={SOFT} />
      {[182, 200, 218].map((x, i) => <R key={x} x={x} y={52 - i * 8} w={6} h={16 + i * 16} f={i === 0 ? ACCENT : FIELD2} {...mv({ dx: 6, d: i * 50 })} />)}
    </>
  ),
  // Many small acts gathered round one cause.
  awareness: () => (
    <>
      {[[160, 24], [196, 42], [196, 78], [160, 96], [124, 78], [124, 42]].map(([x, y], i) => (
        <D key={i} x={x!} y={y!} s={11} f={i % 2 ? SOFT : FIELD2} {...mv({ dx: (160 - x!) / 6, dy: (60 - y!) / 6, d: i * 30 })} />
      ))}
      <D x={160} y={60} s={16} />
    </>
  ),
  // Two sides of a ledger; the short side catches up.
  finance: () => (
    <>
      {[26, 42, 58].map((y, i) => (
        <g key={y}>
          <R x={74} y={y} w={[72, 52, 64][i]!} h={7} f={i ? SOFT : INK} />
          <R x={174} y={y} w={[52, 70, 58][i]!} h={7} f={i ? SOFT : INK} />
        </g>
      ))}
      <R x={158} y={20} w={4} h={78} f={FIELD2} />
      <R x={74} y={86} w={72} h={9} />
      <R x={174} y={86} w={48} h={9} f={ACCENT} {...mv({ sx: 1.5, origin: "left center" })} />
    </>
  ),
  documents: () => (
    <>
      <R x={96} y={30} w={48} h={16} f={SOFT} r={4} />
      <R x={124} y={24} w={72} h={50} f={FIELD2} {...mv({ dy: -8 })} />
      <R x={134} y={34} w={44} h={5} f={ACCENT} {...mv({ dy: -8 })} />
      <R x={96} y={46} w={128} h={56} r={5} />
    </>
  ),
  // People in a row; one more joins.
  committee: () => (
    <>
      {[92, 130, 168].map((x, i) => (
        <g key={x}>
          <D x={x + 14} y={40} s={12} f={i === 1 ? INK : SOFT} />
          <path d={`M${x} 96 V74 L${x + 14} 60 L${x + 28} 74 V96 Z`} fill={i === 1 ? INK : SOFT} />
        </g>
      ))}
      <g {...mv({ dx: -10 })}>
        <D x={230} y={40} s={12} />
        <path d="M216 96 V74 L230 60 L244 74 V96 Z" fill={ACCENT} />
      </g>
    </>
  ),
  // Steps up.
  academy: () => (
    <>
      {[0, 1, 2, 3].map((i) => <R key={i} x={92 + i * 34} y={86 - i * 16} w={32} h={18 + i * 16} f={i === 3 ? INK : i % 2 ? SOFT : FIELD2} />)}
      <D x={176} y={40} s={9} {...mv({ dx: 34, dy: -16 })} />
    </>
  ),
  // Every committee, seen from one desk.
  officer: () => (
    <>
      {[84, 122, 160, 198, 236].map((x, i) => (
        <g key={x}>
          <path d={`M160 30 L${x} 78`} stroke={FIELD2} strokeWidth={3} />
          <D x={x} y={84} s={11} f={i === 2 ? INK : SOFT} {...mv({ dy: -5, d: i * 40 })} />
        </g>
      ))}
      <D x={160} y={30} s={15} />
    </>
  ),
};

/** Fill its box: `className` sets the size. Decorative, so hidden from readers. */
export function AppArt({ app, className }: { app: AppKey; className?: string }) {
  const Scene = SCENES[app];
  return (
    <svg viewBox="70 6 180 108" preserveAspectRatio="xMidYMid slice" className={cn("app-art bg-[var(--app-field)]", className)} aria-hidden>
      {Scene()}
    </svg>
  );
}

/** The app's colour on an element: only the hue is the app's, the rest is the theme's. */
export function toneOf(hue: number): { className: string; style: CSSProperties } {
  return { className: "app-tone", style: { "--app-h": hue } as CSSProperties };
}
