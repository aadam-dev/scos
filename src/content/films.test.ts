import { describe, expect, it } from "vitest";
import { WORKFLOW_FILMS, formatDuration } from "./films";
import { WORKFLOWS } from "../../film/src/workflows";
import { PITCH_SCENES, WALKTHROUGH_SCENES, totalSeconds } from "../../film/src/script";
import { PITCH_FILM, WALKTHROUGH_FILM } from "./films";

describe("film catalog stays in sync with the Remotion scripts", () => {
  it("has F1..F8 with matching ids and slugs", () => {
    expect(WORKFLOWS.map((w) => w.id)).toEqual(["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8"]);
    expect(WORKFLOW_FILMS.map((f) => [f.id, f.slug])).toEqual(WORKFLOWS.map((w) => [w.id, w.slug]));
  });

  it("matches durations to the scripts", () => {
    for (const w of WORKFLOWS) {
      const entry = WORKFLOW_FILMS.find((f) => f.id === w.id)!;
      expect(entry.durationSec, w.id).toBe(totalSeconds(w.scenes));
    }
    expect(PITCH_FILM.durationSec).toBe(totalSeconds(PITCH_SCENES));
    expect(WALKTHROUGH_FILM.durationSec).toBe(totalSeconds(WALKTHROUGH_SCENES));
  });

  it("matches use cases to the scripts", () => {
    for (const w of WORKFLOWS) {
      const entry = WORKFLOW_FILMS.find((f) => f.id === w.id)!;
      expect(entry.useCases, w.id).toEqual(w.useCases);
    }
  });

  it("covers the required workflows", () => {
    const slugs = WORKFLOWS.map((w) => w.slug);
    for (const s of ["member-hours", "chair-meeting", "awareness-submit", "officer-review", "map-palestine"]) {
      expect(slugs).toContain(s);
    }
  });

  it("keeps scene ids unique and narration present", () => {
    for (const scenes of [PITCH_SCENES, WALKTHROUGH_SCENES, ...WORKFLOWS.map((w) => w.scenes)]) {
      const ids = scenes.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const s of scenes) {
        expect(s.narration.length).toBeGreaterThan(10);
        expect(s.seconds).toBeGreaterThan(0);
      }
    }
  });

  it("formats durations", () => {
    expect(formatDuration(75)).toBe("1:15");
    expect(formatDuration(42)).toBe("0:42");
  });
});
