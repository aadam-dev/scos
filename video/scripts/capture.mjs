// Takes sharp stills of the real screens, on the example data, and notes where each thing to
// point at is. Run it after a screen in the video changes, with SCOS on the demo database.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { chromium } = createRequire(path.join(ROOT, "package.json"))("@playwright/test");
const BASE = process.env.FILM_BASE_URL ?? "http://localhost:3177";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(BASE)) throw new Error("Only a local demo server may be filmed.");
const SHOTS = path.join(ROOT, "video/public/shots");
const PAGE = path.join(ROOT, "public/demo");
mkdirSync(SHOTS, { recursive: true });
mkdirSync(PAGE, { recursive: true });
const boxes = {};
const browser = await chromium.launch();

async function person(name, viewport, scale) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, reducedMotion: "reduce", colorScheme: "light" });
  ctx.setDefaultTimeout(15_000);
  await ctx.addInitScript(() => localStorage.setItem("scos:rail-collapsed", "1"));
  const p = await ctx.newPage();
  if (name) {
    await p.goto(`${BASE}/login`);
    await p.getByRole("button", { name: new RegExp(`^${name}`) }).click();
    await p.waitForURL((u) => !u.pathname.startsWith("/login"));
    await p.waitForTimeout(1000);
  }
  const settle = async () => {
    const later = p.getByRole("button", { name: /^(Not now|Skip)/ }).first();
    if (await later.isVisible().catch(() => false)) await later.click();
    await p.waitForFunction(() => !document.querySelector("main .skeleton"), null, { timeout: 15000 }).catch(() => {});
    await p.evaluate(() => document.fonts.ready);
    // The Guide button and the demo notice have their own place, not on top of the pictures.
    await p.addStyleTag({ content: "[data-guide-dock],.guide-dock{visibility:hidden!important} ::-webkit-scrollbar{display:none}" });
    await p.evaluate(() => {
      for (const b of document.querySelectorAll("button")) if (/^Guide\b/.test(b.innerText.trim())) b.style.visibility = "hidden";
      for (const n of document.querySelectorAll("p")) if (/^Demonstration workspace/.test(n.innerText)) n.style.display = "none";
    });
    await p.waitForTimeout(500);
  };
  return {
    p,
    go: async (where) => { await p.goto(BASE + where); await settle(); },
    /** `spots` are things to point at: a name and how to find it. */
    shot: async (file, spots = {}) => {
      await settle();
      const found = {};
      for (const [k, el] of Object.entries(spots)) {
        const b = await el.first().boundingBox();
        if (!b) throw new Error(`${file}: "${k}" is not on the screen`);
        found[k] = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
      }
      await p.screenshot({ path: path.join(SHOTS, `${file}.jpg`), type: "jpeg", quality: 92 });
      boxes[file] = { w: viewport.width, h: viewport.height, spots: found };
      console.log(file, JSON.stringify(found));
    },
    page: async (file) => { await settle(); await p.screenshot({ path: path.join(PAGE, `${file}.jpg`), type: "jpeg", quality: 82 }); },
  };
}
const to = (el, dy = 120) => el.first().evaluate((n, d) => window.scrollBy(0, n.getBoundingClientRect().top - d), dy);
const WIDE = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };
const PICTURE = { width: 1200, height: 800 };

