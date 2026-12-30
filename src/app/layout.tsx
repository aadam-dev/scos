import type { Metadata } from "next";
import { Archivo, Inter, JetBrains_Mono, Source_Serif_4 } from "next/font/google";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CountVisit } from "@/components/layout/count-visit";
import { RegisterServiceWorker } from "@/components/pwa/register-sw";
import { getHtmlDir, getRequestLocale } from "@/lib/i18n/locale";
import { siteUrl } from "@/lib/site-url";
import "./globals.css";

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  display: "swap",
});

// Workspace register (Mirepa D52): Inter, with its own tabular figures.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

// Public brand register display face
const sourceSerif = Source_Serif_4({
  variable: "--font-source-serif",
  subsets: ["latin"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: "SCOS - Student Committee Operating System",
  description:
    "Meetings, activity logs, planning boards, world map, and Awareness Month for IOU Student Committees.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "SCOS", statusBarStyle: "default" },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [locale, dir] = await Promise.all([getRequestLocale(), getHtmlDir()]);

  return (
    <html
      lang={locale}
      dir={dir}
      suppressHydrationWarning
      className={`${archivo.variable} ${inter.variable} ${sourceSerif.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">
        <TooltipProvider>{children}</TooltipProvider>
        <RegisterServiceWorker />
        <CountVisit />
      </body>
    </html>
  );
}
