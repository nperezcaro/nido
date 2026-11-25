# ADR-015 Calendar: expand recurrences at read time; synced calendars private and read-only

_Status: **Accepted** · Imported from the planning `adrs.md` (2026-11-25)._

**Decision.** Store recurring masters with their raw iCal recurrence lines, plus overridden instances. Expand for the requested range in the domain layer, so Google, iCloud and native events share one code path. Synced calendars are visible only to the user who connected them and are read-only in v1. Google uses OAuth with the `calendar.readonly` scope, with the app published to production unverified (personal Gmail, avoids 7-day refresh tokens). iCloud uses CalDAV with an app-specific password.

**Consequences.** One expansion engine to test thoroughly; two-way sync later only means dropping a CHECK and adding write adapters.