async function officer() {
  const { p, go, shot } = await person("Sister Noor", WIDE, 2);
  await go("/officer/messages/new");
  await p.getByLabel("Headline").fill("Awareness Month reports are due on Tuesday");
  await p.getByLabel(/^(Message|What do you want to say)/).first().fill("Please send your report by Tuesday 5 January. Write to us if anything is stopping you.").catch(() => p.locator("main textarea").first().fill("Please send your report by Tuesday 5 January. Write to us if anything is stopping you."));
  await to(p.getByText("Who is it for?"), 60);
  await shot("compose", { everyone: p.getByText("Everyone", { exact: true }), headline: p.getByLabel("Headline"), body: p.locator("main textarea") });
  await go("/officer/messages");
  await p.getByRole("link", { name: /The evidence rules change/ }).first().click();
  await p.getByText("Who it has reached").waitFor();
  await p.waitForLoadState("networkidle").catch(() => {});
  await shot("reach", { seen: p.getByText("78%").first(), remind: p.getByRole("button", { name: /^(Remind|Reminding) .*\d+/ }), accra: p.getByRole("button", { name: /^Remind/ }).nth(1) });
  await go("/officer");
  await to(p.getByText("Committees compared"), 78);
  await shot("desk", { quiet: p.getByText("Gone quiet").first(), dhaka: p.getByRole("link", { name: /Dhaka/ }).first(), falling: p.getByText("1 fallen away", { exact: true }).first() });
  await go("/officer/committees?c=dhaka-sc");
  await to(p.getByText(/member falling away/), 200);
  await shot("dhaka", { halima: p.getByText("Halima Osei"), why: p.getByText(/Missed the last 3 meetings\. Came/), chip: p.getByText("Fallen away", { exact: true }).last(), talk: p.getByText("Rukaya Ansah") });
  await go("/officer/forms");
  await p.getByRole("link", { name: /Abdul Owusu/ }).first().click();
  await p.getByText("Grade and sign").waitFor();
  for (const [i, g] of ["Excellent", "Very good", "Excellent"].entries()) await p.getByText(g, { exact: true }).nth(i).click();
  await shot("form", { photo: p.getByText("See the photo").first(), grade: p.getByText("Very good", { exact: true }).nth(1), title: p.getByText("Grade and sign") });
  const sign = p.locator("main").getByRole("button", { name: /^Sign/ });
  await to(sign, 560);
  await shot("sign", { sign });
  await go("/officer/funding");
  await p.getByRole("link", { name: /Open day/ }).first().click();
  await p.getByText("Your decision").waitFor();
  await p.locator("main input[type=number], main input[inputmode=decimal]").nth(1).fill("60");
  await to(p.getByText("Your decision"), 90);
  await shot("budget", { line: p.locator("main input[type=number], main input[inputmode=decimal]").nth(1), total: p.getByText("You approve") });
  await go("/officer/awareness/judging");
  await p.getByRole("link", { name: "Awareness Month, spring" }).click();
  await p.getByRole("heading", { name: "Ranking" }).waitFor();
  await to(p.getByRole("heading", { name: "Ranking" }), 78);
  await shot("ranking", { first: p.getByText("Nairobi Student Committee"), mark: p.getByText(/^27\.8/) });
  await go("/officer/audit");
  await to(p.getByText("Latest", { exact: true }), 78);
  await shot("audit", { latest: p.getByText("Latest", { exact: true }), entry: p.locator("main li").nth(1) });
}

async function chair() {
  const { p, go, shot } = await person("Kwame", WIDE, 2);
  await go("/admin/meetings");
  await p.getByRole("link", { name: "Minutes" }).first().click();
  await p.getByRole("heading", { name: "Who came" }).waitFor();
  await to(p.getByRole("heading", { name: "Who came" }), 84);
  await shot("minutes", { came: p.getByRole("heading", { name: "Who came" }), present: p.getByText("Present", { exact: true }).nth(2), absent: p.getByText("Yusuf Rahman") });
  await go("/admin/taking-part");
  await shot("part", { yusuf: p.getByText("Yusuf Rahman"), why: p.getByText(/^Missed the last 2/), touch: p.getByText("I've been in touch").first() });
  await p.getByText("I've been in touch").first().click();
  await p.locator("main details[open] input:not([type=hidden]), main details[open] textarea").first().fill("Exams until the 20th, then back.");
  const save = p.locator("main details[open] button").first();
  await shot("note", { field: p.locator("main details[open] input:not([type=hidden]), main details[open] textarea"), save });
  await go("/awareness/report");
  await to(p.getByText("Contents", { exact: true }), 40);
  await shot("report", { contents: p.getByText("Contents", { exact: true }), title: p.getByRole("heading", { name: "Accra Student Committee" }) });
}

