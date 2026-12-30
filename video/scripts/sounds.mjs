// The video's sounds, made here from plain waves, so there is no licence to worry about.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/sounds");
mkdirSync(OUT, { recursive: true });
const RATE = 44100;
function wav(name, seconds, f) {
  const n = Math.round(RATE * seconds);
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, f(i / RATE, i))) * 32000), 44 + i * 2);
  writeFileSync(path.join(OUT, `${name}.wav`), b);
}
// The same noise every time, so the file never changes by itself.
let seed = 7;
const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1; };
const sine = (f, t) => Math.sin(2 * Math.PI * f * t);
wav("click", 0.09, (t) => (sine(1900, t) * Math.exp(-t * 130) + sine(820, t) * Math.exp(-t * 70)) * 0.45);
wav("pop", 0.16, (t) => sine(420 + 240 * Math.exp(-t * 40), t) * Math.exp(-t * 34) * Math.min(1, t * 400) * 0.45);
let low = 0;
wav("page", 0.5, (t) => { const k = 0.02 + 0.11 * Math.sin(Math.PI * Math.min(1, t / 0.5)); low += k * (noise() - low); return low * Math.sin(Math.PI * Math.min(1, t / 0.5)) ** 2 * 1.5; });
wav("arrive", 1.8, (t) => [[523.25, 0], [659.25, 0.09], [783.99, 0.18]].reduce((a, [f, d]) => (t < d ? a : a + sine(f, t - d) * Math.exp(-(t - d) * 3.2) * Math.min(1, (t - d) * 90) * 0.2), 0));
console.log("4 sounds");
