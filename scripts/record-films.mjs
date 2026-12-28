#!/usr/bin/env node
// Makes the walkthrough videos for /demo from the real screens.
//
//   node scripts/record-films.mjs [film ...]        (needs ffmpeg, and SCOS running on made-up demo data)
//
// Each scene is one sharp still of the screen, a caption under it and a pointer moving to
// what is about to be pressed. Stills never stutter, so the result is the same on a slow machine.
// It refuses to run against anything but a local server: only made-up people may appear.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { chromium } from "@playwright/test";

const run = promisify(execFile);
const BASE = process.env.FILM_BASE_URL ?? "http://localhost:3177";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(BASE)) throw new Error("Films are recorded from a local demo server only.");
const OUT = path.resolve("public/films");
const LIST = path.resolve("src/content/films.json");
const W = 1280;
const H = 720;
const BAR = 120; // the caption bar, in the same units as the page
const SCALE = 1.25; // 1600 x 1050 in the finished video

const AMINA = "Amina Mensah";
const KWAME = "Kwame Boateng";
const FATIMA = "Fatima Diallo";
const NOOR = "Sister Noor";

/** `s(caption, target)` keeps the screen as it is, with the pointer moving to the target. */
const FILMS = {
  "log-hours": {
    title: "Log your service hours",
    play: async ({ as, s }) => {
      const p = await as(AMINA, "/activities");
      await s(p, "Amina has just finished a morning at the information table.", p.getByRole("link", { name: "Log an activity" }).first(), true);
      await p.waitForURL(/activities\/new/);
      await p.getByLabel("In a few words").fill("Information table at Madina");
      await s(p, "She writes what she did in a few words.", p.getByLabel("In a few words"));
      await p.getByLabel("Hours").first().fill("3");
      await p.getByLabel("Where").fill("Madina, Accra");
      await p.getByLabel("Kind", { exact: true }).selectOption("Jummah booth");
      await s(p, "How long it took, where it was, and the kind of work.", p.getByLabel("Kind", { exact: true }));
      await p.getByLabel("What happened").fill("Answered questions about studying with IOU. Eleven people took a leaflet.");
      await s(p, "A line about what happened, and a photo if she has one.", p.getByText("Photo or file").first());
      await s(p, "One press puts it in her logbook.", p.getByRole("button", { name: "Save to my logbook" }), true);
      await p.waitForURL(/activities(\?|$)/, { timeout: 40000 });
      await s(p, "It shows what is still missing, so nothing is a surprise later.", p.getByText("Information table at Madina").first());
      await s(p, "IOU makes the final decision on hours. SCOS keeps the record ready.");
    },
  },
  "run-a-meeting": {
    title: "Run a meeting",
    play: async ({ as, s }) => {
      const p = await as(KWAME, "/meetings");
      await s(p, "Every meeting is in one place, with what is still to do.", p.getByRole("link", { name: "Schedule a meeting" }).first(), true);
      await p.waitForURL(/meetings\/new/);
      await p.getByLabel("Title").fill("Planning the open day");
      await s(p, "Kwame names it and sets the time.", p.getByLabel("Title"));
      await p.getByLabel("Agenda (one item per line)").fill("Who speaks\nThe hall\nBudget");
      await s(p, "The agenda becomes the outline for the minutes.", p.getByLabel("Agenda (one item per line)"));
      await s(p, "One press invites the whole committee.", p.getByRole("button", { name: "Schedule and invite" }));
      const m = await as(AMINA, "/meetings");
      await s(m, "Members answer in one tap. At the meeting they check in with a code.", m.getByRole("button", { name: "I'll be there" }).first());
      const k = await as(KWAME, "/meetings");
      await s(k, "Afterwards SCOS shows whose minutes are waiting.", k.getByRole("link", { name: /Review and sign off/ }).first(), true);
      await k.waitForURL(/meetings\/.+/);
      await s(k, "Once the chair signs them off, every member can read what was decided.");
    },
  },
  "publish-an-event": {
    title: "Publish an event",
    play: async ({ as, s }) => {
      const p = await as(KWAME, "/admin/events");
      await s(p, "Events show who is coming, as the replies arrive.", p.getByRole("heading", { name: "Events", exact: true }));
      await p.getByLabel("What is it called?").fill("Book drive for Madina schools");
      await p.getByLabel("What will happen").fill("Bring books you have finished with. We sort them and take them to two schools.");
      await s(p, "To add one, say what it is and what will happen.", p.getByLabel("What will happen"));
      await s(p, "Choose who it is for: everyone, or only your members.", p.getByLabel("Who it is for"));
      await s(p, "Publish it now, or save it for later.", p.getByRole("button", { name: "Save event" }));
      await p.goto(`${BASE}/admin/events`);
      await s(p, "SCOS writes the WhatsApp message for you to send.", p.getByRole("button", { name: /^Share .* on WhatsApp/ }).or(p.getByRole("link", { name: /^Share .* on WhatsApp/ })).first());
      const m = await as(AMINA, "/my-events");
      await s(m, "Members reply on their own page and get a reminder before it starts.");
    },
  },
  visits: {
    title: "Record a visit and follow up",
    play: async ({ as, s }) => {
      const p = await as(KWAME, "/visits");
      await s(p, "After a visit, the names on paper usually get lost.", p.getByRole("heading", { level: 1 }));
      await p.getByLabel("What was it?").fill("Stall at the Madina market");
      await s(p, "Record the visit, then add the people you met.", p.getByRole("button", { name: "Save and add people" }));
      await p.goto(`${BASE}/visits`);
      await s(p, "Each visit keeps its own list.", p.getByRole("link", { name: /Careers talk/ }).first(), true);
      await p.waitForURL(/visits\/.+/);
      await s(p, "Only people who agreed to be contacted are kept, with a guardian's word for anyone under 18.");
      await p.goto(`${BASE}/visits/people`);
      await s(p, "Follow-ups shows who is due a call, and who is making it.", p.getByRole("link", { name: /^Due now/ }));
      await s(p, "Contact details stay with the people doing the follow-up and the committee's leads.");
    },
  },
  "awareness-report": {
    title: "The Awareness Month report",
    play: async ({ as, s }) => {
      const m = await as(AMINA, "/awareness");
      await s(m, "During Awareness Month, members add evidence as they go.", m.getByLabel("Title"));
      const p = await as(KWAME, "/awareness/report");
      await s(p, "It gathers into one report, already in the right sections.", p.getByRole("link", { name: /Team activities/ }).first());
      await p.getByRole("link", { name: /Team activities/ }).first().click();
      await s(p, "Activities, photos and the people who took part are filled in from the evidence.");
      await p.getByRole("link", { name: /Challenges and lessons/ }).first().click();
      await s(p, "The committee writes the parts only it can: challenges, lessons and recommendations.");
      await p.goto(`${BASE}/awareness/report`);
      await s(p, "When it is ready, it goes to the chair for sign-off, then to the SC Officers.", p.getByRole("button", { name: "Send to the chair for sign-off" }));
    },
  },
  judging: {
    title: "Judge the reports",
    play: async ({ as, s }) => {
      const p = await as(NOOR, "/officer/awareness/judging");
      await s(p, "Every accepted report is scored by the same panel, on the same questions.", p.getByRole("heading", { name: "Judging", exact: true }));
      await s(p, "Judges don't need an account. Each gets a private link that opens only the reports.");
      await p.getByRole("heading", { name: "What judges score" }).scrollIntoViewIfNeeded();
      await s(p, "Each question is scored from 0 to 5, and every score has a description.", p.getByRole("heading", { name: "What judges score" }));
      await p.getByRole("heading", { name: "Ranking" }).scrollIntoViewIfNeeded();
      await s(p, "When judging closes, the averages make a ranking. SCOS points out ties and wide disagreement.", p.getByRole("heading", { name: "Ranking" }));
      await p.getByRole("heading", { name: "Publish the results" }).scrollIntoViewIfNeeded();
      await s(p, "The all-rep meeting settles it, then an officer publishes the results.", p.getByRole("heading", { name: "Publish the results" }));
    },
  },
  treasurer: {
    title: "Keep the ledger",
    play: async ({ as, s }) => {
      const p = await as(FATIMA, "/finance");
      await s(p, "The ledger shows where the money stands.", p.getByRole("heading", { name: "Where we stand" }));
      await s(p, "One entry has no receipt, and SCOS says so.", p.getByRole("link", { name: /Receipt missing/ }));
      const amount = p.getByLabel("Amount", { exact: true });
      await amount.scrollIntoViewIfNeeded();
      await amount.fill("180");
      await p.getByLabel("What was it?").fill("Printing 200 flyers");
      await s(p, "A new expense needs an amount and what it was for.", p.getByLabel("What was it?"));
      await s(p, "Add the receipt at the same time, then save.", p.getByRole("button", { name: "Add to the ledger" }));
      await p.goto(`${BASE}/finance`);
      await s(p, "Every change keeps its history, so a handover takes minutes.", p.getByRole("button", { name: /^History of/ }).first());
    },
  },
  "officer-desk": {
    title: "The officer desk",
    play: async ({ as, s }) => {
      const p = await as(NOOR, "/officer");
      await s(p, "SC Officers see every committee on one page.", p.getByRole("heading", { name: "Officer desk" }));
      await s(p, "What needs a decision comes first.", p.getByRole("link", { name: /^Decide/ }));
      await p.goto(`${BASE}/officer/committees`);
      await s(p, "Committees are compared by the same written rules, with the reasons shown.", p.getByRole("link", { name: "Needs a word" }).first(), true);
      await p.waitForTimeout(900);
      await s(p, "So an officer knows who to call, and why.");
      await p.goto(`${BASE}/officer/audit`);
      await s(p, "The audit trail answers who changed what, and when. Nobody can edit it.", p.getByRole("heading", { name: "Latest" }));
      await p.goto(`${BASE}/officer/report`);
      await s(p, "The semester report is one download, as a PDF or for Excel.", p.getByRole("link", { name: "Download PDF" }));
    },
  },
  map: {
    title: "Find a committee",
    play: async ({ open, s }) => {
      const p = await open("/committees");
      await p.waitForTimeout(5000);
      await s(p, "Anyone can find a Student Committee on the map, without an account.");
      await s(p, "Palestine is drawn and labelled, and it always will be.");
      const card = p.locator('main a[href^="/committees/"]').first();
      await card.scrollIntoViewIfNeeded();
      await s(p, "Each committee has a public page with its events and how to join.", card, true);
      await p.waitForURL(/committees\/.+/);
      await s(p, "It never names members or shows their details.");
    },
  },
};

