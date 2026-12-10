// GET /api/me: the user and the workspaces they belong to, with members (contract `Me` in @nido/contracts).
import { Me } from "@nido/contracts";
import type { Database } from "../database.ts";

const person = (color: string): 1 | 2 => (color === "person-2" ? 2 : 1);

export async function getMe(db: Database, userId: string): Promise<Me> {
  const user = await db
    .selectFrom("user_account")
    .select(["id", "display_name", "avatar_color", "locale", "theme"])
    .where("id", "=", userId)
    .executeTakeFirstOrThrow();
  const rows = await db
    .selectFrom("workspace_member as mine")
    .innerJoin("workspace as w", "w.id", "mine.workspace_id")
    .innerJoin("workspace_member as m", "m.workspace_id", "w.id")
    .innerJoin("user_account as u", "u.id", "m.user_id")
    .select(["w.id as workspaceId", "w.kind", "u.id as memberId", "u.display_name", "u.avatar_color"])
    .where("mine.user_id", "=", userId)
    .orderBy("w.kind", "desc") // shared before personal
    .orderBy("m.created_at")
    .execute();

  const workspaces = new Map<string, Me["workspaces"][number]>();
  for (const r of rows) {
    const ws = workspaces.get(r.workspaceId) ?? {
      id: r.workspaceId,
      kind: r.kind as "shared" | "personal",
      members: [],
    };
    ws.members.push({ userId: r.memberId, displayName: r.display_name, person: person(r.avatar_color) });
    workspaces.set(r.workspaceId, ws);
  }
  return Me.parse({
    user: {
      id: user.id,
      displayName: user.display_name,
      person: person(user.avatar_color),
      locale: user.locale,
      theme: user.theme,
    },
    workspaces: [...workspaces.values()],
  });
}

/** The two members' names, for the no-access message (S1): Home's members in joining order. */
export async function homeMemberNames(db: Database): Promise<string[]> {
  const rows = await db
    .selectFrom("workspace as w")
    .innerJoin("workspace_member as m", "m.workspace_id", "w.id")
    .innerJoin("user_account as u", "u.id", "m.user_id")
    .select("u.display_name")
    .where("w.kind", "=", "shared")
    .orderBy("m.created_at")
    .execute();
  return rows.map((r) => r.display_name);
}
