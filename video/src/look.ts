import { Easing, interpolate } from "remotion";

export const C = { navy: "#0d1b3d", deep: "#123b86", blue: "#1e5cc8", sky: "#9cc0f5", gold: "#f2b84b", white: "#ffffff", soft: "#b9c7e4", line: "#2b407a" };
export const OUT = Easing.bezier(0.16, 1, 0.3, 1);
export const MOVE = Easing.bezier(0.65, 0, 0.2, 1);
/** From 0 to 1 between two frames, held at both ends. */
export const go = (frame: number, from: number, to: number, easing = OUT) => interpolate(frame, [from, to], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing });
export const mix = (a: number, b: number, p: number) => a + (b - a) * p;