FILMS.overview = {
  title: "SCOS in two minutes",
  play: async ({ as, open, s }) => {
    let p = await open("/");
    await s(p, "SCOS is one place for everything an IOU Student Committee does.");
    p = await as(AMINA, "/dashboard");
    await s(p, "Members see what needs them today, and nothing else.", p.getByRole("heading", { name: "Needs you" }));
    await p.goto(`${BASE}/activities/new`);
    await p.getByLabel("In a few words").fill("Information table at Madina");
    await s(p, "They log service in under a minute, from a phone if they like.", p.getByRole("button", { name: "Save to my logbook" }));
    await p.goto(`${BASE}/reports`);
    await s(p, "Their hours turn into a report and a certificate anyone can check.", p.getByRole("link", { name: "Download PDF" }).first());
    p = await as(KWAME, "/dashboard");
    await s(p, "The chair starts with what is waiting: logs, minutes, people who want to join.", p.getByRole("heading", { name: "Needs you" }));
    await p.goto(`${BASE}/admin/activities`);
    await s(p, "Logs are checked against their proof, then marked as sent to IOU. IOU decides.", p.getByRole("button", { name: "Mark as sent to IOU" }));
    await p.goto(`${BASE}/meetings`);
    await s(p, "Meetings keep their agenda, attendance, minutes and decisions together.");
    await p.goto(`${BASE}/visits/people`);
    await s(p, "People met on a visit get a follow-up date, so nobody is forgotten.", p.getByRole("link", { name: /^Due now/ }));
    p = await as(FATIMA, "/finance");
    await s(p, "The treasurer keeps every entry with its receipt.", p.getByRole("heading", { name: "Where we stand" }));
    p = await as(KWAME, "/awareness/report");
    await s(p, "Awareness Month evidence becomes one report, ready for the SC Officers.");
    p = await as(NOOR, "/officer");
    await s(p, "Officers see every committee, and what needs a decision.", p.getByRole("link", { name: /^Decide/ }));
    await p.goto(`${BASE}/officer/awareness/judging`);
    await s(p, "A panel scores the reports on the same questions, and the all-rep meeting agrees the ranking.", p.getByRole("heading", { name: "Ranking" }));
    await p.goto(`${BASE}/officer/report`);
    await s(p, "The whole semester is one download.", p.getByRole("link", { name: "Download PDF" }));
    p = await open("/demo");
    await s(p, "Now try it yourself. Nothing you do on the demo page is saved.", p.getByRole("link", { name: "Try it yourself" }));
  },
};

