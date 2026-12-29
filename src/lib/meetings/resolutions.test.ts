import { describe, expect, it } from "vitest";
import { parseResolutions, resolutionLabel, signOffCandidates } from "./resolutions";

describe("parseResolutions", () => {
  it("numbers each decision line under its agenda item and strips bullets", () => {
    const r = parseResolutions({
      agenda_items: [
        { order: 1, topic: "Opening", decisions: "" },
        { order: 2, topic: "Budget", decisions: "- Approve USD 400 for the school visit\n\n2) Treasurer to report monthly\n• Defer the van hire" },
        { order: 3, topic: "AOB", decisions: "a. Next meeting on 2 Feb" },
      ],
    });
    expect(r).toEqual([
      { agenda_order: 2, seq: 1, text: "Approve USD 400 for the school visit" },
      { agenda_order: 2, seq: 2, text: "Treasurer to report monthly" },
      { agenda_order: 2, seq: 3, text: "Defer the van hire" },
      { agenda_order: 3, seq: 1, text: "Next meeting on 2 Feb" },
    ]);
    expect(resolutionLabel(r[1])).toBe("2.2");
  });

  it("handles missing minutes", () => {
    expect(parseResolutions(null)).toEqual([]);
  });
});

describe("signOffCandidates", () => {
  const people = [
    { id: "chair", role: "chair", position: null },
    { id: "sec", role: "secretary", position: null },
    { id: "vice", role: "member", position: "vice_chair" },
  ];
  it("asks the chair when the secretary wrote them", () => {
    expect(signOffCandidates({ preparerId: "sec", meetingChairId: null, people })).toEqual(["chair"]);
  });
  it("prefers the meeting's own chair", () => {
    expect(signOffCandidates({ preparerId: "sec", meetingChairId: "vice", people })).toEqual(["vice"]);
  });
  it("asks the vice chair when the chair wrote them", () => {
    expect(signOffCandidates({ preparerId: "chair", meetingChairId: null, people })).toEqual(["vice"]);
  });
  it("returns nobody when no one else can sign off", () => {
    expect(signOffCandidates({ preparerId: "chair", meetingChairId: null, people: people.slice(0, 2) })).toEqual([]);
  });
});

import { registerPeople, toCsv } from "./register";

describe("register", () => {
  const committee = [{ id: "a" }, { id: "b" }, { id: "c" }];
  it("uses the whole committee for an open meeting", () => {
    const joined = [{ id: "a", joined_date: "2026-09-01" }, { id: "late", joined_date: "2026-12-29" }];
    expect(registerPeople(joined, [], "committee", "2026-12-26T18:00:00+00:00").map((p) => p.id)).toEqual(["a"]);
    expect(registerPeople(committee, [{ profile_id: "a" }], "committee")).toHaveLength(3);
  });
  it("uses only invitees for a participants-only meeting", () => {
    expect(registerPeople(committee, [{ profile_id: "a" }, { profile_id: "c" }], "participants").map((p) => p.id)).toEqual(["a", "c"]);
  });
  it("quotes CSV fields and defuses formulas", () => {
    expect(toCsv([["Name", "Note"], ['Ama "AJ" Owusu', "=HYPERLINK(1)"]])).toBe('"Name","Note"\r\n"Ama ""AJ"" Owusu","\'=HYPERLINK(1)"');
  });
});
