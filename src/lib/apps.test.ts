import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { allRegistryHrefs, appsFor, locate, viewerFrom, type Viewer } from "./apps";

const APP_DIR = join(process.cwd(), "src/app");

/** Every folder under src/app that a URL can reach, with route groups and dynamic segments resolved. */
function pageExists(href: string): boolean {
  const segments = href.split("/").filter(Boolean);
  const walk = (dir: string, rest: string[]): boolean => {
    if (!rest.length) {
      if (existsSync(join(dir, "page.tsx"))) return true;
      return groups(dir).some((g) => walk(join(dir, g), rest));
    }
    const [head, ...tail] = rest;
    if (existsSync(join(dir, head)) && walk(join(dir, head), tail)) return true;
    return groups(dir).some((g) => walk(join(dir, g), rest));
  };
  return walk(APP_DIR, segments);
}

function groups(dir: string): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && e.name.startsWith("("))
      .map((e) => e.name);
  } catch {
    return [];
  }
}

const member: Viewer = { active: true, admin: false, chair: false, treasurer: false, officer: false, practice: false };
const chair: Viewer = { active: true, admin: true, chair: true, treasurer: false, officer: false, practice: false };
const treasurer: Viewer = { ...member, treasurer: true };
const officer: Viewer = { active: true, admin: false, chair: false, treasurer: false, officer: true, practice: false };

describe("app registry", () => {
  it("every href resolves to a real page", () => {
    const missing = allRegistryHrefs().filter((h) => !pageExists(h));
    expect(missing).toEqual([]);
  });

  it("hrefs are unique", () => {
    const hrefs = allRegistryHrefs();
    const dupes = hrefs.filter((h, i) => hrefs.indexOf(h) !== i);
    expect(dupes).toEqual([]);
  });

  it("a member sees no management pages", () => {
    const rows = appsFor(member).flatMap((a) => a.destinations);
    expect(rows.some((d) => d.href.startsWith("/admin"))).toBe(false);
    expect(rows.some((d) => d.href.startsWith("/officer"))).toBe(false);
    expect(appsFor(member).map((a) => a.key)).not.toContain("finance");
  });

  it("a treasurer gets Finance without admin pages", () => {
    const keys = appsFor(treasurer).map((a) => a.key);
    expect(keys).toContain("finance");
    expect(appsFor(treasurer).flatMap((a) => a.destinations).some((d) => d.href.startsWith("/admin"))).toBe(false);
  });

  it("a chair manages inside each app", () => {
    const logbook = appsFor(chair).find((a) => a.key === "logbook");
    expect(logbook?.destinations.map((d) => d.href)).toContain("/admin/activities");
    expect(appsFor(chair).map((a) => a.key)).not.toContain("officer");
  });

  it("only an officer sees the Officer app", () => {
    expect(appsFor(officer).map((a) => a.key)).toContain("officer");
  });

  it("badges roll up to their app", () => {
    const logbook = appsFor(chair, { toReview: 3 }).find((a) => a.key === "logbook");
    expect(logbook?.count).toBe(3);
    expect(logbook?.destinations.find((d) => d.href === "/admin/activities")?.count).toBe(3);
  });

  it("the longest matching href wins", () => {
    const apps = appsFor(chair);
    expect(locate(apps, "/admin/planning").app?.key).toBe("planning");
    expect(locate(apps, "/admin").app?.key).toBe("committee");
    expect(locate(apps, "/meetings/abc").app?.key).toBe("meetings");
    expect(locate(apps, "/activities/new").destination?.href).toBe("/activities/new");
  });

  it("derives the viewer from a profile", () => {
    expect(viewerFrom({ role: "secretary", position: null, platform_role: null }, true).admin).toBe(true);
    expect(viewerFrom({ role: "chair" }, false).admin).toBe(false);
    expect(viewerFrom({ role: "member", platform_role: "officer" }, true).officer).toBe(true);
  });
});
