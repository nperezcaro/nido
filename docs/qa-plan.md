# Nido — Automated QA plan

_Extends `architecture.md` §10 (the test layers) with how we use Playwright and what else guards quality. Written 2026-11-09 after the round 9 plan review._

Unit, contract and integration tests stay the base: they are fast and they are where TDD happens. This plan covers everything above them.

## 1. Playwright setup (built in N0-16, used from N0-13 on)

- **Projects:** `desktop-chromium`, `iphone-webkit` (iPhone device descriptor, touch) and `desktop-webkit`.
- **Stack:** the compose stack with the mock OIDC server. A setup project signs in once as each person and saves `storageState` (`nicolas.json`, `camila.json`).
- **Evidence on failure:** `trace: 'on-first-retry'`, `video: 'retain-on-failure'`, HTML report uploaded as a CI artifact. A failed run is debugged from the trace, not by rerunning.
- **Flakes:** `retries: 1` in CI. A test that passes only on retry is listed as flaky in the report; a flaky test is fixed or quarantined with an issue within a week. `forbidOnly` in CI; `waitForTimeout` banned by a lint rule.
- **Locators:** by role and label. Visible text comes from the string table through a `t('pageMenu.moveToTrash')` helper, so a journey runs in Spanish or English unchanged.
- **Data:** fixtures seed through the ops API with caller-chosen ids (fast and repeatable). Each test works under its own top-level page and searches for its own unique word, so tests run in parallel on one database.

## 2. What Playwright covers

| # | Kind | What | Runs |
|---|---|---|---|
| Q1 | **Story journeys** | One spec per story, tagged `@N1-08`; one test per acceptance criterion, titled with the criterion. CI prints a story → tests table. A criterion without a test needs an explicit `manual:` note. | Every PR |
| Q2 | **Two-person tests** | Fixtures `asNicolas` and `asCamila`: two browser contexts in one test. Conflicts (N1-10), live updates (N1-11), the «Página privada» chip (N1-16), a move to Personal closing Camila's page (N1-04), Personal pages never in the other person's search (N1-17). | Every PR |
| Q3 | **Offline and failures** | `context.setOffline(true)` for the save queue and banner; `page.route` to inject 500s, slow responses and 409s; `visibilitychange` for the last send with `keepalive`. | Every PR |
| Q4 | **Accessibility** | `@axe-core/playwright` after every navigation in the journeys (WCAG 2.2 AA tags): zero serious or critical findings. One keyboard-only journey: create a page, write, slash menu, search, move. | Every PR |
| Q5 | **Visual regression** | `toHaveScreenshot` for the key states of the Round 1 screens (about 25) × desktop and iPhone × light and dark, in Spanish. English: an overflow check on the 5 screens with the longest strings. Rendered only in the pinned Playwright Docker image (CI and `pnpm e2e:visual` locally) so fonts match. Dates and avatars masked, animations off, `maxDiffPixelRatio: 0.01`. A baseline change shows its diff in the PR. | Every PR |
| Q6 | **Performance guards** | On a seeded 500-block page: open < 1 s, save round trip < 300 ms (local stack: a regression guard, not production truth). Bundle size check with `size-limit`; the budget is the first Phase 1 build + 10%. | Nightly |
| Q7 | **Database guards** | `data-model/perf_baseline.sql`: the main queries against 3 000 pages and 300 000 blocks stay under their budgets (see `data-model.md` §10). | Nightly |
| Q8 | **Post-deploy smoke** | Playwright `@smoke` + API checks (already in N0-17, page round trip added in N1-22). | Every deploy |
| Q9 | **Production check** | API-only probe every hour as a small CronJob with the smoke token: `/readyz`, `/api/me`, a page round trip, an SSE heartbeat. ntfy after 2 failures in a row. Catches tunnel, Pocket ID and certificate problems between deploys. No browser, so it costs almost nothing. | Hourly |

**PR budget:** Q1–Q5 on `desktop-chromium` and `iphone-webkit`, 2 shards, under 15 minutes. **Nightly on `main`:** `desktop-webkit`, the journeys in English, Q6, Q7 and the flake report.

Time-dependent rules (5-minute history sessions, 30-day sessions, Trash countdown, recurrence) are tested in integration tests with a fake clock. Playwright's `page.clock` is used only for what the screen shows.

## 3. Claude Code and Playwright together

- **Exploratory pass per story.** After a story's tests are green, Claude Code drives the running app through the Playwright MCP server or CLI for a few minutes, with the story's screens open, and tries edge cases (paste, undo, long titles, double taps, back button). Each finding becomes a failing test first, then a fix.
- **Playwright test agents** (planner, generator, healer; `npx playwright init-agents --loop=claude`). The planner is useful for drafting a test plan from a story's acceptance criteria. The healer never runs unattended: a "healed" test can hide a real regression, so any change it proposes is reviewed like code.

## 4. What stays manual

A real iPhone, at each phase gate (about 10 minutes): the toolbar above the keyboard, installing the PWA, push notifications, HEIC photos from the camera, safe areas, the app going to the background mid-edit. Playwright's WebKit is not iOS Safari; it is an early warning, not proof.

## 5. Later, optional

Mutation testing (Stryker) on `packages/domain` before phase gates, to check that the TDD tests really fail when the logic is wrong.
