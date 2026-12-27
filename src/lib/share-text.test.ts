import { describe, expect, it } from "vitest";
import { shareText } from "./share-text";

describe("messages for WhatsApp", () => {
  it("say when and where, and who they are from", () => {
    expect(shareText({ title: "Beach *clean*", body: " Bring gloves. ", startsAt: "2027-01-09T09:00:00Z", location: "Labadi", pageUrl: "https://x.test/events/1", from: "Accra Student Committee" })).toBe(
      "*Beach clean*\n\nBring gloves.\n\nWhen: Saturday 9 January at 09:00 GMT\nWhere: Labadi\nDetails: https://x.test/events/1\n\nAccra Student Committee",
    );
  });
  it("leave out what is not known", () => expect(shareText({ title: "News" })).toBe("*News*"));
});
