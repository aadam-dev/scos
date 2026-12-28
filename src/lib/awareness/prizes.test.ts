import { describe, expect, it } from "vitest";
import { DEFAULT_PRIZES, optionsText, prizesSchema } from "./prizes";

// Written out by hand from the orientation session's slide, so a slip in either place shows.
const FROM_THE_DOCUMENT: [number, string, number, string][] = [
  [1, "A free semester or a free Ilm Institute course", 4, "50% off one semester or an Ilm Institute course worth $50"],
  [2, "50% off one semester or a free Ilm Institute course", 3, "30% off one semester or an Ilm Institute course worth $30"],
  [3, "50% off one semester or a free Ilm Institute course", 2, "30% off one semester or an Ilm Institute course worth $30"],
  [4, "25% off one semester", 2, "An Ilm Institute course worth $30"],
  [5, "25% off one semester", 2, "An Ilm Institute course worth $30"],
  [6, "25% off one semester", 1, "An Ilm Institute course worth $30"],
  [7, "25% off one semester", 1, "An Ilm Institute course worth $30"],
  [8, "A Certificate of Appreciation", 3, "A Certificate of Appreciation"],
  [9, "A Certificate of Appreciation", 3, "A Certificate of Appreciation"],
  [10, "A Certificate of Appreciation", 3, "A Certificate of Appreciation"],
];

describe("Awareness Month prizes", () => {
  it("starts from exactly the table in IOU's document", () => {
    expect(DEFAULT_PRIZES.map((p) => [p.place, optionsText(p.chair), p.members.count, optionsText(p.members.options)])).toEqual(FROM_THE_DOCUMENT);
    expect(prizesSchema.safeParse(DEFAULT_PRIZES).success).toBe(true);
  });

  it("refuses a place twice, a prize twice, and members with nothing to win", () => {
    const [first] = DEFAULT_PRIZES;
    expect(prizesSchema.safeParse([first, first]).success).toBe(false);
    expect(prizesSchema.safeParse([{ ...first, chair: ["ilm_free", "ilm_free"] }]).success).toBe(false);
    expect(prizesSchema.safeParse([{ ...first, members: { count: 2, options: [] } }]).success).toBe(false);
  });
});
