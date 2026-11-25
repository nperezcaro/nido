# ADR-013 Testing strategy: TDD with real infrastructure

_Status: **Accepted** · Imported from the planning `adrs.md` (2026-11-25)._

**Decision.** Red → green → refactor for domain, contracts, adapter and repository code. Integration tests run against real Postgres 18 and Garage via Testcontainers; no database mocks. Calendar providers are tested against Radicale and recorded Google fixtures. Playwright covers the PRD acceptance criteria on desktop and iPhone viewports (WebKit). A post-deploy smoke suite runs in-cluster. The schema suite (`test_schema.sql`) is the first integration test.

**Consequences.** Slower CI than all-mocks, in exchange for tests that catch real bugs (constraints, triggers, time zones).
