import { describe, expect, it } from "vitest";
import { isDemoPersonaEmail, personaByKey, personaSignInEnabled } from "./demo-personas";

describe("demo persona gate", () => {
  it("stays off unless explicitly enabled", () => {
    const prev = process.env.ENABLE_PERSONA_SIGNIN;
    const live = process.env.SCOS_LIVE_DATA;
    delete process.env.ENABLE_PERSONA_SIGNIN;
    delete process.env.SCOS_LIVE_DATA;
    expect(personaSignInEnabled()).toBe(false);
    process.env.ENABLE_PERSONA_SIGNIN = "1";
    expect(personaSignInEnabled()).toBe(true);
    process.env.SCOS_LIVE_DATA = "1";
    expect(personaSignInEnabled()).toBe(false);
    process.env.ENABLE_PERSONA_SIGNIN = prev;
    process.env.SCOS_LIVE_DATA = live;
  });

  it("only recognises the demo domain", () => {
    expect(isDemoPersonaEmail("amina.mensah@demo.scos.app")).toBe(true);
    expect(isDemoPersonaEmail("amina@gmail.com")).toBe(false);
  });

  it("rejects unknown persona keys", () => {
    expect(personaByKey("officer")?.name).toBe("Sister Noor");
    expect(personaByKey("officer")?.platformRole).toBe("officer");
    expect(personaByKey("root")).toBeNull();
  });
});
