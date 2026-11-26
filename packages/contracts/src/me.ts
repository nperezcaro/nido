import { z } from "zod";
import { Id, WorkspaceKind } from "./workspaces.ts";

/** Each member's fixed colour (design system `person-1` lake blue, `person-2` marigold). */
export const PersonColor = z.union([z.literal(1), z.literal(2)]);

export const Member = z.object({
  userId: z.uuid(),
  displayName: z.string(),
  person: PersonColor,
});

export const MeWorkspace = z.object({
  id: Id.or(z.uuid()),
  kind: WorkspaceKind,
  members: z.array(Member),
});

/** GET /api/me: who is signed in and the workspaces they belong to (401 when signed out). */
export const Me = z.object({
  user: z.object({
    id: z.uuid(),
    displayName: z.string(),
    person: PersonColor,
    locale: z.enum(["es", "en"]),
    theme: z.enum(["system", "light", "dark"]),
  }),
  workspaces: z.array(MeWorkspace),
});
export type Me = z.infer<typeof Me>;
export type MeWorkspace = z.infer<typeof MeWorkspace>;
