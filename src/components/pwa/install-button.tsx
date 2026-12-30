"use client";

import { Download } from "lucide-react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { install, useDevice } from "./device";

/** Installs SCOS in one press where the browser allows it; everywhere else it opens the steps for this device. Gone once installed. */
export function InstallButton({ className, label = "Install SCOS" }: { className?: string; label?: string }) {
  const router = useRouter();
  const { ready, installed } = useDevice();
  if (ready && installed) return null;
  return (
    <button type="button" data-visit="scos.install" onClick={async () => { if (!(await install())) router.push("/install"); }} className={cn("press inline-flex items-center gap-2", className)}>
      <Download className="size-4" aria-hidden /> {label}
    </button>
  );
}
