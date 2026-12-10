# ADR-004 BlockNote behind an editor adapter

_Status: **Accepted** · Imported from the planning `adrs.md` (2026-11-25)._

**Context.** BlockNote provides a Notion-style block editor (slash menu, drag handles, nesting, toggle headings, Shiki code highlighting, tables, files) and supports Yjs collaboration. It is pre-1.0.

**Decision.** Use BlockNote (shadcn variant). Everything goes through `packages/editor-adapter`, which converts BlockNote JSON ↔ Nido blocks and produces ops. **Nothing outside the adapter imports BlockNote types.** Custom blocks: callout, equation, mermaid, bookmark, toc, widget, tile, task, page_link.

**Consequences.** Swapping editors (fallback: TipTap directly) only touches the adapter and the editor component. **Spike SP-1 in Phase 0 must confirm**: nested lists to 5+ levels, toggle headings, a custom block, round-trip without loss, acceptable typing latency on iPhone with a 500-block page.
