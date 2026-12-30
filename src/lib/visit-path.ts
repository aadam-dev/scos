/** Long or number-heavy parts of an address are ids or keys, not page names. */
const ID = /^(?:[0-9a-f]{8}-[0-9a-f-]{27,}|[0-9a-f]{16,}|\d+|(?=.*\d)[\w-]{20,})$/i;
/** Whatever follows these is a secret link or somebody's certificate. */
const PRIVATE = ["judge", "sign", "verify"];

/** The page name to count: no keys, codes or record ids. */
export function visitPath(path: string) {
  const parts = path.split("/").filter(Boolean);
  if (PRIVATE.includes(parts[0]!)) return `/${parts[0]}`;
  return `/${parts.map((p) => (ID.test(p) ? ":id" : p)).join("/")}`;
}
