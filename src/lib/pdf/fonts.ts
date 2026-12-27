import { join } from "node:path";
import { Font } from "@react-pdf/renderer";

/**
 * Helvetica, which PDFs have built in, cannot write Ā or Ọ: it prints other
 * letters in their place without any error. Anything carrying a person's name
 * should use this list; each letter comes from the first font that has it. The
 * files each have their own internal name, or the PDF would mix their letters up.
 * Arabic needs PersonName as well.
 */
export const file = (name: string) => join(process.cwd(), "src/lib/pdf/fonts", name);
for (const part of ["latin", "latin-ext", "vietnamese"] as const) {
  Font.register({
    family: `inter-${part}`,
    fonts: [
      { src: file(`inter-${part}-400-normal.woff`), fontWeight: 400 },
      { src: file(`inter-${part}-600-normal.woff`), fontWeight: 600 },
    ],
  });
}

export const NAME_SAFE = ["inter-latin", "inter-latin-ext", "inter-vietnamese"];
/** Keep words whole: "Com-mittee" looks like a mistake. */
export const wholeWords = (word: string | null) => [word ?? ""];
