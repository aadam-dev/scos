"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ignoreSwitch, startVisit, viewPage } from "@/lib/visit";
import { visitPath } from "@/lib/visit-path";

/** Counts visits for the owner's back office. Addresses go through visitPath, so no key or record id leaves. */
export function CountVisit() {
  const page = visitPath(usePathname());
  const [say, setSay] = useState<string | null>(null);
  useEffect(() => {
    const said = ignoreSwitch();
    const stop = startVisit();
    const show = said ? setTimeout(() => setSay(said), 0) : undefined;
    const hide = said ? setTimeout(() => setSay(null), 4000) : undefined;
    return () => {
      stop();
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, []);
  useEffect(() => viewPage(page), [page]);
  return say ? (
    <p role="status" className="fixed bottom-6 left-1/2 z-[100] -translate-x-1/2 rounded-full bg-[#0d1b3d] px-4 py-2.5 text-[13px] text-white">
      {say}
    </p>
  ) : null;
}
