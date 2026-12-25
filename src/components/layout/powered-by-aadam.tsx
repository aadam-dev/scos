import { PlatformDisclaimer } from "@/components/layout/platform-disclaimer";

const AADAM_URL = "https://aadambuilds.dev";

/** Sits on the canvas under the window: present on every page, never competing with it. */
export function PoweredByAadam() {
  return (
    <footer className="mx-auto grid w-full max-w-4xl gap-1 px-4 pt-5 pb-28 text-center text-ink-3 md:pb-3 print:hidden">
      <PlatformDisclaimer className="text-ink-3" />
      <p className="text-xs">
        powered by{" "}
        <a href={AADAM_URL} target="_blank" rel="noopener noreferrer" className="font-medium text-ink-2 underline underline-offset-2 hover:text-ink" aria-label="Visit aadam builds">
          aadam
        </a>
      </p>
    </footer>
  );
}
