import { describe, expect, it } from "vitest";
import { currencyChoices, rateIsOld, toUsd, typedNumber, usd } from "@/lib/money";

describe("amounts as people write them", () => {
  it.each([["45.75", 45.75], ["45,75", 45.75], ["12,5", 12.5], ["1,250", 1250], ["1,250.50", 1250.5], ["1 250.50", 1250.5], ["12,345,678", 12345678], ["0,307", 0.307], [".5", 0.5], ["7.", 7], ["30", 30]])("reads %s", (text, n) => expect(typedNumber(text)).toBe(n));
  it.each(["", " ", "12,3456", "1.250,50", "1,25,0", "-5", "1e9", "five", "0x10", null])("refuses %s", (text) => expect(typedNumber(text)).toBeNaN());
});

describe("exchange rates", () => {
  it("uses the rate as it is kept, to six decimals", () => expect(toUsd(100_000, 0.30712345)).toBe(Math.round((100_000 / 0.307123) * 100) / 100));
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
