import { useEffect, useRef } from "react";

/** The browser asks before a refresh or a closed tab throws away what was typed. Set it to false once it is saved. */
export function useUnsaved() {
  const unsaved = useRef(false);
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => {
      if (unsaved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, []);
  return unsaved;
}
