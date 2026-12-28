import { describe, expect, it } from "vitest";
import { currencyChoices, rateIsOld, toUsd, usd } from "@/lib/money";

describe("exchange rates", () => {
  it("turns local money into dollars, to the cent", () => {
    expect(toUsd(410, 10)).toBe(41);
    expect(toUsd(100, 15.5)).toBe(6.45);
    expect(toUsd(1.005, 1)).toBe(1.01); // half a cent goes up, as in the database
    expect(toUsd(0, 10)).toBeNull();
    expect(toUsd(10, 0)).toBeNull();
    expect(toUsd(Number.NaN, 10)).toBeNull();
  });
  it("asks for a new rate after a week", () => {
    expect(rateIsOld({ checked_on: "2026-12-22" }, "2026-12-28")).toBe(false);
    expect(rateIsOld({ checked_on: "2026-12-21" }, "2026-12-28")).toBe(true);
  });
  it("offers the committee's own currency first, West and Central African francs too, and never dollars", () => {
    const { own, others } = currencyChoices([{ currency: "GHS" }]);
    expect(own.map((c) => c.code)).toEqual(["GHS"]);
    const codes = others.map((c) => c.code);
    expect(codes).toEqual(expect.arrayContaining(["NGN", "GMD", "XOF", "XAF", "PKR"]));
    for (const c of ["USD", "GHS", "XAU", "XTS"]) expect(codes).not.toContain(c);
  });
  it("writes dollars with their code", () => expect(usd(1234.5)).toBe("USD 1,234.50"));
});
