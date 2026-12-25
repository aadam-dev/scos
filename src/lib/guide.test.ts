import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { allRegistryHrefs, appsFor, viewerFrom } from "./apps";
import { buildGuide, explainPage, PAGE_GUIDE } from "./guide";

const root = join(process.cwd(), "src");
const people = {
  member: viewerFrom({ role: "member" }, true),
  chair: viewerFrom({ role: "chair" }, true),
  treasurer: viewerFrom({ role: "member", position: "treasurer" }, true),
  officer: viewerFrom({ role: "member", platform_role: "officer" }, true),
};

describe("guide", () => {
  it("explains every page in the menu, and no page that is gone", () => {
    const hrefs = [...new Set(allRegistryHrefs())].sort();
    expect(Object.keys(PAGE_GUIDE).sort()).toEqual(hrefs);
  });

  it.each(Object.entries(people))("walks a %s through exactly the pages they can open", (_, viewer) => {
    const apps = appsFor(viewer);
    const tours = buildGuide(apps, "Someone");
    const visible = new Set(apps.flatMap((a) => a.destinations.map((d) => d.href)));
    const visited = tours.slice(1).flatMap((t) => t.steps.map((s) => s.route));
    expect(new Set(visited)).toEqual(visible);
    expect(tours).toHaveLength(apps.length + 1);
  });

  // The old tour pointed at elements that did not exist. Every fixed target must be in the source.
  it("only points at things that are on the screen", () => {
    const source = ["components/layout/app-shell.tsx", "components/layout/launcher.tsx", "components/guide/guide-dock.tsx", "app/(app)/dashboard/page.tsx"].map((f) => readFileSync(join(root, f), "utf8")).join("\n");
    const fixed = buildGuide(appsFor(people.chair), "Chair")[0]!.steps.map((s) => s.target).filter((t) => t && t !== "page-header");
    for (const target of fixed) expect(source, target).toContain(`data-tour="${target}"`);
    expect(source).toContain("data-tour={r.href}");
  });

  // On a phone the menu is hidden, so each step falls back to the page's heading.
  it("finds a heading to light on every page", () => {
    for (const href of new Set(allRegistryHrefs())) {
      const src = readFileSync(join(root, "app/(app)", href, "page.tsx"), "utf8");
      // A menu entry that only sends you elsewhere would end the tour there.
      expect(/<(PageHeader|Greeting)\b|data-tour="page-header"/.test(src), href).toBe(true);
    }
  });

  // The menu once offered officers Finance and Manage events, and both pages sent them away.
  it("never offers a page whose own guard turns that person away", () => {
    const guards: [RegExp, (v: (typeof people)["member"]) => boolean][] = [
      [/requireAdminProfile\(\)/, (v) => v.admin],
      [/requireOfficerProfile\(\)/, (v) => v.officer],
      [/requireFinanceProfile\(\)/, (v) => v.admin || v.treasurer],
    ];
    for (const [who, viewer] of Object.entries(people)) {
      for (const d of appsFor(viewer).flatMap((x) => x.destinations)) {
        const src = readFileSync(join(root, "app/(app)", d.href, "page.tsx"), "utf8");
        for (const [guard, allows] of guards) if (guard.test(src)) expect(allows(viewer), `${who} is offered ${d.href}`).toBe(true);
      }
    }
  });

  it("can explain a single page without moving away from it", () => {
    const tours = buildGuide(appsFor(people.member), "Member");
    expect(explainPage(tours, "/activities")).toMatchObject({ slug: "page", steps: [{ route: null, target: "page-header" }] });
    expect(explainPage(tours, null)).toBeNull();
    expect(existsSync(join(root, "content/tours"))).toBe(false);
  });
});
