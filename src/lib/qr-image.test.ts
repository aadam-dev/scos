import { describe, expect, it } from "vitest";
import { cleanLink, fileName, printWidth, qrLayout, qrSvg } from "./qr-image";

describe("QR codes", () => {
  it.each([
    ["iou.edu.gm/?ref=accra", "https://iou.edu.gm/?ref=accra"],
    ["  https://iou.edu.gm/a?b=1&c=2 ", "https://iou.edu.gm/a?b=1&c=2"],
  ])("accepts %s", (raw, link) => expect(cleanLink(raw)).toBe(link));
  it.each(["", "hello", "http://iou.edu.gm", "javascript:alert(1)", "https://iou.edu.gm@evil.test/", "two words.com", `https://iou.edu.gm/${"a".repeat(600)}`])("refuses %s", (raw) => expect(cleanLink(raw)).toBeNull());

  it("keeps the words harmless and inside the picture", () => {
    const svg = qrSvg("https://iou.edu.gm/", '<script>"&', "blue");
    expect(svg).not.toContain("<script>");
    const l = qrLayout("https://iou.edu.gm/", "x".repeat(80));
    expect(l.text).toHaveLength(40);
    expect(l.text.length * l.font * 0.6).toBeLessThanOrEqual(l.size);
  });

  it("asks for a larger print when the code is denser", () => {
    expect(printWidth(33)).toBe(2);
    expect(printWidth(qrLayout(`https://iou.edu.gm/${"a".repeat(400)}`, "").size)).toBeGreaterThan(3);
  });

  it("names the file after the words", () => expect(fileName("https://iou.edu.gm/", "Study with IOU!")).toBe("qr-study-with-iou"));
});
