import type { Metadata } from "next";
import { resolveJudge } from "@/lib/awareness/judge-access";

// A private link: never in a search engine.
export const metadata: Metadata = { title: "Judge the Awareness reports - SCOS", robots: { index: false, follow: false } };

export default async function JudgeLayout({ params, children }: LayoutProps<"/judge/[key]">) {
  const session = await resolveJudge((await params).key);
  return (
    <div className="workspace-canvas min-h-dvh bg-bg text-ink">
      <header className="mx-auto flex max-w-[88rem] items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <p className="flex items-baseline gap-2 text-sm">
          <span className="font-semibold tracking-[-0.01em]">SCOS</span>
          <span className="text-ink-3">Awareness judging</span>
        </p>
        {session ? <p className="truncate text-[0.8125rem] text-ink-3">Judging as <span className="text-ink">{session.judge.name}</span></p> : null}
      </header>
      <main className="mx-auto max-w-[88rem] px-4 pb-32 sm:px-6 lg:pb-16">{children}</main>
    </div>
  );
}
