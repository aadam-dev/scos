import { unstable_rethrow } from "next/navigation";
import { compressImage } from "@/components/awareness/compress-image";
import type { ActionResult } from "@/lib/types";

export const NOT_SENT = "That didn't go through. Check your connection, and that you are still signed in, then try again. What you typed is still here.";
/** A request to the server may carry 4 MB, and the words need a little room beside the files. */
export const MOST_BYTES = 3.9 * 1024 * 1024;

/** Runs a server action. A lost connection becomes a message instead of an error page. */
export async function attempt<T>(run: () => Promise<T>): Promise<T | (ActionResult & { ok: false })> {
  try {
    return await run();
  } catch (error) {
    // A redirect also arrives as an error, and has to carry on.
    unstable_rethrow(error);
    return { ok: false, message: NOT_SENT };
  }
}

/** Shrinks the photos in a form so a phone's camera pictures fit. Returns what to say when it is still too much. */
export async function fitFiles(form: FormData): Promise<string | null> {
  let total = 0;
  for (const name of new Set(form.keys())) {
    const values = form.getAll(name);
    if (!values.some((v) => v instanceof File && v.size > 0)) continue;
    const fitted = await Promise.all(values.map(async (v) => (v instanceof File && v.size > 0 ? (await compressImage(v)).file : v)));
    form.delete(name);
    for (const v of fitted) {
      form.append(name, v);
      if (v instanceof File) total += v.size;
    }
  }
  return total > MOST_BYTES ? "That file is over 4 MB. Use a smaller photo or PDF." : null;
}

/** Both together, for any form that may carry a file. */
export async function send<T extends ActionResult>(action: (form: FormData) => Promise<T>, form: FormData): Promise<T | (ActionResult & { ok: false })> {
  const tooBig = await fitFiles(form);
  return tooBig ? { ok: false, message: tooBig } : attempt(() => action(form));
}
