"use client";

import { Share2 } from "lucide-react";
import { WButton } from "@/components/workspace/button";

/** On a phone this opens the phone's own share sheet; elsewhere it opens WhatsApp with the message ready. Nothing is sent until the person sends it. */
export function ShareButton({ text, label }: { text: string; label: string }) {
  async function share() {
    if (typeof navigator.share === "function" && matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ text });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  }
  return (
    <WButton type="button" variant="secondary" size="sm" onClick={() => void share()} aria-label={`Share ${label} on WhatsApp`}>
      <Share2 className="size-3.5" aria-hidden /> Share
    </WButton>
  );
}
