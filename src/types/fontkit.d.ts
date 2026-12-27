/** The part of fontkit that person-name.tsx uses; the package ships no types. */
declare module "fontkit" {
  interface GlyphPath {
    translate(x: number, y: number): GlyphPath;
    scale(x: number, y: number): GlyphPath;
    toSVG(): string;
  }
  interface Font {
    ascent: number;
    descent: number;
    unitsPerEm: number;
    layout(text: string): { glyphs: { path: GlyphPath }[]; positions: { xAdvance: number; xOffset: number; yOffset: number }[] };
  }
  export function openSync(path: string): Font;
}
