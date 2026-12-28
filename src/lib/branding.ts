/**
 * IOU has not agreed to its name and logo being used as SCOS's own, so SCOS shows its own mark.
 * Once IOU agrees in writing, set NEXT_PUBLIC_IOU_BRANDING=on and redeploy. Nothing else changes.
 */
export const iouBranding = process.env.NEXT_PUBLIC_IOU_BRANDING === "on";
export const BUILDER_URL = "https://aadambuilds.dev";
