# ADR-003 Blocks stored as rows; ops-based write API; fractional ordering

_Status: **Accepted** · Imported from the planning `adrs.md` (2026-11-25)._

**Context.** Tasks, tiles, backlinks and search all need to address individual blocks. Whole-document saves make conflicts and history coarse.

**Decision.** One row per block (adjacency-list tree). Clients send batches of ops (`block.insert | update | move | delete`) carrying base versions. Order uses fractional-index `sort_key` (`collate "C"`), generated on the client with jitter.

**Consequences.** Small writes, per-block conflict detection, block-level history. On a conflict the first save stays and the rejected text is offered back to its author as a copy (Round 1 design answer M10); nothing is force-overwritten. The client needs a diff step (ADR-004). Reading a page is one query plus tree assembly on the client.
