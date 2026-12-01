// Setup project (qa-plan §1): sign in once as each person through the mock Pocket ID and save the session, so specs
// start signed in with `test.use({ storageState: AUTH.nicolas })`. Nicolás signs in first, so he creates Hogar.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { signInAs } from "../support/app.ts";
import { AUTH, expect, test } from "../support/fixtures.ts";

const PEOPLE = [
  {
    file: AUTH.nicolas,
    sub: "sub-nicolas",
    claims: { email: "nicolas@example.com", email_verified: true, name: "Nicolás" },
  },
  {
    file: AUTH.camila,
    sub: "sub-camila",
    claims: { email: "camila@example.com", email_verified: true, name: "Camila" },
  },
];

test("sign in as each person and save the sessions", async ({ browser }) => {
  mkdirSync(dirname(AUTH.nicolas), { recursive: true });
  for (const person of PEOPLE) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await signInAs(page, person.sub, person.claims);
    await expect(page).toHaveURL(/\/w\/[0-9a-f-]{36}$/);
    await context.storageState({ path: person.file });
    await context.close();
  }
});
