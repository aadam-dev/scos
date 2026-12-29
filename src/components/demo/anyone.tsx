"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { StatusChip } from "@/components/ui/status-chip";
import { WButton } from "@/components/workspace/button";
import type { MapPoint } from "@/components/map/points-map";
import { WorldMapFallback } from "@/components/map/world-map-fallback";
import { DEMO_CODE } from "./codes";
import { exercise, Spot } from "./engine";
import { DemoText, Facts, Sheet, Suggest } from "./parts";

const bare = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "");

const check = exercise<{ code: string; codeDone: boolean; result: "real" | "unknown" | null; tried: boolean }>({
  screen: "Check a certificate",
  initial: () => ({ code: "", codeDone: false, result: null, tried: false }),
  steps: [
    { key: "code", say: `Type the code from the certificate, ${DEMO_CODE}, or tap it.`, done: (s) => s.codeDone || s.tried, auto: (s) => ({ ...s, code: DEMO_CODE, codeDone: true }) },
    { key: "check", say: "Check it.", done: (s) => s.tried, auto: (s) => ({ ...s, result: "real", tried: true }) },
    { key: "wrong", say: "Now see what happens with a made-up code.", done: (s) => s.tried && s.result === "unknown", auto: (s) => ({ ...s, code: "ABCD-1234-EFGH", result: "unknown" }) },
  ],
  Screen: ({ s, set }) => {
    const look = () => set(bare(s.code) === bare(DEMO_CODE) ? { result: "real", tried: true } : { result: "unknown" });
    return (
      <Sheet>
        <Spot name="code">
          <Field id="demo-cert" label="Certificate code">
            <DemoText id="demo-cert" className="h-12 font-mono tracking-wide uppercase" value={s.code} maxLength={14} placeholder="ABCD-1234-EFGH" onChange={(code) => set({ code, codeDone: bare(code) === bare(DEMO_CODE), result: null })} onDone={() => undefined} />
            <Suggest label="The code on the certificate" items={[DEMO_CODE]} onPick={(code) => set({ code, codeDone: true, result: null })} />
          </Field>
        </Spot>
        <Spot name="check" className="w-fit"><WButton type="button" size="lg" disabled={bare(s.code).length !== 12} onClick={look}>Check</WButton></Spot>
        {s.result === "real" ? (
          <div className="step-in grid gap-3 border-t border-line pt-4">
            <StatusChip label="Real, and still stands" tone="brass" className="w-fit" />
            <Facts items={[["Name", "Amina Mensah"], ["Committee", "Accra Student Committee"], ["Hours", "14, reviewed by IOU"], ["Semester", "Spring"]]} />
          </div>
        ) : null}
        {s.result === "unknown" ? <Alert variant="warning">There is no certificate with that code. Check it against the paper copy.</Alert> : null}
        {s.tried && s.result !== "unknown" ? (
          <Spot name="wrong" className="w-fit"><WButton type="button" variant="secondary" onClick={() => set({ code: "ABCD-1234-EFGH", codeDone: false, result: "unknown" })}>Try ABCD-1234-EFGH</WButton></Spot>
        ) : null}
      </Sheet>
    );
  },
});

const PointsMap = dynamic(() => import("@/components/map/points-map").then((m) => m.PointsMap), {
  ssr: false,
  loading: () => <div className="skeleton size-full" role="status" aria-label="Loading the map" />,
});

const PLACES: (MapPoint & { city: string; country: string })[] = [
  { id: "ramallah", city: "Ramallah", country: "Palestine", lat: 31.9038, lon: 35.2034 },
  { id: "accra", city: "Accra", country: "Ghana", lat: 5.6037, lon: -0.187 },
  { id: "istanbul", city: "Istanbul", country: "Türkiye", lat: 41.0082, lon: 28.9784 },
  { id: "dakar", city: "Dakar", country: "Senegal", lat: 14.7167, lon: -17.4677 },
  { id: "nairobi", city: "Nairobi", country: "Kenya", lat: -1.2864, lon: 36.8172 },
  { id: "jakarta", city: "Jakarta", country: "Indonesia", lat: -6.2088, lon: 106.8456 },
].map((p) => ({ ...p, color: p.id === "ramallah" ? "var(--brass)" : "var(--brand)", label: `${p.city}, ${p.country}` }));

function DemoMap({ onOpen }: { onOpen: (id: string) => void }) {
  const [flat, setFlat] = useState(false);
  const label = "Map of made-up committees, with Palestine labelled";
  return (
    <div className="relative h-[320px] overflow-hidden rounded-card sm:h-[380px]">
      {flat ? (
        <WorldMapFallback points={PLACES} onOpen={onOpen} label={label} />
      ) : (
        <PointsMap points={PLACES} onOpen={onOpen} onFail={() => setFlat(true)} label={label} className="size-full" card={(ids) => <span className="text-sm">{ids.map((id) => PLACES.find((p) => p.id === id)?.label).join(", ")}</span>} />
      )}
    </div>
  );
}

const find = exercise<{ open: string | null; palestine: boolean; page: boolean }>({
  screen: "Student Committees on the map",
  initial: () => ({ open: null, palestine: false, page: false }),
  steps: [
    { key: "map", say: "Find Palestine. Tap its gold pin, or choose Ramallah from the list.", done: (s) => s.palestine, auto: (s) => ({ ...s, open: "ramallah", palestine: true }) },
    { key: "page", say: "Open the committee's page.", done: (s) => s.page, auto: (s) => ({ ...s, page: true }) },
  ],
  Screen: ({ s, set }) => {
    const pick = (id: string) => set({ open: id, palestine: s.palestine || id === "ramallah" });
    const place = PLACES.find((p) => p.id === s.open);
    return (
      <Sheet>
        <Spot name="map" className="grid gap-3">
          <DemoMap onOpen={pick} />
          <div role="group" aria-label="Committees" className="flex flex-wrap gap-1.5">
            {PLACES.map((p) => (
              <WButton key={p.id} type="button" size="sm" variant={s.open === p.id ? "primary" : "secondary"} aria-pressed={s.open === p.id} onClick={() => pick(p.id)}>{p.city}</WButton>
            ))}
          </div>
        </Spot>
        {place ? (
          <div className="grid gap-3 border-t border-line pt-4">
            <p className="font-medium text-ink">{place.city} Student Committee <span className="font-normal text-ink-3">· {place.country}</span></p>
            {s.page ? (
              <div className="step-in"><Facts items={[["Next event", "Open evening, Saturday 5:00 pm"], ["Members", "Shown as a number only"], ["Join", "Send a request to the chair"]]} /></div>
            ) : (
              <Spot name="page" className="w-fit"><WButton type="button" size="lg" variant="secondary" onClick={() => set({ page: true })}>Open its page</WButton></Spot>
            )}
          </div>
        ) : null}
      </Sheet>
    );
  },
});

export const EXERCISES = { "check-a-certificate": check, "find-a-committee": find };
