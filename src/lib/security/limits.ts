/** How often one address may ask for the things that are costly to make or worth guessing at. */
const LIMITS: { name: string; path: RegExp; hits: number }[] = [
  // PDFs and spreadsheets. Generous, because a whole committee may share one connection.
  { name: "export", path: /^\/api\/(exports|reports|awareness|history)(\/|$)/, hits: 120 },
  // Codes and private links. Long random keys already make guessing hopeless; this stops the trying.
  { name: "verify", path: /^\/verify\/./, hits: 60 },
  { name: "judge", path: /^\/(judge|api\/judge)\/./, hits: 600 },
  { name: "calendar", path: /^\/api\/calendar\/./, hits: 120 },
];
export const LIMIT_WINDOW_SECONDS = 600;

export function limitFor(pathname: string) {
  return LIMITS.find((l) => l.path.test(pathname)) ?? null;
}
