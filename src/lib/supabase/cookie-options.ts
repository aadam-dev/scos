/** Sign-in cookies travel over HTTPS only on the real site. Local copies run on plain http. */
export const cookieOptions = { secure: (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").startsWith("https://") };
