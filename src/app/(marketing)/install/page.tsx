import type { Metadata } from "next";
import { InstallSteps } from "@/components/pwa/install-steps";

export const metadata: Metadata = { title: "Install SCOS | SCOS", description: "Put SCOS on your phone or computer, with alerts and a count of what is waiting." };

export default function InstallPage() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:py-24">
      <h1 className="font-display text-[clamp(2.25rem,6vw,3.5rem)] leading-[1.05] text-balance text-ink">Install SCOS</h1>
      <p className="mt-5 max-w-[52ch] text-[1.0625rem] leading-relaxed text-ink-2">SCOS installs straight from your browser, with nothing to download from an app store. It opens like any other app, and its icon shows how many things are waiting for you.</p>
      <InstallSteps />
    </section>
  );
}
