#!/usr/bin/env node
/**
 * Verifies the Ghana public-tools migration is present on a remote Postgres.
 * Usage:
 *   DATABASE_URL='postgresql://...' node scripts/db-verify.mjs
 * Password in the URL must be percent-encoded.
 */
import { spawnSync } from "node:child_process";

const url = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
if (!url) {
  console.error("Set DATABASE_URL (percent-encoded) to the pooler session/transaction URL.");
  process.exit(1);
}

function query(sql) {
  const r = spawnSync(
    "npx",
    ["supabase", "db", "query", "--db-url", url, "--yes", "--read-only", sql],
    { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }
  );
  const out = `${r.stdout || ""}${r.stderr || ""}`;
  if (out.includes("LegacyDbQueryExecError") || out.includes("LegacyDbConnectError")) {
    throw new Error(out.slice(-800));
  }
  const match = out.match(/"rows"\s*:\s*(\[[\s\S]*?\])\s*,\s*"warning"/);
  if (!match) {
    // DDL-style success with no rows
    if (/CREATE|ALTER|INSERT|DROP|ok/i.test(out) && !/"_tag":"Error"/.test(out)) {
      return [];
    }
    throw new Error(`Could not parse query result:\n${out.slice(-800)}`);
  }
  return JSON.parse(match[1]);
}

const checks = [];

function check(name, ok, detail = "") {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

try {
  const tables = query(
    "select tablename from pg_tables where schemaname='public' and tablename in ('internship_applications','outreach_opportunities','outreach_signups','committee_assets','sc_webinars') order by 1"
  ).map((r) => r.tablename);
  const expected = [
    "committee_assets",
    "internship_applications",
    "outreach_opportunities",
    "outreach_signups",
    "sc_webinars",
  ];
  for (const t of expected) {
    check(`table ${t}`, tables.includes(t));
  }

  const cols = query(
    "select column_name from information_schema.columns where table_schema='public' and table_name='profiles' and column_name like 'academy_quiz%' order by 1"
  ).map((r) => r.column_name);
  check("profiles.academy_quiz_passed_at", cols.includes("academy_quiz_passed_at"));
  check("profiles.academy_quiz_score", cols.includes("academy_quiz_score"));

  const buckets = query("select id from storage.buckets where id='committee-assets'");
  check("storage bucket committee-assets", buckets.length === 1);

  const mig = query(
    "select version from supabase_migrations.schema_migrations where version='20260914010000'"
  );
  check("migration row 20260914010000", mig.length === 1);

  const policies = query(
    `select pol.polname
     from pg_policy pol
     join pg_class c on c.oid = pol.polrelid
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relname in ('internship_applications','outreach_opportunities','outreach_signups','committee_assets','sc_webinars')
     order by 1`
  );
  check("public table policies (>=10)", policies.length >= 10, `found ${policies.length}`);

  const storagePolicies = query(
    `select pol.polname
     from pg_policy pol
     join pg_class c on c.oid = pol.polrelid
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'storage' and c.relname = 'objects'
       and pol.polname like 'committee assets%'`
  );
  check("storage policies for committee-assets (>=3)", storagePolicies.length >= 3, `found ${storagePolicies.length}`);

  // Global platform foundation (20261205190000) — soft checks so Ghana-only DBs still report clearly.
  const globalTables = query(
    "select tablename from pg_tables where schemaname='public' and tablename in ('events','awareness_cycles','awareness_reports','audit_log','officer_invites','announcements','finance_entries') order by 1"
  ).map((r) => r.tablename);
  for (const t of [
    "events",
    "awareness_cycles",
    "awareness_reports",
    "audit_log",
    "officer_invites",
    "announcements",
    "finance_entries",
  ]) {
    check(`global table ${t}`, globalTables.includes(t), globalTables.includes(t) ? "" : "apply 20261205190000_global_platform_foundation.sql");
  }

  const geoCols = query(
    "select column_name from information_schema.columns where table_schema='public' and table_name='committees' and column_name in ('country_code','city','lat','lon','is_public','is_placeholder') order by 1"
  ).map((r) => r.column_name);
  check("committees geo columns", geoCols.length >= 6, `found ${geoCols.join(",") || "none"}`);

  const officerFn = query(
    "select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and proname='is_sc_officer'"
  );
  check("function is_sc_officer()", officerFn.length === 1);

  const globalMig = query(
    "select version from supabase_migrations.schema_migrations where version='20261205190000'"
  );
  check("migration row 20261205190000", globalMig.length === 1);

  const failed = checks.filter((c) => !c.ok);
  if (failed.length) {
    console.error(`\n${failed.length} check(s) failed.`);
    process.exit(2);
  }
  console.log(`\nAll ${checks.length} checks passed.`);
} catch (err) {
  console.error(String(err?.message || err));
  process.exit(1);
}
