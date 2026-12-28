import { PlatformDisclaimer } from "@/components/layout/platform-disclaimer";

/** Sits on the canvas under the window: present on every page, never competing with it. */
export function WorkspaceFooter() {
  return (
    <footer className="mx-auto w-full max-w-4xl px-4 pt-5 pb-28 text-center md:pb-3 print:hidden">
      <PlatformDisclaimer className="text-ink-3" />
    </footer>
  );
}
