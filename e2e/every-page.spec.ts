import { appendFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Opens every page.tsx as every role. A page fails on an error screen, a console error, a dead link,
// a button with no name, sideways scrolling, or being open to someone it isn't for. Local stack only.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && SERVICE_KEY), "local stack only");

type Role = "visitor" | "member" | "chair" | "secretary" | "treasurer" | "officer";
const PEOPLE: Partial<Record<Role, string>> = { member: "Amina Mensah", chair: "Kwame Boateng", treasurer: "Fatima Diallo", officer: "Sister Noor" };

/** Every page file as a URL pattern, with route groups removed. */
function pages(dir = join(process.cwd(), "src/app"), url = "", signedIn = false): { path: string; signedIn: boolean }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      const group = /^\(.+\)$/.test(entry.name);
      return pages(join(dir, entry.name), group ? url : `${url}/${entry.name}`, signedIn || entry.name === "(app)");
    }
    return entry.name === "page.tsx" ? [{ path: url || "/", signedIn }] : [];
  });
}
const ALL = pages();

/** Pages that only some roles may open. Everyone else must end up somewhere else. */
function allowed(path: string, role: Role): boolean {
  const runs = role === "chair" || role === "secretary";
  if (path === "/admin/meetings/[id]/minutes") return runs || role === "officer";
  // The report pack is the officers' own; a chair looking around the desk is sent back to it.
  if (path === "/officer/report" || path.startsWith("/officer/forms")) return role === "officer";
  // The sample form is a member's: they, whoever runs the committee, and officers may read it.
  if (path === "/service-forms/[id]") return role !== "treasurer";
  if (path.startsWith("/officer")) return role === "officer" || role === "chair";
  if (path.startsWith("/admin") || path === "/chair" || path === "/announcements/new" || path === "/meetings/new") return runs;
  if (path.startsWith("/finance") || path.startsWith("/funding")) return runs || role === "treasurer";
  // Only whoever runs the meeting keeps its register; a visited person's details stay in their committee.
  if (path === "/meetings/[id]/attendance") return runs || role === "officer";
  if (path === "/visits/people/[id]") return runs;
  // The sample is a member's own problem: only they, whoever runs the committee, and officers may read it.
  if (path === "/requests/[id]") return role !== "treasurer";
  return true;
}
/** Pages that send people on by design. */
const FORWARDS: Record<string, string> = { "/membership": "/dashboard", "/onboarding": "/dashboard", "/admin/awareness": "/awareness/report", "/chair": "/admin", "/meetings/mode": "/meetings/live" };

let admin: SupabaseClient;
let ids: Record<string, string | undefined>;

test.beforeAll(async () => {
  admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const { data: accra } = await admin.from("committees").select("id, slug").eq("slug", "accra-sc").single();
  const own = async (table: string) => (await admin.from(table).select("id").eq("committee_id", accra!.id).limit(1).maybeSingle()).data?.id as string | undefined;
  const issue = async () => (await admin.from("officer_requests").select("id").eq("committee_id", accra!.id).eq("kind", "issue").limit(1).maybeSingle()).data?.id as string | undefined;
  const [meeting, announcement, funding, request, visit, person, report] = await Promise.all([
    own("meetings"), own("announcements"), own("funding_requests"), issue(), own("outreach_visits"), own("outreach_contacts"), own("awareness_reports"),
  ]);
  const { data: form } = await admin.from("service_forms").select("id, profiles!service_forms_member_id_fkey!inner(email)").eq("profiles.email", "amina.mensah@demo.scos.app").limit(1).maybeSingle();
  ids = {
    "/meetings/[id]": meeting, "/admin/meetings/[id]": meeting, "/announcements/[id]": announcement, "/funding/[id]": funding, "/officer/funding/[id]": funding,
    "/requests/[id]": request, "/officer/requests/[id]": request, "/visits/[id]": visit, "/service-forms/[id]": form?.id, "/officer/forms/[id]": form?.id, "/visits/people/[id]": person, "/officer/awareness/[reportId]": report,
    "/committees/[slug]": accra!.slug, "/demo/[slug]": "log-your-hours",
  };
});

/** A real address for a pattern, or null when the made-up data has no such record. */
function address(path: string): string | null {
  if (!path.includes("[")) return path;
  const key = Object.keys(ids).find((k) => path === k || path.startsWith(`${k}/`));
  const id = key && ids[key];
  return id ? path.replace(/\[[^\]]+\]/, id) : null;
}

