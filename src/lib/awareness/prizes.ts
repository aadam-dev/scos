import { z } from "zod";

/**
 * The Awareness Month prizes, from IOU's Student Committee orientation session.
 * SCOS records who should get what. IOU grants it.
 */
export const PRIZE_OPTIONS = {
  semester_free: "A free semester",
  semester_50: "50% off one semester",
  semester_30: "30% off one semester",
  semester_25: "25% off one semester",
  ilm_free: "A free Ilm Institute course",
  ilm_50: "An Ilm Institute course worth $50",
  ilm_30: "An Ilm Institute course worth $30",
  certificate: "A Certificate of Appreciation",
} as const;
export type PrizeOption = keyof typeof PRIZE_OPTIONS;
const OPTION_KEYS = Object.keys(PRIZE_OPTIONS) as [PrizeOption, ...PrizeOption[]];

export interface PlacePrize {
  place: number;
  /** What the chair may pick from. One entry means there is nothing to pick. */
  chair: PrizeOption[];
  members: { count: number; options: PrizeOption[] };
}

const row = (place: number, chair: PrizeOption[], count: number, options: PrizeOption[]): PlacePrize => ({ place, chair, members: { count, options } });

export const DEFAULT_PRIZES: PlacePrize[] = [
  row(1, ["semester_free", "ilm_free"], 4, ["semester_50", "ilm_50"]),
  row(2, ["semester_50", "ilm_free"], 3, ["semester_30", "ilm_30"]),
  row(3, ["semester_50", "ilm_free"], 2, ["semester_30", "ilm_30"]),
  row(4, ["semester_25"], 2, ["ilm_30"]),
  row(5, ["semester_25"], 2, ["ilm_30"]),
  row(6, ["semester_25"], 1, ["ilm_30"]),
  row(7, ["semester_25"], 1, ["ilm_30"]),
  row(8, ["certificate"], 3, ["certificate"]),
  row(9, ["certificate"], 3, ["certificate"]),
  row(10, ["certificate"], 3, ["certificate"]),
];

const options = z.array(z.enum(OPTION_KEYS)).max(3, "Offer three choices at most.").refine((o) => new Set(o).size === o.length, "The same prize is there twice.");
export const prizesSchema = z
  .array(
    z.object({
      place: z.number().int().min(1).max(50),
      chair: options,
      members: z.object({ count: z.number().int().min(0).max(20, "Twenty members at most."), options }).refine((m) => m.count === 0 || m.options.length > 0, "Pick a prize for the members, or set their number to 0."),
    }),
  )
  .max(50)
  .refine((p) => new Set(p.map((x) => x.place)).size === p.length, "Each place can appear once.");

export const optionText = (o: string) => PRIZE_OPTIONS[o as PrizeOption] ?? o;
/** "A free semester or a free Ilm Institute course" */
export const optionsText = (list: readonly string[]) =>
  list.map(optionText).map((t, i) => (i ? t.charAt(0).toLowerCase() + t.slice(1) : t)).join(" or ");

export const AWARD_STATUS = {
  named: { label: "To confirm", tone: "warn" },
  confirmed: { label: "Confirmed", tone: "brand" },
  sent: { label: "Sent to IOU", tone: "brand" },
  given: { label: "Given", tone: "pos" },
} as const;
export type AwardStatus = keyof typeof AWARD_STATUS;
