import { describe, expect, it } from "vitest";
import { weeklyNote } from "./weekly";

const none = { toSend: 0, bare: 0, minutes: 0, requests: 0, meetings: 0 };
describe("the Monday note", () => {
  it("stays quiet when there is nothing to say", () => expect(weeklyNote(none)).toBeNull());
  it("says what is waiting, people first", () =>
    expect(weeklyNote({ toSend: 4, bare: 1, minutes: 1, requests: 2, meetings: 1 })!.body).toBe("Waiting: 2 people asking to join; 1 meeting without minutes; 4 logs to send to IOU, 1 without evidence. 1 meeting this week."));
  it("counts members worth a call", () => expect(weeklyNote({ ...none, calls: 2 })!.body).toBe("Waiting: 2 members worth a call. No meetings this week."));
  it("mentions a committee with no meeting day", () => expect(weeklyNote({ ...none, noSchedule: true })!.body).toBe("Waiting: no regular meeting day set. No meetings this week."));
  it("gives good news too", () => expect(weeklyNote({ ...none, meetings: 2 })!.body).toBe("Nothing is waiting on you. 2 meetings this week."));
});
