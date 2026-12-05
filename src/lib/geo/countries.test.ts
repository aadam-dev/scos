import { describe, expect, it } from "vitest";
import { assertPalestinePresent, COUNTRY_LABELS, PALESTINE_POLYGONS } from "./countries";

describe("Palestine map guarantees", () => {
  it("includes a Palestine country label", () => {
    const ps = COUNTRY_LABELS.find((c) => c.code === "PS");
    expect(ps?.name).toBe("Palestine");
  });

  it("includes West Bank and Gaza polygons", () => {
    const parts = PALESTINE_POLYGONS.features.map((f) => f.properties?.part);
    expect(parts).toContain("West Bank");
    expect(parts).toContain("Gaza");
  });

  it("fails loudly if Palestine is removed", () => {
    expect(assertPalestinePresent()).toBe(true);
  });
});
