"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="rounded-xl border border-transparent bg-neg-soft p-6">
      <h2 className="text-lg font-semibold text-ink">Something went wrong</h2>
      <p className="mt-1 text-sm text-neg">What you saved is safe. Try again, and tell your chair if it keeps happening.</p>
      <Button className="mt-4" onClick={() => reset()}>
        Try again
      </Button>
    </div>
  );
}
