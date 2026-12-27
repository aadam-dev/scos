"use client";

import { useSearchParams } from "next/navigation";
import { useEffect } from "react";

/** A link from a notification names one record (?focus=id). Bring its row into view and warm it for a moment. */
export function FocusRow() {
  const id = useSearchParams().get("focus");
  useEffect(() => {
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return;
    const row = document.getElementById(`row-${id}`);
    if (!row) return;
    row.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    row.classList.add("live-flash");
    const timer = setTimeout(() => row.classList.remove("live-flash"), 2600);
    return () => clearTimeout(timer);
  }, [id]);
  return null;
}
