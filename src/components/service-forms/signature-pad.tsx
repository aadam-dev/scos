"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { WButton } from "@/components/workspace/button";
import { cn } from "@/lib/utils";

const W = 900;
const H = 300;
const INK = "#10254a";
const WAYS = [["draw", "Draw"], ["type", "Type"], ["photo", "Photo"]] as const;
type Way = (typeof WAYS)[number][0];

/** Sign by finger, mouse, keyboard or a photo of a signature on paper. It leaves as one small PNG. */
export function SignaturePad({ name = "signature", onReady }: { name?: string; onReady?: (ready: boolean) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [way, setWay] = useState<Way>("draw");
  const [value, setValue] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const typed = useId();
  const ctx = () => canvas.current!.getContext("2d")!;
  const keep = (png: string) => {
    setValue(png);
    onReady?.(Boolean(png));
  };
  const clear = () => {
    ctx().clearRect(0, 0, W, H);
    setProblem(null);
    keep("");
  };
  const save = () => keep(canvas.current!.toDataURL("image/png"));
  const at = (e: React.PointerEvent) => {
    const box = canvas.current!.getBoundingClientRect();
    return { x: ((e.clientX - box.left) / box.width) * W, y: ((e.clientY - box.top) / box.height) * H };
  };
  const line = (e: React.PointerEvent) => {
    if (!last.current) return;
    const to = at(e);
    const c = ctx();
    c.strokeStyle = INK;
    c.lineWidth = 6;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(last.current.x, last.current.y);
    c.lineTo(to.x, to.y);
    c.stroke();
    last.current = to;
  };
  const type = (text: string) => {
    ctx().clearRect(0, 0, W, H);
    if (!text.trim()) return keep("");
    const c = ctx();
    let size = 130;
    const font = () => `italic ${size}px "Snell Roundhand", "Segoe Script", "Brush Script MT", cursive`;
    c.font = font();
    while (c.measureText(text).width > W - 80 && size > 30) {
      size -= 6;
      c.font = font();
    }
    c.fillStyle = INK;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(text, W / 2, H / 2);
    save();
  };
  const photo = async (file?: File) => {
    clear();
    if (!file) return;
    try {
      const image = await createImageBitmap(file);
      const scale = Math.min(W / image.width, H / image.height);
      const c = ctx();
      c.drawImage(image, (W - image.width * scale) / 2, (H - image.height * scale) / 2, image.width * scale, image.height * scale);
      // Keep the pen, drop the paper: a pixel is ink if it is clearly darker than the page around it.
      const px = c.getImageData(0, 0, W, H);
      let sum = 0;
      let n = 0;
      for (let i = 0; i < px.data.length; i += 4) {
        if (!px.data[i + 3]) continue;
        sum += px.data[i]! + px.data[i + 1]! + px.data[i + 2]!;
        n += 1;
      }
      const paper = sum / Math.max(1, n) / 3;
      let ink = 0;
      for (let i = 0; i < px.data.length; i += 4) {
        const dark = px.data[i + 3]! > 0 && (px.data[i]! + px.data[i + 1]! + px.data[i + 2]!) / 3 < paper * 0.68;
        px.data.set(dark ? [16, 37, 74, 255] : [0, 0, 0, 0], i);
        ink += Number(dark);
      }
      c.putImageData(px, 0, 0);
      if (ink < 200) {
        clear();
        setProblem("No signature could be seen. Use dark ink on plain white paper, close up.");
      } else save();
    } catch {
      setProblem("That photo couldn't be opened. Try a JPG or PNG.");
    }
  };
  useEffect(() => () => onReady?.(false), [onReady]);

  return (
    <div className="grid gap-3">
      <input type="hidden" name={name} value={value} />
      <div className="flex w-fit gap-1 rounded-full bg-surface-2 p-1" role="group" aria-label="How to sign">
        {WAYS.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={way === key} onClick={() => { clear(); setWay(key); }} className={cn("min-h-9 rounded-full px-4 text-[0.8125rem] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--focus)]", way === key ? "bg-surface font-medium text-ink shadow-card" : "text-ink-2")}>{label}</button>
        ))}
      </div>
      {way === "type" ? (
        <label htmlFor={typed} className="grid gap-1.5 text-[0.8125rem] text-ink-2">Your full name<Input id={typed} maxLength={60} autoComplete="name" onChange={(e) => type(e.target.value)} /></label>
      ) : way === "photo" ? (
        <label htmlFor={typed} className="grid gap-1.5 text-[0.8125rem] text-ink-2">A photo of your signature on white paper<Input id={typed} type="file" accept="image/*" onChange={(e) => void photo(e.currentTarget.files?.[0])} /></label>
      ) : null}
      <div className="relative overflow-hidden rounded-[14px] border border-line-strong bg-white">
        <canvas
          ref={canvas}
          width={W}
          height={H}
          role="img"
          aria-label={value ? "Your signature" : "Signature box, empty"}
          className={cn("block aspect-[3/1] w-full", way === "draw" && "cursor-crosshair touch-none")}
          onPointerDown={(e) => {
            if (way !== "draw" || !e.isPrimary) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            last.current = at(e);
            line(e);
          }}
          onPointerMove={(e) => way === "draw" && line(e)}
          onPointerUp={() => {
            if (last.current) save();
            last.current = null;
          }}
          onPointerCancel={() => {
            last.current = null;
          }}
        />
        <span className="pointer-events-none absolute inset-x-6 bottom-[22%] border-b border-dashed border-[#c5ccd8]" aria-hidden />
        {!value && way === "draw" ? <span className="pointer-events-none absolute inset-x-0 bottom-2 text-center text-xs text-[#5b6475]">Sign here with your finger or mouse</span> : null}
      </div>
      {problem ? <p role="alert" className="text-[0.8125rem] text-neg">{problem}</p> : null}
      {value ? <WButton type="button" variant="quiet" size="sm" className="justify-self-start" onClick={clear}>Clear</WButton> : null}
    </div>
  );
}
