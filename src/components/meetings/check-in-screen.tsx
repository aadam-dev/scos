"use client";

import { Maximize2, Printer } from "lucide-react";
import { useRef } from "react";
import { WButton } from "@/components/workspace/button";

/** One sheet, readable from the back of a room. Scanning it opens check-in; people still sign in as themselves. */
export function CheckInScreen({ title, place, code, until, qr, address }: { title: string; place: string | null; code: string | null; until: string | null; qr: { d: string; size: number }; address: string }) {
  const sheet = useRef<HTMLDivElement>(null);
  return (
    <>
      <div className="mt-4 flex flex-wrap gap-2 print:hidden">
        <WButton type="button" onClick={() => void sheet.current?.requestFullscreen?.()}>
          <Maximize2 className="size-4" aria-hidden /> Full screen
        </WButton>
        <WButton type="button" variant="secondary" onClick={() => window.print()}>
          <Printer className="size-4" aria-hidden /> Print
        </WButton>
      </div>
      <div ref={sheet} data-print className="check-in-sheet mt-4 grid place-items-center gap-8 overflow-auto rounded-panel p-6 text-center sm:p-12">
        <div className="grid gap-2">
          <p className="text-[clamp(1rem,2vw,1.5rem)] opacity-80">Check in to</p>
          <h2 className="text-[clamp(1.75rem,5vw,4rem)] leading-[1.05] font-medium tracking-[-0.025em] text-balance">{title}</h2>
          {place ? <p className="text-[clamp(1rem,2vw,1.5rem)] opacity-80">{place}</p> : null}
        </div>
        <svg viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="QR code that opens check-in" shapeRendering="crispEdges" className="w-[min(70vw,46vh,30rem)] rounded-[20px] bg-white">
          <path d={qr.d} fill="#0d1b3d" />
        </svg>
        <div className="grid gap-2">
          {code ? (
            <p className="grid">
              <span className="text-[clamp(0.875rem,1.5vw,1.25rem)] opacity-80">or type this code</span>
              <span className="num text-[clamp(2rem,6vw,4.5rem)] leading-tight font-medium tracking-[0.12em]">{code}</span>
            </p>
          ) : null}
          <p className="text-[clamp(0.875rem,1.5vw,1.25rem)] break-all opacity-80">
            {address}
            {until ? `, open until ${until}` : ""}
          </p>
        </div>
      </div>
    </>
  );
}
