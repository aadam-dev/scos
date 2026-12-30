import script from "./script.json";
import shots from "./shots.json";

export const FPS = 30;
export interface Spot { x: number; y: number; w: number; h: number }
export interface Shot { w: number; h: number; spots: Record<string, Spot> }
export interface Line { t: string; s: number; art?: string; shot?: string; at?: string; zoom?: number; look?: number[]; click?: boolean; ring?: boolean }
export interface Placed extends Line { from: number; frames: number; part: number; first: boolean; tag?: string }

export const SHOTS = shots as unknown as Record<string, Shot>;

let at = 0;
export const LINES: Placed[] = script.parts.flatMap((p, part) =>
  (p.lines as Line[]).map((l, i) => {
    const from = Math.round(at * FPS);
    at += l.s;
    return { ...l, from, frames: Math.round(at * FPS) - from, part, first: i === 0, tag: (p as { tag?: string }).tag };
  }),
);
export const TOTAL = Math.round(at * FPS);
/** The frame, within a line, on which its button is pressed. */
export const PRESS = 58;
