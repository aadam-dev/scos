// Writes docs/manual/roles.md and docs/share/scos-role-sheets.pdf from src/content/duties.ts,
// so the handouts always say what the app says. Run after changing a duty:
//   npm run docs:roles
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { JOBS, WHENS } from "../src/content/duties.ts";

const root = new URL("../", import.meta.url);
const byWhen = (job) => WHENS.map((w) => [w, job.duties.filter((d) => d.when === w)]).filter(([, list]) => list.length);
const page = (d) => (d.href ? `\`${d.href.split("?")[0]}\`` : "");

const md = `# Who does what

Every role on SCOS and everything it is responsible for. People see their own list in SCOS under **Academy → Your role**, in their orientation, and again whenever their role changes.

**This page is made from the app** (\`src/content/duties.ts\`). Change it there, then run \`npm run docs:roles\`.

"Reminds you" means SCOS puts it on Home or sends a reminder. The rest depend on the person.

${JOBS.map(
  (j) => `## ${j.title}

${j.purpose}

| When | What | How | Page | Reminds you |
|---|---|---|---|---|
${byWhen(j).flatMap(([w, list]) => list.map((d) => `| ${w} | ${d.title} | ${d.text} | ${page(d)} | ${d.prompted ? "Yes" : ""} |`)).join("\n")}

${j.limits.map((l) => `- ${l}`).join("\n")}
`,
).join("\n")}
## People without an account

- **Outside supervisor.** Signs one student's form from a private link in an email. It works once, for 30 days.
- **Judge.** Scores Awareness Month reports from a private link an SC Officer sends. The link must not be forwarded.
`;
mkdirSync(new URL("docs/manual/", root), { recursive: true });
mkdirSync(new URL("docs/share/", root), { recursive: true });
writeFileSync(new URL("docs/manual/roles.md", root), md);

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const font = (w) => `data:font/woff;base64,${readFileSync(new URL(`src/lib/pdf/fonts/inter-latin-${w}-normal.woff`, root)).toString("base64")}`;
const html = `<!doctype html><html lang="en"><title>SCOS: who does what</title><style>
@font-face{font-family:I;font-weight:400;src:url(${font(400)})}@font-face{font-family:I;font-weight:600;src:url(${font(600)})}
@page{size:A4;margin:0}*{box-sizing:border-box;margin:0}body{font:400 10.5pt/1.42 I;color:#1a2233}
section{width:210mm;height:297mm;padding:15mm 17mm 13mm;break-after:page;display:flex;flex-direction:column;overflow:hidden}section:last-child{break-after:auto}
.k{color:#123b86;font-weight:600;font-size:9.5pt}h1{font-weight:600;font-size:25pt;letter-spacing:-.02em;line-height:1.1;margin:1.5mm 0 2mm}.p{font-size:11.5pt;color:#46506a;max-width:150mm}
.g{display:grid;grid-template-columns:31mm 1fr;gap:0 5mm;border-top:.3mm solid #dbe0ea;padding:2.6mm 0}.first{margin-top:6mm}h2{font-weight:600;font-size:9.5pt;color:#123b86}
li{list-style:none;margin-bottom:1.7mm}li:last-child{margin:0}b{font-weight:600}li span{display:block;color:#46506a;font-size:9.5pt}
.n{margin-top:auto;border-radius:3mm;background:#eef3fc;padding:3.5mm 5mm;font-size:9.5pt}.n li{margin-bottom:.8mm}footer{margin-top:4mm;font-size:8.5pt;color:#5c6680}
</style>${JOBS.map(
  (j) => `<section><p class="k">SCOS, for IOU Student Committees</p><h1>${esc(j.title)}</h1><p class="p">${esc(j.purpose)}</p>
${byWhen(j).map(([w, list], i) => `<div class="g${i ? "" : " first"}"><h2>${w}</h2><ul>${list.map((d) => `<li><b>${esc(d.title)}</b><span>${esc(d.text)}</span></li>`).join("")}</ul></div>`).join("")}
<ul class="n">${j.limits.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
<footer>${j.key === "member" || j.key === "officer" ? "" : "You are also a member, so the Member page is yours too. "}See your own list in SCOS: Academy, then Your role. scos.aadambuilds.dev</footer></section>`,
).join("")}</html>`;
const browser = await chromium.launch();
const tab = await browser.newPage();
await tab.setContent(html);
await tab.evaluate(() => document.fonts.ready);
const tooLong = await tab.evaluate(() => [...document.querySelectorAll("section")].filter((s) => s.scrollHeight > s.clientHeight + 1).map((s) => s.querySelector("h1").textContent));
await tab.pdf({ path: new URL("docs/share/scos-role-sheets.pdf", root).pathname, format: "A4", printBackground: true });
await browser.close();
if (tooLong.length) {
  console.error(`These sheets don't fit on one page: ${tooLong.join(", ")}`);
  process.exit(1);
}
console.log(`Wrote ${JOBS.length} roles to docs/manual/roles.md and docs/share/scos-role-sheets.pdf`);
