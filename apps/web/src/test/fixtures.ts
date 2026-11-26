import type { Me } from "@nido/contracts";

export const NICO = "00000000-0000-7000-8000-000000000001";
export const CAMILA = "00000000-0000-7000-8000-000000000002";
export const HOME = "01937b2e-0000-7000-8000-0000000000a1";
export const PERSONAL = "01937b2e-0000-7000-8000-0000000000a2";

export function meFixture(overrides: Partial<Me["user"]> = {}): Me {
  return {
    user: { id: NICO, displayName: "Nicolás", person: 1, locale: "es", theme: "system", ...overrides },
    workspaces: [
      {
        id: HOME,
        kind: "shared",
        members: [
          { userId: NICO, displayName: "Nicolás", person: 1 },
          { userId: CAMILA, displayName: "Camila", person: 2 },
        ],
      },
      { id: PERSONAL, kind: "personal", members: [{ userId: NICO, displayName: "Nicolás", person: 1 }] },
    ],
  };
}
