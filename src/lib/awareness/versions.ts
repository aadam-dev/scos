/** What changed between two submitted versions of a report. Pure, for the officer's review. */
export interface VersionSnapshot {
  sections?: { key: string; title: string; body: unknown }[];
  entries?: { id: string; title: string; status: string; kind: string; updated_at?: string }[];
}

export interface VersionDiff {
  changedSections: string[];
  addedEntries: string[];
  removedEntries: string[];
  updatedEntries: string[];
}

export function diffVersions(previous: VersionSnapshot | null, current: VersionSnapshot): VersionDiff | null {
  if (!previous) return null;
  const prevSections = new Map((previous.sections ?? []).map((s) => [s.key, JSON.stringify(s.body ?? null)]));
  const changedSections = (current.sections ?? [])
    .filter((s) => prevSections.get(s.key) !== JSON.stringify(s.body ?? null))
    .map((s) => s.title);

  const inReport = (e: { status: string }) => e.status === "ready" || e.status === "included";
  const prevEntries = new Map((previous.entries ?? []).filter(inReport).map((e) => [e.id, e]));
  const curEntries = new Map((current.entries ?? []).filter(inReport).map((e) => [e.id, e]));
  const addedEntries = [...curEntries.values()].filter((e) => !prevEntries.has(e.id)).map((e) => e.title);
  const removedEntries = [...prevEntries.values()].filter((e) => !curEntries.has(e.id)).map((e) => e.title);
  const updatedEntries = [...curEntries.values()]
    .filter((e) => prevEntries.has(e.id) && prevEntries.get(e.id)!.updated_at !== e.updated_at)
    .map((e) => e.title);

  return { changedSections, addedEntries, removedEntries, updatedEntries };
}