// ── Recording ────────────────────────────────────────────────────────────────

const escapeHtml = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const font = readFileSync("src/lib/pdf/fonts/inter-latin-400-normal.woff").toString("base64");
const readFor = (text) => Math.max(3.4, Math.min(6.4, 1.5 + text.split(/\s+/).length * 0.3));

async function record(browser, slug) {
  const film = FILMS[slug];
  const dir = mkdtempSync(path.join(tmpdir(), "scos-film-"));
  const contexts = new Map();
  const scenes = [];
  try {
    const context = async () => {
      const c = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE, reducedMotion: "reduce", colorScheme: "light" });
      c.setDefaultTimeout(120_000);
      return c;
    };
    const settle = async (p) => {
      await p.waitForLoadState("load");
      await p.evaluate(() => document.fonts.ready);
      await p.waitForFunction(() => !document.querySelector("main .skeleton"), null, { timeout: 15000 }).catch(() => {});
      // The floating Guide button has its own place in SCOS, but here it would sit on top of tables.
      await p.evaluate(() => { for (const b of document.querySelectorAll("button")) if (/^Guide\b/.test(b.innerText.trim())) b.style.visibility = "hidden"; });
      await p.waitForTimeout(p.url().endsWith("/dashboard") ? 1500 : 500);
      const later = p.getByRole("button", { name: /^Not now/ }).first();
      if (await later.isVisible().catch(() => false)) {
        await later.click();
        await p.waitForTimeout(500);
      }
    };
    const as = async (name, where) => {
      let ctx = contexts.get(name);
      if (!ctx) {
        ctx = await context();
        contexts.set(name, ctx);
        const p = await ctx.newPage();
        // Guides and welcome boxes have their own place. They are not part of these films.
        await p.goto(`${BASE}/login`);
        await p.getByRole("button", { name: new RegExp(`^${name}`) }).click();
        await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 });
        await p.waitForTimeout(1200);
        const later = p.getByRole("button", { name: /^(Not now|Skip|Close|Maybe later)/ }).first();
        if (await later.isVisible().catch(() => false)) await later.click();
      }
      const p = ctx.pages()[0];
      await p.goto(`${BASE}${where}`);
      return p;
    };
    const open = async (where) => {
      if (!contexts.has("")) contexts.set("", await context());
      const ctx = contexts.get("");
      const p = ctx.pages()[0] ?? (await ctx.newPage());
      await p.goto(`${BASE}${where}`);
      return p;
    };
    const s = async (p, caption, target, press = false) => {
      await settle(p);
      let to = null;
      if (target) {
        const el = target.first();
        await el.scrollIntoViewIfNeeded();
        const box = await el.boundingBox();
        if (!box) throw new Error(`${slug}: nothing to point at for "${caption}"`);
        // Resting on its lower edge, past the words, so the pointer never covers what it points at.
        to = { x: Math.round(box.x + Math.min(box.width * 0.72, 150)), y: Math.round(box.y + box.height * 0.8) };
      }
      const file = path.join(dir, `${scenes.length}.png`);
      await p.screenshot({ path: file });
      scenes.push({ caption, file, to, press });
      if (press) await target.first().click();
    };
    await film.play({ as, open, s });
    await render(browser, slug, film, scenes, dir);
  } finally {
    await Promise.all([...contexts.values()].map((c) => c.close()));
    rmSync(dir, { recursive: true, force: true });
  }
}

