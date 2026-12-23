import type { ActionResult } from "@/lib/types";

type DbError = { code?: string; message?: string } | null | undefined;

/** True when a Supabase/PostgREST error means the table (or column) is not migrated yet. */
export function isMissingRelation(error: DbError) {
  if (!error) return false;
  const code = error.code ?? "";
  const message = (error.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "42703" ||
    code === "PGRST205" ||
    code === "PGRST204" ||
    message.includes("schema cache") ||
    message.includes("does not exist")
  );
}

export const NOT_READY_MESSAGE =
  "This module's database tables are not set up yet. Run the latest Supabase migrations and try again.";

/** Convert a DB error into an ActionResult, with a friendlier message when tables are missing. */
export function dbFailure(error: DbError, fallback: string): ActionResult {
  if (isMissingRelation(error)) return { ok: false, message: NOT_READY_MESSAGE };
  return { ok: false, message: fallback };
}

/** Run a read query and fall back to an empty value when anything goes wrong (tables missing, no env, ...). */
export async function safeRows<T>(run: () => PromiseLike<{ data: T[] | null; error: DbError }>): Promise<T[]> {
  try {
    const { data, error } = await run();
    if (error) return [];
    return data ?? [];
  } catch {
    return [];
  }
}

export function parseDate(value: string) {
  return !Number.isNaN(Date.parse(value));
}

/**
 * A message raised by one of our own database guards (`raise exception`, code P0001) is
 * written for people and can be shown as is. Anything else gets the fallback.
 */
export function guardMessage(error: { code?: string; message?: string } | null | undefined, fallback: string): string {
  if (error?.code === "P0001" && error.message) return error.message;
  return fallback;
}
