/**
 * Pages say what just happened from `?message=`. On pages anyone can open, only
 * sentences SCOS itself writes are shown: otherwise a link could put a stranger's
 * words ("Your account is locked, call this number") on the real sign-in page.
 */
const KNOWN = {
  login: [
    "Could not start Google sign-in.",
    "Enter a valid email and password.",
    "Could not sign in. Check your credentials.",
    "Too many tries. Wait a few minutes, then try again.",
    "Demo sign-in is off. Use your committee Google account.",
    "That demo role is not available.",
    "Demo sign-in did not complete. Try again.",
    "Could not complete sign-in.",
    "Sign-in was cancelled or refused. Try again.",
    "Profile not ready. Try signing in again.",
    "Profile not ready.",
  ],
} as const;

export function knownMessage(page: keyof typeof KNOWN, text: string | string[] | undefined): string | undefined {
  return typeof text === "string" && (KNOWN[page] as readonly string[]).includes(text) ? text : undefined;
}
