import { describe, expect, it } from "vitest";
import { splitAssertionGroups } from "./assertion-groups.ts";

const script = `-- header comment
\\set ON_ERROR_STOP on
create schema t;
insert into x values (1);

-- T1 first group -----------------------
select t.ok(true, 'a');
select t.expect_error($$select 1$$, '23505');

-- T2 second group (with details) ---
select t.ok(true, 'b');
`;

describe("splitAssertionGroups", () => {
  it("separates the setup from the numbered groups and drops psql meta-commands", () => {
    const { setup, groups } = splitAssertionGroups(script);
    expect(setup).toContain("create schema t;");
    expect(setup).not.toContain("\\set");
    expect(groups.map((g) => [g.id, g.title, g.assertions])).toEqual([
      ["T1", "first group", 2],
      ["T2", "second group (with details)", 1],
    ]);
    expect(groups[0]?.sql).toContain("select t.expect_error");
    expect(groups[0]?.sql).not.toContain("t.ok(true, 'b')");
  });
});
