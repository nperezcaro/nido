import { useTestDatabase } from "@nido/testkit/integration";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "../actor.ts";
import { ConflictError } from "../errors.ts";
import { createDatabase, type Database } from "../index.ts";
import { createWorkspace } from "./create-workspace.ts";

const NICO = "00000000-0000-7000-8000-000000000001";
const CAMILA = "00000000-0000-7000-8000-000000000002";
const web = (userId: string): Actor => ({ userId, client: "web", scopes: [] });

describe("createWorkspace (through withTx, as nido_app)", () => {
  const testDb = useTestDatabase();
  let owner: pg.Client;
  let db: Database;

  const audit = async (requestId: string) =>
    (
      await owner.query<{ table_name: string; actor_id: string; request_id: string; client: string; op: string }>(
        "select table_name, actor_id, request_id, client, op from audit.change where request_id = $1 order by table_name",
        [requestId],
      )
    ).rows;

  beforeAll(async () => {
    owner = new pg.Client({ connectionString: testDb.url });
    await owner.connect();
    await owner.query(
      `insert into app.user_account (id, oidc_subject, email, display_name) values
         ($1, 'sub-n', 'nico@example.com', 'Nicolás'), ($2, 'sub-c', 'camila@example.com', 'Camila')`,
      [NICO, CAMILA],
    );
    // One connection, so the "settings don't leak" test really reuses the use case's connection.
    db = createDatabase(testDb.appUrl, { maxConnections: 1 });
  });
  afterAll(async () => {
    await db?.destroy();
    await owner?.end();
  });

  it("creates the workspace with the actor as owner", async () => {
    const id = "01937b2e-0000-7000-8000-000000000a01";
    const workspace = await createWorkspace({ db, actor: web(NICO), requestId: "req-create-1" }, { id, name: "Casa" });
    expect(workspace).toMatchObject({ id, name: "Casa", kind: "shared" });
    const { rows } = await owner.query("select user_id, role from app.workspace_member where workspace_id = $1", [id]);
    expect(rows).toEqual([{ user_id: NICO, role: "owner" }]);
  });

  it("writes audit rows that carry the actor, the request id and the client", async () => {
    await createWorkspace(
      { db, actor: { userId: CAMILA, client: "mcp", clientName: "Claude", scopes: [] }, requestId: "req-create-2" },
      { id: "01937b2e-0000-7000-8000-000000000a02", name: "Viajes" },
    );
    expect(await audit("req-create-2")).toEqual([
      { table_name: "app.workspace", actor_id: CAMILA, request_id: "req-create-2", client: "mcp", op: "I" },
      { table_name: "app.workspace_member", actor_id: CAMILA, request_id: "req-create-2", client: "mcp", op: "I" },
    ]);
  });

  it("is idempotent: repeating a create with the same id returns the same workspace and writes nothing", async () => {
    const id = "01937b2e-0000-7000-8000-000000000a03";
    const first = await createWorkspace({ db, actor: web(NICO), requestId: "req-retry-1" }, { id, name: "Recetas" });
    const again = await createWorkspace({ db, actor: web(NICO), requestId: "req-retry-2" }, { id, name: "Recetas" });
    expect(again).toEqual(first);
    expect(await audit("req-retry-2")).toEqual([]);
  });

  it("refuses an id that belongs to a workspace the actor doesn't own", async () => {
    const id = "01937b2e-0000-7000-8000-000000000a04";
    await createWorkspace({ db, actor: web(NICO), requestId: "req-own-1" }, { id, name: "Privado" });
    await expect(
      createWorkspace({ db, actor: web(CAMILA), requestId: "req-own-2" }, { id, name: "Privado" }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("keeps the actor settings local to the transaction", async () => {
    await createWorkspace(
      { db, actor: web(NICO), requestId: "req-leak-1" },
      { id: "01937b2e-0000-7000-8000-000000000a05", name: "Huerta" },
    );
    const { rows } = await (await import("kysely")).sql<{
      actor: string | null;
      request: string | null;
      client: string | null;
    }>`
      select current_setting('nido.actor_id', true) as actor, current_setting('nido.request_id', true) as request,
             current_setting('nido.client', true) as client`.execute(db);
    const values = Object.values(rows[0] ?? {}).map((v) => v || null);
    expect(values).toEqual([null, null, null]);
  });
});
