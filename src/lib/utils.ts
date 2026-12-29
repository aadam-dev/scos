import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function minutesToHours(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}

/** A download header that keeps any alphabet, with a plain name beside it for old browsers. */
export function disposition(kind: "attachment" | "inline", name: string): string {
  const plain = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w .()-]+/g, "_");
  return `${kind}; filename="${/[a-z0-9]/i.test(plain.replace(/\.\w+$/, "")) ? plain : `file${plain.match(/\.\w+$/)?.[0] ?? ""}`}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
}

const JOINED = /^(abdul|abdur|abdus|abd|abu|umm|عبد|أبو|ابو|أم)$/i;

/** What to call someone. "Abdul Karim Mensah" is Abdul Karim and "عبد الرحمن" is whole: half of such a name is wrong. */
export function firstName(name: string | null | undefined): string {
  const [first = "", second, third] = (name ?? "").replace(/^(Sister|Brother|Demo) /, "").trim().split(/\s+/);
  if (!second || !JOINED.test(first)) return first;
  return third && /^(al|ar|as|ur|ul)$/i.test(second) ? `${first} ${second} ${third}` : `${first} ${second}`;
}

/** "scos-minutes" and "Eid planning!" make "scos-minutes-eid-planning": safe in any download header. */
export function fileSlug(prefix: string, name: string): string {
  const slug = name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return slug ? `${prefix}-${slug}` : prefix;
}