/** One picture per scene, joined by short fades, with the pointer moved by ffmpeg. */
async function render(browser, slug, film, scenes, dir) {
  const page = await browser.newPage({ viewport: { width: W, height: BAR }, deviceScaleFactor: SCALE });
  const css = `@font-face{font-family:I;src:url(data:font/woff;base64,${font})}*{margin:0;box-sizing:border-box}body{font-family:I;background:transparent}`;
  for (const [i, scene] of scenes.entries()) {
    await page.setContent(`<style>${css}main{height:${BAR}px;background:#123b86;color:#fff;display:grid;grid-template-columns:1fr auto;align-items:center;gap:40px;padding:0 44px}p{font-size:27px;line-height:1.3;letter-spacing:-.01em;text-wrap:balance}span{font-size:16px;opacity:.75}</style><main><p>${escapeHtml(scene.caption)}</p><span>${i + 1} / ${scenes.length}</span></main>`);
    await page.evaluate(() => document.fonts.ready);
    if (await page.evaluate(() => document.querySelector("p").scrollHeight > 78)) throw new Error(`${slug}: caption too long: ${scene.caption}`);
    await page.screenshot({ path: path.join(dir, `c${i}.png`) });
  }
  await page.setViewportSize({ width: 48, height: 48 });
  await page.setContent(`<style>${css}</style><svg width="48" height="48" viewBox="0 0 48 48"><circle cx="24" cy="24" r="21" fill="#1a62c4" fill-opacity=".22"/><path d="M24 24l3.6 15.5 3.9-6.3 7.3-1.1z" fill="#0d1320" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>`);
  await page.screenshot({ path: path.join(dir, "pointer.png"), omitBackground: true });
  await page.close();

  const px = (n) => Math.round(n * SCALE);
  const FADE = 0.35;
  const FPS = 25;
  const inputs = [];
  const filters = [];
  const cues = [];
  let last = { x: W * 0.62, y: H * 0.62 };
  let at = 0;
  scenes.forEach((scene, i) => {
    const length = readFor(scene.caption);
    const frames = Math.ceil((length + FADE) * FPS);
    inputs.push("-i", scene.file, "-i", path.join(dir, `c${i}.png`), "-i", path.join(dir, "pointer.png"));
    const [a, b, c] = [i * 3, i * 3 + 1, i * 3 + 2];
    const to = scene.to ?? last;
    // Rests, then travels with an ease, arriving with time left to read.
    const ease = `(1-pow(1-min(max((t-0.7)/0.9,0),1),3))`;
    const x = `${px(last.x - 24)}+(${px(to.x) - px(last.x)})*${ease}`;
    const y = `${px(last.y - 24)}+(${px(to.y) - px(last.y)})*${ease}`;
    // The picture is put together once and then repeated from memory, which is what keeps this quick.
    const hold = `loop=loop=${frames}:size=1:start=0,setpts=N/${FPS}/TB,fps=${FPS},trim=duration=${(length + FADE).toFixed(2)}`;
    filters.push(`[${a}:v]pad=${px(W)}:${px(H + BAR)}:0:0[p${i}]`, `[p${i}][${b}:v]overlay=0:${px(H)},format=yuv420p,${hold}[q${i}]`, `[${c}:v]format=yuva420p,${hold}[k${i}]`, `[q${i}][k${i}]overlay=x='${x}':y='${y}':eval=frame:shortest=1,settb=AVTB,setpts=PTS-STARTPTS[s${i}]`);
    cues.push({ at: Math.round(at * 10) / 10, until: at + length, text: scene.caption });
    last = to;
    at += length;
  });
  let joined = "s0";
  scenes.forEach((_, i) => {
    if (!i) return;
    filters.push(`[${joined}][s${i}]xfade=transition=fade:duration=${FADE}:offset=${cues[i].at.toFixed(2)}[j${i}]`);
    joined = `j${i}`;
  });
  mkdirSync(OUT, { recursive: true });
  const mp4 = path.join(OUT, `${slug}.mp4`);
  await run("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", filters.join(";"), "-map", `[${joined}]`, "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-threads", "3", "-an", mp4], { maxBuffer: 1 << 26 });
  await run("ffmpeg", ["-y", "-loglevel", "error", "-ss", "1", "-i", mp4, "-frames:v", "1", "-q:v", "4", path.join(OUT, `${slug}.jpg`)]);
  const stamp = (t) => new Date(t * 1000).toISOString().slice(11, 23);
  writeFileSync(path.join(OUT, `${slug}.vtt`), `WEBVTT\n\n${cues.map((c) => `${stamp(c.at)} --> ${stamp(c.until)}\n${c.text}`).join("\n\n")}\n`);
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp4]);
  made[slug] = { slug, title: film.title, seconds: Math.round(Number(stdout)), cues: cues.map(({ at: when, text }) => ({ at: when, text })) };
  console.log(`${slug}: ${made[slug].seconds} s, ${(statSync(mp4).size / 1e6).toFixed(1)} MB, ${scenes.length} scenes`);
}

const made = Object.fromEntries((existsSync(LIST) ? JSON.parse(readFileSync(LIST, "utf8")) : []).map((f) => [f.slug, f]));
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(FILMS);
const browser = await chromium.launch();
const queue = [...wanted];
const failed = [];
await Promise.all(
  Array.from({ length: Number(process.env.FILM_WORKERS ?? 1) }, async () => {
    for (let slug; (slug = queue.shift()); ) {
      try {
        await record(browser, slug);
      } catch (e) {
        failed.push(slug);
        console.error(`${slug}: ${e.message.split("\n").slice(0, 3).join(" ")}`);
      }
    }
  }),
);
await browser.close();
writeFileSync(LIST, `${JSON.stringify(Object.keys(FILMS).filter((k) => made[k]).map((k) => made[k]), null, 2)}\n`);
if (failed.length) process.exit(1);
