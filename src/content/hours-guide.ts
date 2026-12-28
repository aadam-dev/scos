/**
 * What counts as community service and for how long, from IOU's Student Committee
 * orientation document. The hours are a guide: people log what they did, and IOU decides.
 * Two database rules use these names: the member rewards and the 36-hour limit for writing.
 */
export interface ServiceKind {
  name: string;
  /** Hours IOU usually gives. Null means the time you spent. */
  hours: number | null;
  guide: string;
}

export const SERVICE_KINDS: ServiceKind[] = [
  { name: "Jummah booth", hours: 10, guide: "IOU usually gives 10 hours. Keep a sign-up sheet and follow up with the people on it." },
  { name: "Booth at a fair or conference", hours: 10, guide: "IOU usually gives 10 hours." },
  { name: "Flyer drop", hours: 3, guide: "IOU usually gives 3 hours for each place: a masjid, an Islamic school or an organisation. Log each place on its own." },
  { name: "Approved online event", hours: 10, guide: "IOU usually gives 10 hours. IOU has to approve the speaker before you invite them." },
  { name: "Student Committee work", hours: null, guide: "Meetings, calls and running the committee. IOU gives up to 30 hours a semester." },
  { name: "Social media", hours: null, guide: "The time you actually spent promoting IOU." },
  { name: "IOU info session", hours: 15, guide: "IOU usually gives 15 hours." },
  { name: "Programme with a speaker", hours: 15, guide: "IOU usually gives 15 hours. IOU has to approve the speaker before you invite them." },
  { name: "Presentation about IOU", hours: 15, guide: "IOU usually gives 15 hours, at a halaqa, a school or an organisation." },
  { name: "Jummah announcement", hours: 15, guide: "IOU usually gives 15 hours." },
  { name: "Other on-ground event", hours: null, guide: "Your own idea or work you were given. IOU decides the hours." },
  { name: "IOU Insights article", hours: 10, guide: "Between 10 and 18 hours, depending on the work. Check the writers' guidelines first." },
  { name: "Research paper or book", hours: 36, guide: "IOU usually gives 36 hours. Check the authors' guidelines first." },
];
export const kindOf = (name: string) => SERVICE_KINDS.find((k) => k.name === name);

/** Hours that keep a member on course for the semester, as the officer desk counts it. */
export const SEMESTER_TARGET = 10;

export const COMMITTEE_WORK = "Student Committee work";
export const COMMITTEE_WORK_LIMIT = 30;
/** IOU asks for the record once this much has been logged. */
export const SEND_AT_HOURS = 36;

/** Longest one log can be. Writing for IOU takes more than a day. */
export const longestLog = (kind: string) => (kind === "IOU Insights article" || kind === "Research paper or book" ? 36 : 24);

/** Community service hours each programme asks for. */
export const PROGRAMMES = [
  { name: "Degree", hours: 216 },
  { name: "Masters", hours: 144 },
  { name: "Higher Diploma", hours: 108 },
  { name: "Associate", hours: 72 },
  { name: "IAP", hours: 72 },
] as const;
export const programmeHours = (name: string | null | undefined) => PROGRAMMES.find((p) => p.name === name)?.hours ?? null;

/** Did this log take someone past another 36 hours? */
export const passedSendPoint = (before: number, after: number) => Math.floor(after / (SEND_AT_HOURS * 60)) > Math.floor(before / (SEND_AT_HOURS * 60));

/** The parts of a committee someone can ask to help with. */
export const POSITIONS = ["Chairperson", "Vice-chairperson", "Secretary", "Assistant secretary", "Treasurer", "Assistant treasurer", "Student outreach", "Events", "IT support"] as const;
