/**
 * k6 load skeleton — Awareness Month deadline rush.
 *
 * Scenario: in the last hour before a cycle deadline many committee chairs sign
 * in and submit their report at once. We want p95 latency to hold and no
 * submission to be lost or 5xx'd.
 *
 * STAGING ONLY. Never point this at production (see docs/staging/README.md).
 *
 * Skeleton mode (no USERS_JSON): only exercises public pages, so it is safe to
 * run before staging chairs are seeded.
 *
 *   k6 run -e BASE_URL=https://scos-staging.example.com load/awareness-deadline.js
 *
 * Full mode:
 *
 *   k6 run \
 *     -e BASE_URL=https://scos-staging.example.com \
 *     -e SUPABASE_URL=https://<staging-ref>.supabase.co \
 *     -e SUPABASE_ANON_KEY=<staging anon key> \
 *     -e CYCLE_ID=<staging cycle uuid> \
 *     -e USERS_JSON='[{"email":"chair1@staging.test","password":"...","committee_id":"<uuid>"}]' \
 *     load/awareness-deadline.js
 *
 * TODO (first agent pass):
 *   - Seed N staging chairs, one committee each; put credentials in USERS_JSON.
 *   - Confirm the submit path (server action vs REST upsert) and adjust submitReport().
 *   - Record measured p95 in docs/testing/gauntlet.md.
 */
import http from "k6/http";
import { check, group, sleep } from "k6";
import { Counter, Rate, Trend } from "k6/metrics";

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:3000";
const SUPABASE_URL = __ENV.SUPABASE_URL || "";
const SUPABASE_ANON_KEY = __ENV.SUPABASE_ANON_KEY || "";
const CYCLE_ID = __ENV.CYCLE_ID || "";
const USERS = JSON.parse(__ENV.USERS_JSON || "[]");

// Cheap guard: refuse hosts that look like production.
if (/production|\bprod\b/i.test(BASE_URL + SUPABASE_URL)) {
  throw new Error("Refusing to run: BASE_URL / SUPABASE_URL looks like production.");
}

const submitDuration = new Trend("awareness_submit_duration", true);
const submitErrors = new Rate("awareness_submit_errors");
const submitted = new Counter("awareness_reports_submitted");

export const options = {
  scenarios: {
    deadline_rush: {
      executor: "ramping-arrival-rate",
      startRate: 1,
      timeUnit: "1s",
      preAllocatedVUs: 20,
      maxVUs: 100,
      stages: [
        { target: 5, duration: "1m" }, // a normal evening
        { target: 25, duration: "2m" }, // the rush
        { target: 25, duration: "2m" }, // hold
        { target: 0, duration: "30s" }, // drain
      ],
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<1500"],
    awareness_submit_duration: ["p(95)<2000"],
    awareness_submit_errors: ["rate<0.01"],
  },
};

function login(user) {
  const res = http.post(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    JSON.stringify({ email: user.email, password: user.password }),
    { headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY } },
  );
  check(res, { "login 200": (r) => r.status === 200 });
  return res.status === 200 ? res.json("access_token") : null;
}

/** Upsert through PostgREST so RLS applies. Replace if submits go through a server action. */
function submitReport(token, committeeId) {
  const body = {
    cycle_id: CYCLE_ID,
    committee_id: committeeId,
    status: "submitted",
    activities: [{ title: "k6 load test activity", participants: 25 }],
    reach: { people: 120 },
    lessons: "k6 load test — safe to delete.",
  };
  return http.post(
    `${SUPABASE_URL}/rest/v1/awareness_reports?on_conflict=cycle_id,committee_id`,
    JSON.stringify(body),
    {
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`,
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
    },
  );
}

export default function () {
  group("public pages stay fast during the rush", () => {
    const res = http.get(`${BASE_URL}/committees`);
    check(res, { "committees 200": (r) => r.status === 200 });
  });

  if (!USERS.length || !SUPABASE_URL || !CYCLE_ID) {
    sleep(1); // skeleton mode
    return;
  }

  const user = USERS[(__VU - 1) % USERS.length];
  const token = login(user);
  if (!token) {
    submitErrors.add(1);
    return;
  }

  group("submit awareness report", () => {
    const res = submitReport(token, user.committee_id);
    submitDuration.add(res.timings.duration);
    const ok = check(res, { "submit 2xx": (r) => r.status >= 200 && r.status < 300 });
    submitErrors.add(!ok);
    if (ok) submitted.add(1);
  });

  sleep(Math.random() * 2);
}
