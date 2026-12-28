import { createHash, randomBytes } from "node:crypto";

/** 256 random bits. Whoever holds it can score as that judge, so only its hash is stored. */
export const newLinkKey = () => randomBytes(32).toString("base64url");
export const isLinkKey = (key: string) => /^[A-Za-z0-9_-]{43}$/.test(key);
export const hashLink = (key: string) => createHash("sha256").update(key).digest("hex");
