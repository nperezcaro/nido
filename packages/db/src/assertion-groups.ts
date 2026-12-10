// Splits a SQL assertion script (fixtures, then groups headed `-- T<n> title ---`) so a test runner can execute the
// setup once and each group as its own test. psql meta-commands (lines starting with "\") are dropped.

export interface AssertionGroup {
  id: string;
  title: string;
  sql: string;
  /** Number of `t.ok(…)` / `t.expect_error(…)` calls in the group. */
  assertions: number;
}

const HEADER = /^-- (T\d+) (.*?)\s*-*\s*$/;

export function splitAssertionGroups(script: string): { setup: string; groups: AssertionGroup[] } {
  const setup: string[] = [];
  const groups: AssertionGroup[] = [];
  let current: { id: string; title: string; lines: string[] } | null = null;

  const close = (): void => {
    if (!current) return;
    const sql = current.lines.join("\n");
    groups.push({
      id: current.id,
      title: current.title,
      sql,
      assertions: (sql.match(/\bt\.(ok|expect_error)\(/g) ?? []).length,
    });
  };

  for (const line of script.split("\n")) {
    if (line.startsWith("\\")) continue;
    const header = HEADER.exec(line);
    if (header) {
      close();
      current = { id: header[1] ?? "", title: header[2] ?? "", lines: [] };
    } else if (current) current.lines.push(line);
    else setup.push(line);
  }
  close();
  return { setup: setup.join("\n"), groups };
}
