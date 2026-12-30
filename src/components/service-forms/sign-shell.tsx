/** The page around a form somebody signs without an account. */
export function SignShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="workspace-canvas min-h-dvh bg-bg text-ink">
      <header className="mx-auto flex max-w-3xl items-baseline gap-2 px-4 py-4 text-sm sm:px-6"><span className="font-semibold tracking-[-0.01em]">SCOS</span><span className="text-ink-3">for IOU Student Committees</span></header>
      <main className="mx-auto max-w-3xl px-4 pb-20 sm:px-6">{children}</main>
    </div>
  );
}
