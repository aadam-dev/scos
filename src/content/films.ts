import made from "./films.json";

/**
 * The walkthrough videos. scripts/record-films.mjs plays each one on the made-up demo
 * data, records it and writes films.json, so the words below a video are always the
 * words in it. Change a screen, run the script again.
 */
export interface Film {
  slug: string;
  title: string;
  seconds: number;
  cues: { at: number; text: string }[];
}

export const FILMS: Film[] = made as Film[];
export const OVERVIEW = "overview";
export const filmBySlug = (slug: string | undefined) => FILMS.find((f) => f.slug === slug) ?? null;

export function clock(seconds: number) {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
/** The same length in words, for a screen reader. */
export const lengthText = (seconds: number) => (seconds < 90 ? `${Math.round(seconds)} seconds` : `${Math.round(seconds / 60)} minutes`);