/** The demo has no secretary button, so this signs one in with a password set on the local copy. */
async function signInSecretary(context: BrowserContext) {
  const { data: who } = await admin.from("profiles").select("id, email, committees!inner(slug)").eq("role", "secretary").eq("committees.slug", "accra-sc").eq("membership_status", "active").limit(1).single();
  const password = `Sweep-${crypto.randomUUID()}`;
  await admin.auth.admin.updateUserById(who!.id, { password });
  const { data, error } = await createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } }).auth.signInWithPassword({ email: who!.email, password });
  if (error) throw error;
  const value = `base64-${Buffer.from(JSON.stringify(data.session)).toString("base64url")}`;
  const name = `sb-${new URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
  const parts = value.match(/.{1,3180}/g)!;
  await context.addCookies(parts.map((part, i) => ({ name: parts.length > 1 ? `${name}.${i}` : name, value: part, url: BASE_URL })));
}

async function open(browser: Browser, role: Role): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  if (role === "secretary") await signInSecretary(context);
  const page = await context.newPage();
  if (PEOPLE[role]) {
    await page.goto("/login");
    await page.getByRole("button", { name: new RegExp(`^${PEOPLE[role]}`) }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  }
  return page;
}

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const role of ["visitor", "member", "chair", "secretary", "treasurer", "officer"] as Role[]) {
  test(`every page opens properly for a ${role}`, async ({ browser }) => {
    test.setTimeout(25 * 60_000);
    const page = await open(browser, role);
    const problems: string[] = [];
    const links = new Map<string, string>();
    let noise: string[] = [];
    page.on("pageerror", (e) => noise.push(`crash: ${e.message.slice(0, 200)}`));
    page.on("console", (m) => m.type() === "error" && noise.push(`console: ${m.text().slice(0, 200)}`));

    // Public pages are the same for everybody, so visitors cover them.
    for (const { path, signedIn } of ALL.filter((p) => (role === "visitor" ? true : p.signedIn))) {
      const to = address(path);
      if (!to) {
        // Certificates, judge links and journal posts have their own specs.
        console.log(`[${role}] no sample record for ${path}`);
        continue;
      }
      const say = (what: string) => problems.push(`${to}: ${what}`);
      noise = [];
      try {
        const answer = await page.goto(to, { waitUntil: "load", timeout: 45_000 });
        // Pages stream: a redirect or the real content can arrive after "load".
        await page.waitForFunction((at) => location.pathname !== at || document.querySelector("h1"), to, { timeout: 30_000 }).catch(() => undefined);
        await page.waitForTimeout(400);
        await page.waitForLoadState("load");
        await page.waitForFunction(() => document.querySelector("h1"), undefined, { timeout: 30_000 }).catch(() => undefined);
        const missing = await page.getByText(/page not found|could not be found|isn't here|doesn't exist/i).count();
        const landed = new URL(page.url()).pathname;
        if (role === "visitor" && signedIn) {
          if (landed !== "/login") say(`a visitor landed on ${landed}`);
          continue;
        }
        if (!allowed(path, role)) {
          if (landed === to && !missing && (answer?.status() ?? 0) < 400) say("open to someone it isn't for");
          continue;
        }
        if ((answer?.status() ?? 0) >= 400) say(`answered ${answer?.status()}`);
        const forwarded = path === "/funding/[id]/edit" || (role === "chair" && path.startsWith("/officer/messages")); // sent funding is read only; a chair writes to their own committee
        if (landed !== (FORWARDS[path] ?? to) && !forwarded) say(`landed on ${landed}`);
        if (await page.getByText(/something went wrong|application error|page not found/i).count()) say("shows an error screen");
        if (!(await page.locator("h1").count())) say("has no main heading");
        const wide = await sideways(page);
        if (wide > 1) say(`scrolls sideways by ${wide}px on a laptop`);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(150);
        const narrow = await sideways(page);
        if (narrow > 1) say(`scrolls sideways by ${narrow}px on a phone`);
        await page.setViewportSize({ width: 1280, height: 800 });
        const found = await page.evaluate(() => ({
          links: [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].map((a) => a.href),
          nameless: [...document.querySelectorAll<HTMLElement>("button, a[href]")].filter(
            (el) => el.offsetParent && !(el.textContent?.trim() || el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.title || el.querySelector("img[alt]:not([alt='']), svg title, .sr-only")),
          ).map((el) => el.outerHTML.slice(0, 120)),
        }));
        found.nameless.forEach((html) => say(`control with no name: ${html}`));
        for (const href of found.links) {
          const url = new URL(href);
          if (url.origin === new URL(BASE_URL).origin && !links.has(url.pathname + url.search)) links.set(url.pathname + url.search, to);
        }
        [...new Set(noise)].forEach(say);
      } catch (e) {
        say(`didn't load: ${(e as Error).message.split("\n")[0]}`);
      }
    }

    // Downloads and sign-in endpoints are left alone: only that a page behind each link exists.
    for (const [href, from] of links) {
      if (/^\/(api|auth)\//.test(href)) continue;
      const answer = await page.request.get(href, { timeout: 45_000 }).catch(() => null);
      if (!answer || answer.status() >= 400) problems.push(`${from}: link to ${href} answered ${answer?.status() ?? "nothing"}`);
    }

    if (process.env.SWEEP_OUT) appendFileSync(process.env.SWEEP_OUT, `${JSON.stringify({ role, links: links.size, problems })}\n`);
    await page.context().close();
    expect(problems, problems.join("\n")).toEqual([]);
  });
}
