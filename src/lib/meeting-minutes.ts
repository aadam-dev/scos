export type AgendaItem = {
  order: number;
  topic: string;
};

export type StructuredMinuteItem = AgendaItem & {
  speaker?: string;
  time_noted?: string;
  discussion?: string;
  decisions?: string;
  action_items?: string;
  /** Who does it and by when: becomes a dated task for that person once signed off. */
  action_owner?: string;
  action_due?: string;
};

export type StructuredMinutes = {
  closing_notes?: string;
  agenda_items: StructuredMinuteItem[];
};

export function parseAgendaLines(text: string): AgendaItem[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((topic, index) => ({ order: index + 1, topic }));
}

export function mergeAgendaWithMinutes(
  agenda: AgendaItem[],
  existing?: StructuredMinutes | null,
): StructuredMinuteItem[] {
  const byOrder = new Map(
    (existing?.agenda_items ?? []).map((item) => [item.order, item]),
  );

  return agenda.map((item) => {
    const saved = byOrder.get(item.order);
    return {
      order: item.order,
      topic: item.topic,
      speaker: saved?.speaker ?? "",
      time_noted: saved?.time_noted ?? "",
      discussion: saved?.discussion ?? "",
      decisions: saved?.decisions ?? "",
      action_items: saved?.action_items ?? "",
      action_owner: saved?.action_owner ?? "",
      action_due: saved?.action_due ?? "",
    };
  });
}

export function buildMinutesSummary(structured: StructuredMinutes): string {
  const sections = structured.agenda_items
    .filter((item) => item.discussion?.trim())
    .map(
      (item) =>
        `${item.order}. ${item.topic}\n${item.discussion}${item.speaker ? `\nSpeaker: ${item.speaker}` : ""}`,
    );

  if (structured.closing_notes?.trim()) {
    sections.push(`Closing notes\n${structured.closing_notes}`);
  }

  return sections.join("\n\n") || "Meeting minutes recorded.";
}

export function buildMinutesDecisions(structured: StructuredMinutes): string | null {
  const lines = structured.agenda_items
    .filter((item) => item.decisions?.trim())
    .map((item) => `${item.order}. ${item.topic}: ${item.decisions}`);

  return lines.length ? lines.join("\n") : null;
}

export function buildMinutesActionItems(structured: StructuredMinutes): string | null {
  const lines = structured.agenda_items
    .filter((item) => item.action_items?.trim())
    .map((item) => `${item.order}. ${item.topic}: ${item.action_items}`);

  return lines.length ? lines.join("\n") : null;
}

export function parseStructuredMinutesFromForm(
  formData: FormData,
  agenda: AgendaItem[],
): StructuredMinutes {
  const agenda_items = agenda.map((item) => {
    const i = item.order - 1;
    return {
      order: item.order,
      topic: String(formData.get(`topic-${i}`) || item.topic),
      speaker: String(formData.get(`speaker-${i}`) || "").trim() || undefined,
      time_noted: String(formData.get(`timeNoted-${i}`) || "").trim() || undefined,
      discussion: String(formData.get(`discussion-${i}`) || "").trim() || undefined,
      decisions: String(formData.get(`decisions-${i}`) || "").trim() || undefined,
      action_items: String(formData.get(`actionItems-${i}`) || "").trim() || undefined,
      action_owner: /^[0-9a-f-]{36}$/i.test(String(formData.get(`actionOwner-${i}`) || "")) ? String(formData.get(`actionOwner-${i}`)) : undefined,
      action_due: /^\d{4}-\d{2}-\d{2}$/.test(String(formData.get(`actionDue-${i}`) || "")) ? String(formData.get(`actionDue-${i}`)) : undefined,
    };
  });

  const closing_notes = String(formData.get("closingNotes") || "").trim() || undefined;

  return { closing_notes, agenda_items };
}

export type Mark = "present" | "absent" | "excused";
/** The register as filled in on the minutes: who was marked, and who was left blank. */
export function parseMarks(formData: FormData): { marks: Map<string, Mark>; blank: number } {
  const marks = new Map<string, Mark>();
  let blank = 0;
  for (const id of new Set(formData.getAll("person").map(String))) {
    const mark = String(formData.get(`att-${id}`) ?? "");
    if (mark === "present" || mark === "absent" || mark === "excused") marks.set(id, mark);
    else blank += 1;
  }
  return { marks, blank };
}

/** What the minutes follow: the meeting's own agenda, the one they were begun with, or the usual order of business. */
export function agendaForMinutes(agenda: AgendaItem[] | null | undefined, existing: StructuredMinutes | null | undefined, standard: string[]): AgendaItem[] {
  if (agenda?.length) return agenda;
  if (existing?.agenda_items?.length) return existing.agenda_items.map(({ order, topic }) => ({ order, topic }));
  return standard.map((topic, i) => ({ order: i + 1, topic }));
}
