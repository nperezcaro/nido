import { CreateWorkspaceInput, Workspace } from "@nido/contracts";
import { ConflictError } from "../errors.ts";
import { type UseCaseContext, withTx } from "../tx.ts";

/**
 * Creates a shared workspace owned by the actor. The id is chosen by the caller, so a retry with the same id returns
 * the workspace created the first time instead of a duplicate.
 */
export async function createWorkspace(ctx: UseCaseContext, rawInput: unknown): Promise<Workspace> {
  const input = CreateWorkspaceInput.parse(rawInput);

  return withTx(ctx, async (trx) => {
    const created = await trx
      .insertInto("workspace")
      .values({ id: input.id, name: input.name, kind: "shared" })
      .onConflict((oc) => oc.column("id").doNothing())
      .returningAll()
      .executeTakeFirst();

    if (created) {
      await trx
        .insertInto("workspace_member")
        .values({ workspace_id: created.id, user_id: ctx.actor.userId, role: "owner" })
        .execute();
      return toWorkspace(created);
    }

    const existing = await trx
      .selectFrom("workspace as w")
      .innerJoin("workspace_member as m", "m.workspace_id", "w.id")
      .selectAll("w")
      .where("w.id", "=", input.id)
      .where("m.user_id", "=", ctx.actor.userId)
      .where("m.role", "=", "owner")
      .executeTakeFirst();
    if (!existing) throw new ConflictError(`workspace id ${input.id} is already in use`);
    return toWorkspace(existing);
  });
}

function toWorkspace(row: { id: string; name: string; kind: string; created_at: Date }): Workspace {
  return Workspace.parse({ id: row.id, name: row.name, kind: row.kind, createdAt: row.created_at.toISOString() });
}
