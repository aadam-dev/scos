/** One person edits a section at a time. A lock lapses after two idle minutes. */

export const LOCK_TTL_MS = 2 * 60 * 1000;

export function lockActive(lockedAt: string | null | undefined, now = Date.now()): boolean {
  if (!lockedAt) return false;
  return now - new Date(lockedAt).getTime() < LOCK_TTL_MS;
}

export function lockHolder(
  section: { locked_by: string | null; locked_at: string | null },
  now = Date.now(),
): string | null {
  return section.locked_by && lockActive(section.locked_at, now) ? section.locked_by : null;
}

/** Whether `userId` may write the section now. Taking over someone's lock needs `takeOver`. */
export function canWriteSection(
  section: { locked_by: string | null; locked_at: string | null },
  userId: string,
  { takeOver = false, now = Date.now() } = {},
): boolean {
  const holder = lockHolder(section, now);
  return !holder || holder === userId || takeOver;
}
