"use client";

import { useSearchParams } from "next/navigation";

export function PracticeNotice() {
  const message = useSearchParams().get("message");
  if (!message) return null;
  return (
    <p role="alert" className="text-xs text-white">
      {message}
    </p>
  );
}
