#!/usr/bin/env node
/**
 * Renders every workflow film (F1..F8) to film/out/<slug>.mp4.
 * Usage (from film/):  npm run render:workflows
 * Optional: pass film ids to render a subset, e.g.  node scripts/render-workflows.mjs F1 F4
 */
import { spawnSync } from "node:child_process";

const SLUGS = {
  F1: "member-hours",
  F2: "chair-meeting",
  F3: "publish-event",
  F4: "awareness-submit",
  F5: "officer-review",
  F6: "map-palestine",
  F7: "treasurer-ledger",
  F8: "handover",
};

const wanted = process.argv.slice(2);
const ids = wanted.length ? wanted : Object.keys(SLUGS);

for (const id of ids) {
  const slug = SLUGS[id];
  if (!slug) {
    console.error(`Unknown film id: ${id}`);
    process.exit(1);
  }
  console.log(`Rendering ${id} (${slug})…`);
  const r = spawnSync(
    "npx",
    ["remotion", "render", "src/index.ts", id, `out/${slug}.mp4`],
    { stdio: "inherit" },
  );
  if (r.status !== 0) process.exit(r.status ?? 1);
}