async function checkIn() {
  const { p, go, shot } = await person("Kwame", WIDE, 2);
  await go("/admin/meetings");
  await p.getByRole("link", { name: "Open" }).nth(2).click();
  await p.waitForURL(/\/meetings\/.{8}-/);
  await p.getByRole("button", { name: /check-in/i }).first().click();
  await p.waitForTimeout(2500);
  const id = p.url().match(/meetings\/([0-9a-f-]{36})/)[1];
  await go(`/admin/meetings/${id}/check-in`);
  await to(p.locator("main svg, main canvas, main img").last(), 200);
  // The film shows the address people will really see.
  await p.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode()); ) n.data = n.data.replace(/localhost:\d+/, "scos.aadambuilds.dev"); });
  await shot("checkin", { code: p.locator("main svg, main canvas, main img").last() });
}

async function treasurer() {
  const { p, go, shot } = await person("Fatima", WIDE, 2);
  await go("/finance");
  await shot("ledger", { balance: p.getByText("455.50") });
  const receipt = p.locator("main a[href^='/api/documents/']");
  await to(receipt, 260);
  await shot("receipts", { receipt });
}

async function member() {
  const { p, go, shot } = await person("Amina", PHONE, 3);
  await go("/activities");
  await to(p.getByText("Entries", { exact: true }), 110);
  await shot("logbook", { entry: p.locator("main").getByText("Executive meeting").first() });
  await go("/service-forms");
  await p.getByRole("link", { name: /IOU Student Committee: Accra/ }).first().click();
  await p.getByText("What happens next").waitFor();
  await shot("signed", { download: p.getByText("Download the signed form"), chip: p.getByText("Signed, to upload") });
  await go("/reports");
  const href = await p.locator("main a[href*='certificate']").first().getAttribute("href");
  await p.request.get(BASE + href);
  await go("/reports");
  const check = await p.locator("main a[href*='/verify']").first().getAttribute("href");
  const v = await person("", PHONE, 3);
  await v.go(new URL(check, BASE).pathname + new URL(check, BASE).search);
  await to(v.p.getByText("Amina Mensah"), 130);
  await v.shot("certificate", { name: v.p.getByText("Amina Mensah"), code: v.p.getByText(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/) });
}

async function pictures() {
  const o = await person("Sister Noor", PICTURE, 1.5);
  await o.go("/officer"); await to(o.p.getByText("Committees compared"), 84); await o.page("officer");
  await o.go("/officer/awareness/judging"); await o.p.getByRole("link", { name: "Awareness Month, spring" }).click(); await o.p.getByRole("heading", { name: "Ranking" }).waitFor(); await o.page("judge");
  const c = await person("Kwame", PICTURE, 1.5); await c.go("/admin/taking-part"); await c.page("chair");
  const t = await person("Fatima", PICTURE, 1.5); await t.go("/finance"); await t.page("treasurer");
  const m = await person("Amina", PICTURE, 1.5); await m.go("/activities"); await m.page("member");
}

const jobs = { officer, chair, treasurer, member, pictures };
const only = process.argv.slice(2);
const run = async (n, f) => { try { await f(); } catch (e) { process.exitCode = 1; await Promise.all(browser.contexts().flatMap((c) => c.pages()).map((q, i) => q.screenshot({ path: path.join(ROOT, `video/out/fail-${n}-${i}.jpg`), type: "jpeg" }).catch(() => {}))); console.error(`${n}: ${e.message.split("\n").slice(0, 4).join(" ")}`); } };
await Promise.all(Object.entries(jobs).filter(([n]) => !only.length || only.includes(n)).map(([n, f]) => run(n, f)));
// Last, because it opens a meeting, which changes the other screens.
if (!only.length || only.includes("checkIn")) await run("checkIn", checkIn);
await browser.close();
if (Object.keys(boxes).length) {
  const { readFileSync, existsSync } = await import("node:fs");
  const file = path.join(ROOT, "video/src/shots.json");
  const old = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  writeFileSync(file, `${JSON.stringify({ ...old, ...boxes }, null, 1)}\n`);
}
