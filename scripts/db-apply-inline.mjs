#!/usr/bin/env node
/**
 * Applies a SQL migration file statement-by-statement via supabase db query.
 * Required for transaction-mode poolers that reject multi-statement prepared SQL.
 *
 *   DATABASE_URL=... node scripts/db-apply-inline.mjs supabase/migrations/FILE.sql
 */
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const url = process.env.DATABASE_URL;
const file = process.argv[2];
if (!url || !file) {
  console.error("Usage: DATABASE_URL=... node scripts/db-apply-inline.mjs path/to.sql");
  process.exit(1);
}

function splitSql(sql) {
  const parts = [];
  let buf = "";
  let i = 0;
  let inDollar = false;
  let tag = "";
  while (i < sql.length) {
    if (!inDollar && sql[i] === "$") {
      let j = i + 1;
      while (j < sql.length && sql[j] !== "$") j++;
      if (j < sql.length) {
        tag = sql.slice(i, j + 1);
        inDollar = true;
        buf += tag;
        i = j + 1;
        continue;
      }
    }
    if (inDollar) {
      if (sql.startsWith(tag, i)) {
        buf += tag;
        i += tag.length;
        inDollar = false;
        tag = "";
        continue;
      }
      buf += sql[i++];
      continue;
    }
    if (sql[i] === ";") {
      const stmt = buf.trim();
      if (stmt && !stmt.split("\n").every((l) => !l.trim() || l.trim().startsWith("--"))) {
        parts.push(stmt);
      }
      buf = "";
      i++;
      continue;
    }
    buf += sql[i++];
  }
  const tail = buf.trim();
  if (tail) parts.push(tail);
  return parts;
}

const sql = readFileSync(file, "utf8");
const stmts = splitSql(sql);
console.log(`Statements: ${stmts.length}`);

for (let n = 0; n < stmts.length; n++) {
  const stmt = stmts[n];
  process.stdout.write(`APPLY ${String(n + 1).padStart(3, "0")} `);
  const r = spawnSync(
    "npx",
    ["supabase", "db", "query", "--db-url", url, "--yes", stmt],
    { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }
  );
  const out = `${r.stdout || ""}${r.stderr || ""}`;
  if (out.includes("LegacyDbQueryExecError") || out.includes('"code":"Db')) {
    if (/already exists|duplicate/i.test(out)) {
      console.log("skip");
      continue;
    }
    console.log("FAIL");
    console.error(out.slice(-600));
    process.exit(2);
  }
  console.log("ok");
}
console.log("done");
