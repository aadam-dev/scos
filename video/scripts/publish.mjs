// Renders the main video and puts it on the site: the video, its picture, its captions and its
// entry in films.json, all from src/script.json. `--words` writes only the words.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = path.resolve(HERE, "..");
const script = JSON.parse(readFileSync(path.join(HERE, "src/script.json"), "utf8"));
const films = path.join(ROOT, "src/content/films.json");
const round = (n) => Math.round(n * 10) / 10;
let at = 0;
const chapters = [];
const cues = [];
for (const part of script.parts) {
  chapters.push({ at: round(at), title: part.title });
  for (const l of part.lines) {
    cues.push({ at: round(at), until: at + l.s, text: l.t });
    at += l.s;
  }
}
const stamp = (t) => new Date(t * 1000).toISOString().slice(11, 23);
writeFileSync(path.join(ROOT, `public/films/${script.slug}.vtt`), `WEBVTT\n\n${cues.map((c) => `${stamp(c.at)} --> ${stamp(c.until)}\n${c.text}`).join("\n\n")}\n`);
const entry = { slug: script.slug, title: script.title, seconds: Math.round(at), cues: cues.map(({ at: a, text }) => ({ at: a, text })), chapters };
const list = JSON.parse(readFileSync(films, "utf8"));
const i = list.findIndex((f) => f.slug === script.slug);
if (i < 0) list.push(entry);
else list[i] = entry;
writeFileSync(films, `${JSON.stringify(list, null, 2)}\n`);
console.log(`${cues.length} lines, ${round(at)} s`);

if (!process.argv.includes("--words")) {
  const out = path.join(ROOT, `public/films/${script.slug}`);
  const master = path.join(HERE, "out/master.mp4");
  const browser = process.env.REMOTION_BROWSER ? [`--browser-executable=${process.env.REMOTION_BROWSER}`] : [];
  execFileSync("npx", ["remotion", "render", "src/index.ts", "Overview", master, "--crf=16", "--jpeg-quality=92", `--concurrency=${process.env.REMOTION_CONCURRENCY ?? 2}`, "--log=error", ...browser], { cwd: HERE, stdio: "inherit" });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", master, "-c:v", "libx264", "-preset", "slow", "-tune", "animation", "-crf", "30", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "64k", "-movflags", "+faststart", `${out}.mp4`]);
  // The picture shown before it plays: SCOS by name.
  const name = chapters.find((c) => c.title === "One place").at + 6.4;
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(name), "-i", `${out}.mp4`, "-frames:v", "1", "-q:v", "3", `${out}.jpg`]);
  console.log(`${(statSync(`${out}.mp4`).size / 1e6).toFixed(1)} MB`);
}
