"use client";

import { useEffect } from "react";
import { openAnnouncement } from "@/actions/announcements";

/** Counts as seen once it is on the person's screen. Done here, not while the page is built, so a page fetched ahead of a click never counts. */
export function MarkOpened({ id }: { id: string }) {
  useEffect(() => {
    void openAnnouncement(id);
  }, [id]);
  return null;
}
