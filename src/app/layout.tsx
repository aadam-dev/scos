import type { Metadata } from "next";
import { Archivo, JetBrains_Mono, Source_Sans_3, Source_Serif_4 } from "next/font/google";
import { TooltipProvider } from "@/components/ui/tooltip";
import { RegisterServiceWorker } from "@/components/pwa/register-sw";
import { getHtmlDir, getRequestLocale } from "@/lib/i18n/locale";
import "./globals.css";

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  display: "swap",
});

// Workspace register
const sourceSans = Source_Sans_3({
  variable: "--font-source-sans",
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
  title: "SCOS - Student Committee Operating System",
  description:
    "Meetings, activity logs, planning boards, world map, and Awareness Month for IOU Student Committees.",
  manifest: "/manifest.webmanifest",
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
      className={`${archivo.variable} ${sourceSans.variable} ${sourceSerif.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">
        <TooltipProvider>{children}</TooltipProvider>
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
