/** The site's own address, never the one a request claims to come from. */
export const siteUrl = (path = "") => `${(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "")}${path}`;
