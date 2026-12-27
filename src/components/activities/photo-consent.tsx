"use client";

import { useState } from "react";

/** Asked with every photo: is anyone recognisable, and did they agree? The database refuses a photo of people without it. */
export function PhotoConsent() {
  const [shows, setShows] = useState(false);
  return (
    <fieldset className="grid gap-2.5 rounded-[14px] bg-surface-2 p-3.5 text-sm">
      <legend className="sr-only">People in the photo</legend>
      <label className="flex cursor-pointer items-start gap-2.5">
        <input type="checkbox" name="showsPeople" checked={shows} onChange={(e) => setShows(e.target.checked)} className="mt-0.5 size-4 accent-[var(--brand)]" />
        You can recognise people in this photo
      </label>
      {shows ? (
        <label className="step-in flex cursor-pointer items-start gap-2.5">
          <input type="checkbox" name="consent" required className="mt-0.5 size-4 accent-[var(--brand)]" />
          They agreed to it being used as evidence
        </label>
      ) : null}
    </fieldset>
  );
}
