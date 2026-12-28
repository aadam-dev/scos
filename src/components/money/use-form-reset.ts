import { useEffect, useRef, type RefObject } from "react";

/** Runs `clear` when the form around `inside` is cleared after a save. ActionForm stops that after a refused save, so nothing typed is lost. */
export function useFormReset(inside: RefObject<HTMLElement | null>, clear: () => void) {
  const latest = useRef(clear);
  useEffect(() => {
    latest.current = clear;
  });
  useEffect(() => {
    const form = inside.current?.closest("form");
    // Look once ActionForm has had its turn to stop it.
    const onReset = (e: Event) => setTimeout(() => !e.defaultPrevented && latest.current());
    form?.addEventListener("reset", onReset);
    return () => form?.removeEventListener("reset", onReset);
  }, [inside]);
}
