/**
 * Demo persona sign-in, modelled on Mirepa.
 *
 * Allowed only when ENABLE_PERSONA_SIGNIN=1 and SCOS_LIVE_DATA is not 1.
 * After the pitch, set SCOS_LIVE_DATA=1 (or remove the enable flag) and these
 * buttons disappear. Real Google sign-in is unchanged.
 */

export const DEMO_EMAIL_DOMAIN = "@demo.scos.app";

export type DemoPersonaKey = "member" | "chair" | "treasurer" | "officer";

export type DemoPersona = {
  key: DemoPersonaKey;
  name: string;
  email: string;
  role: "member" | "chair" | "secretary";
  position: "none" | "treasurer";
  platformRole: "member" | "officer";
  title: string;
  sees: string;
  href: string;
};

export const DEMO_PERSONAS: DemoPersona[] = [
  {
    key: "member",
    name: "Amina Mensah",
    email: `amina.mensah${DEMO_EMAIL_DOMAIN}`,
    role: "member",
    position: "none",
    platformRole: "member",
    title: "Member · Accra SC",
    sees: "Dashboard, logbook, events, academy",
    href: "/dashboard",
  },
  {
    key: "chair",
    name: "Kwame Boateng",
    email: `kwame.boateng${DEMO_EMAIL_DOMAIN}`,
    role: "chair",
    position: "none",
    platformRole: "member",
    title: "Chair · Accra SC",
    sees: "Meetings, roster, events, handover",
    href: "/admin",
  },
  {
    key: "treasurer",
    name: "Fatima Diallo",
    email: `fatima.diallo${DEMO_EMAIL_DOMAIN}`,
    role: "member",
    position: "treasurer",
    platformRole: "member",
    title: "Treasurer · Accra SC",
    sees: "Campaign ledger for this committee",
    href: "/finance",
  },
  {
    key: "officer",
    name: "Youssef Hamdan",
    email: `youssef.hamdan${DEMO_EMAIL_DOMAIN}`,
    role: "member",
    position: "none",
    platformRole: "officer",
    title: "IOU SC Officer",
    sees: "Every committee, Awareness Month, the map",
    href: "/officer",
  },
];

export function personaSignInEnabled() {
  return process.env.SCOS_LIVE_DATA !== "1" && process.env.ENABLE_PERSONA_SIGNIN === "1";
}

export function isDemoPersonaEmail(email?: string | null) {
  return (email ?? "").toLowerCase().endsWith(DEMO_EMAIL_DOMAIN);
}

export function personaByKey(key: string) {
  return DEMO_PERSONAS.find((p) => p.key === key) ?? null;
}
