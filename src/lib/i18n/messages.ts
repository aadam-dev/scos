/**
 * Minimal i18n string bags for key navigation labels (en / fr / ar).
 *
 * Wiring status: the root layout already sets <html lang dir> from the locale
 * cookie (src/lib/i18n/locale.ts). Nav components do not read these strings
 * yet — next step is passing `t(locale, key)` into them.
 *
 * RTL NOTE (Arabic):
 *   - `dir="rtl"` on <html> flips document flow; do NOT hand-flip layouts.
 *   - Prefer Tailwind logical utilities (ms-*, me-*, ps-*, pe-*, start-*, end-*,
 *     text-start) over left/right variants in anything that ships in `ar`.
 *   - Mirror directional icons (arrows, chevrons) with `rtl:-scale-x-100`.
 *   - Keep hours, dates and IDs in `tabular-nums`; use Intl.NumberFormat with the
 *     locale so Arabic-Indic digits are a deliberate choice.
 *   - The map is geographic and must NOT be mirrored.
 *   - Arabic and French strings below are DRAFTS. Have a native speaker (for
 *     example the Palestine SC) review before shipping.
 */

export const LOCALES = ["en", "fr", "ar"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

export const RTL_LOCALES: readonly Locale[] = ["ar"];

export function dir(locale: Locale): "ltr" | "rtl" {
  return RTL_LOCALES.includes(locale) ? "rtl" : "ltr";
}

export function isLocale(value: string | null | undefined): value is Locale {
  return LOCALES.includes(value as Locale);
}

const en = {
  "nav.home": "Home",
  "nav.dashboard": "Dashboard",
  "nav.map": "Map",
  "nav.committees": "Committees",
  "nav.events": "Events",
  "nav.awareness": "Awareness Month",
  "nav.logbook": "Logbook",
  "nav.meetings": "Meetings",
  "nav.finance": "Finance",
  "nav.announcements": "Announcements",
  "nav.officer": "Officer console",
  "nav.impact": "Impact",
  "nav.demo": "Demo",
  "nav.signIn": "Sign in",
  "nav.contact": "Contact",
} as const;

export type MessageKey = keyof typeof en;
export type Messages = Record<MessageKey, string>;

const fr: Messages = {
  "nav.home": "Accueil",
  "nav.dashboard": "Tableau de bord",
  "nav.map": "Carte",
  "nav.committees": "Comités",
  "nav.events": "Événements",
  "nav.awareness": "Mois de sensibilisation",
  "nav.logbook": "Carnet d'heures",
  "nav.meetings": "Réunions",
  "nav.finance": "Finances",
  "nav.announcements": "Annonces",
  "nav.officer": "Console des responsables",
  "nav.impact": "Impact",
  "nav.demo": "Démo",
  "nav.signIn": "Se connecter",
  "nav.contact": "Contact",
};

const ar: Messages = {
  "nav.home": "الرئيسية",
  "nav.dashboard": "لوحة التحكم",
  "nav.map": "الخريطة",
  "nav.committees": "اللجان",
  "nav.events": "الفعاليات",
  "nav.awareness": "شهر التوعية",
  "nav.logbook": "سجل الساعات",
  "nav.meetings": "الاجتماعات",
  "nav.finance": "المالية",
  "nav.announcements": "الإعلانات",
  "nav.officer": "لوحة المسؤولين",
  "nav.impact": "الأثر",
  "nav.demo": "عرض توضيحي",
  "nav.signIn": "تسجيل الدخول",
  "nav.contact": "تواصل معنا",
};

export const MESSAGES: Record<Locale, Messages> = { en, fr, ar };

/** Looks up a string; falls back to English, then to the key itself. */
export function t(locale: Locale, key: MessageKey): string {
  return MESSAGES[locale]?.[key] ?? MESSAGES.en[key] ?? key;
}

/** Convenience alias used by locale helpers (src/lib/i18n/locale.ts). */
export function isRtl(locale: Locale): boolean {
  return RTL_LOCALES.includes(locale);
}

/** Lower-case alias of MESSAGES for existing imports. */
export const messages = MESSAGES;
