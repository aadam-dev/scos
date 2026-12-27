import { describe, expect, it } from "vitest";
import { fileUrl, libraryHref, readLibraryFilters, recordHref, sizeText } from "./library";

describe("document library", () => {
  it("ignores filters it does not know, and characters that would change the query", () => {
    expect(readLibraryFilters({ folder: "secret", q: ' a,b)("%_ ', committee: "x", page: "-4" })).toEqual({ folder: null, q: "a b", committee: null, page: 0 });
    expect(readLibraryFilters({ folder: "receipts", page: "3" })).toMatchObject({ folder: "receipts", page: 3 });
  });
  it("goes back to the first page when a filter changes", () => {
    const f = readLibraryFilters({ folder: "receipts", q: "rice", page: "3" });
    expect(libraryHref(f, { folder: null })).toBe("/documents?q=rice");
    expect(libraryHref(f, { page: 4 })).toBe("/documents?folder=receipts&q=rice&page=4");
  });
  it("sends each file through a route that checks access", () => {
    expect(fileUrl({ source: "documents", id: "1" }, true)).toBe("/api/documents/1?download=1");
    expect(fileUrl({ source: "archive", id: "1" })).toBe("/api/library/archive/1");
  });
  it("only links to records the person can open", () => {
    const officer = { officer: true, admin: false };
    expect(recordHref({ entity_type: "finance_entry", entity_id: "1" }, officer)).toBeNull();
    expect(recordHref({ entity_type: "activity", entity_id: "1" }, { officer: false, admin: false })).toBe("/activities");
  });
  it("writes sizes people can read", () => expect([sizeText(null), sizeText(400), sizeText(2_450_000)]).toEqual([null, "1 KB", "2.5 MB"]));
});
