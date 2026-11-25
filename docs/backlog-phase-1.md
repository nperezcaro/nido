# Nido — Phase 1 backlog: Notes

**Goal:** Nicolás and Camila take, organise and find their notes in Nido every day, on the laptop and on the iPhone.

**Exit criterion (dogfooding gate):** both of us use Nido for notes daily for **2 weeks**, measured from wide events (at least 5 active days a week each), with no data-loss incident and no open P1 bug.

**Inputs:**
- `prd.md` §5 Phase 1 (F1.1–F1.10)
- `data-model.md` + `data-model/001_schema.sql` (66 tests)
- `qa-plan.md`: how each story is tested (journeys tagged by story, two-person tests, accessibility, screenshots)
- The **"Nido — Round 1 screens"** canvas (S1–S11, desktop + iPhone, light + dark)
- The string table `i18n/nido-strings-round1.csv` (364 strings, validated)
- Round 1 design answers M1–M30 and N1–N23

**Definition of Ready for this phase:** Phase 0 exit criteria met, and **spike SP-1 decided** (BlockNote confirmed or replaced, iOS keyboard toolbar and HEIC decoding answered).

Sizes: **S** ≈ one focused session · **M** ≈ 2–3 · **L** ≈ 4+. Screen references: `S3` = screen 3 on the canvas. String references are key prefixes in the CSV.

---

## Milestone A: Strings and pages

### N1-01 i18n pipeline · S
Generate `packages/i18n/locales/{es,en}/{namespace}.json` from the CSV with a script (`pnpm i18n:build`). Add the string validator to CI: ICU parses in both languages, same variables in both, no duplicate keys, no names written into the text, no straight apostrophes. Wire `i18next-icu`; switching language applies at once, dates included, without a reload (N23).
**Acceptance**
- A key missing in either language, a mismatched `{variable}` or a bad plural fails CI.
- The 364 Round 1 strings load; no UI string is hard-coded (Biome rule or a test that scans JSX for literal text).
- Switching ES ↔ EN in Settings re-renders every visible string and relative date without a reload.

### N1-02 Page tree: API and sidebar · M · S2
Use cases: create page (caller-chosen id; top level or subpage, M5), rename, set icon (emoji, N7), reorder and nest by fractional key. Sidebar tree per workspace with the Hogar / Personal toggle, expand/collapse, row ⋯ and + actions; iPhone tabs Páginas · Buscar · Nueva (M6). `appShell.*`
**Acceptance**
- Camila's API calls never return Nicolás's Personal pages (integration test per endpoint).
- A page can't be nested inside itself or its own subpages (server-side cycle check, N15).
- Long titles are cut with «…» and show in full after 500 ms (N21).
- Desktop and iPhone viewports match S2 in light and dark (Playwright screenshot review).

### N1-03 Page view, byline and covers · M · S3
Page header with icon, title (placeholder `common.untitled`), byline «Creada por … · Editada por … hace …» from `created_by` and `last_edited_*`. Every ops batch updates `last_edited_at` and `last_edited_by` in the same transaction; the audit trigger ignores those columns. Covers: an upload or a built-in `cover_preset` (M18). Breadcrumb; save status (`common.status.*`). Opening a page is **one request** (`GET /api/pages/:id` returns the page, its blocks, open conflict copies and the backlink count); the tree prefetches a page on hover or touch start, and a page already opened this session shows at once from the in-memory cache while it refreshes (nothing is stored on the device).
**Acceptance**
- Opening a seeded 500-block page takes one API request and under 1 s on the local stack.
- After Camila edits a block, my open page shows «Editada por Camila hace 1 min» within 2 s (live update).
- Setting a preset cover clears an uploaded one and the reverse (DB CHECK enforced).
- Relative times follow the reader's time zone.

### N1-04 Move pages · M · S9
Use case `movePage(page, newParent | workspace top level)`: within a workspace, and across Hogar ↔ Personal with the confirmations (M13 to Personal, M21 to Hogar) showing the subpage count. A cross-workspace move re-homes the subtree, its blocks and tasks in one transaction, with the cover constraint deferred (`set constraints app.page_cover_blob_fk deferred`). Files follow the rule in `data-model.md` §3: a file used only by the moved pages moves; a file also used by pages that stay is copied; if the destination already has the same content, the moved blocks point at it. A task assigned to someone who isn't a member of the destination loses its assignee (from Phase 2). «Mover a…» picker hides the page and its subpages (N15). `pageMenu.move.*`, `pageMenu.confirmTo*`
**Acceptance**
- After moving to Personal, Camila's open page closes, and search, backlinks and the tree stop showing it; Hogar links render as «Página privada».
- Moving back to Hogar unlocks those links without any data change.
- The whole move is one `txid` in the audit log and can be undone from history.
- Integration test: a page with an uploaded cover, an image used only there and an image shared with a page that stays moves to Personal; every image still loads for the owner, the shared one still loads in Hogar, and Camila can't fetch the moved files.

### N1-05 Duplicate · S · S9
Use case `duplicatePage` (M22): copies the page and its subpages right below the original as «… (copia)»; new ids everywhere; files shared, not copied; links unchanged; a copied `task` block creates a new task (title, recurrence, assignee; not done; no completions); habit widgets copy without check-ins. `pageMenu.duplicate`
**Acceptance:** integration test with a 3-level subtree, a file, a mention and a task block checks every rule above; the copy's history starts with one "created" version by whoever duplicated it.

### N1-06 Trash · M · S9
Soft delete of a page and its subtree (`deleted_at`, `deleted_by`), toast with «Deshacer». Trash list per workspace (Personal trash private) with «Estaba en …», «Se borra en N días» (bold at ≤ 4), «Restaurar» (orphans go to the top level, M23) and «Eliminar para siempre» with the confirmation naming who deleted it (M14). Daily purge job deletes due subtrees explicitly; a file with no block or cover reference left (live or in the Trash) is deleted from Garage 30 days later. `trash.*`
**Acceptance**
- Restoring a child whose parent is still in the Trash puts it at the top level, and the toast says where.
- Purging a parent never removes a child that was restored or deleted later (fake-clock test).
- «Eliminar para siempre» is offered to both of us in Hogar and only to the owner in Personal.

## Milestone B: Editor and saving

### N1-07 Editor adapter in production · M
Turn the SP-1 spike into `packages/editor-adapter`: BlockNote document ↔ Nido blocks for every Phase 1 type, and a diff producing minimal ops. Zod schemas per block type in `packages/contracts` (see `data-model.md` block table). Headings are levels 1–3 only.
**Acceptance:** property test: random block trees (up to 6 levels deep, all Phase 1 types) → BlockNote → Nido → BlockNote are identical; a one-character edit produces exactly one `block.update` op.

### N1-08 Ops write API · M
`POST /api/pages/:id/ops` with insert / update / move / delete, base versions, caller-chosen ids, all-or-nothing per batch; rebuilds `page_reference`; updates `last_edited_*`; `NOTIFY` with ids only. Wide-event fields: `page.id`, `ops.count`, `ops.types`, `conflicts`.
**Acceptance**
- Retrying the same batch is idempotent.
- A stale base version returns 409 with the current blocks and writes nothing.
- 500-block page: a batch of 20 ops completes in < 100 ms p95 against local Postgres.

### N1-09 Client save queue and offline behaviour · M · S10
Debounce 400 ms, coalesce per block, one batch in flight, retry with backoff. Status «Guardando… / Guardado / Sin guardar». Offline banner (M9 wording) with «N cambios esperando para guardarse», where a change is one block with unsent edits (N18). In-app navigation shows «¿Salir sin guardar?» (M25); desktop tab close triggers the browser's prompt; going to the background sends pending ops once with `fetch(…, { keepalive: true })`. `systemStates.offline.*`, `systemStates.leave.*`
**Acceptance (Playwright, offline mode):**
- Typing offline queues changes, the banner shows the right count, and reconnecting saves them in order.
- No change is stored on the device (IndexedDB and localStorage stay empty of content).

### N1-10 Conflicts · M · S10
On 409, the losing text goes to `app.block_conflict` for its author only (M10 B, M24). The box under the block offers «Usar mi versión» and «Mantener la de {name}», plus the warning toast with «Ir al bloque» (N17). Copies survive reload and appear on the author's other devices; resolved rows are deleted after 30 days.
**Acceptance (two browsers):**
- Both edit one block: the first save stays, the second author sees the copy, and no text is lost.
- Edits to different blocks of the same page never conflict.
- «Usar mi versión» writes a normal audited update based on the current version.
- The other person never sees the copy.

### N1-11 Live updates · S · S10
SSE stream per open page and workspace tree, 25 s heartbeat. Remote changes merge without moving the cursor. «{name} actualizó la página» appears only when a block on screen changed (M12); a marigold line marks the changed block for 3 s (N19).
**Acceptance:** with two browsers, a change appears in the other within 2 s, while the cursor and selection stay put.

### N1-12 Markdown shortcuts, slash menu and formatting · M · S4 S5
Shortcuts from PRD F1.2 (`> ` is a quote). Slash menu with groups and Spanish + English aliases whatever the UI language (N3), filtering and an empty state. Formatting toolbar (bold, italic, underline, strike, code, link, colour); Ctrl/⌘ K makes a link when text is selected and opens search otherwise (M1). Link panel. `slashMenu.*`, `formatting.*`
**Acceptance:** a test per shortcut (typed input → block type); `/lista` and `/list` both find the bulleted list in either UI language; Ctrl K with and without a selection.

### N1-13 Phase 1 block set · M · S3
Paragraph; headings 1–3 including toggle headings; bulleted, numbered (1, 2, 3 at every level, N1) and to-do lists nested to any depth; toggle list; quote; divider; code with Python, SQL, Go, Bash, Rust and plain text, defaulting to the last language used (stored per person, N4), copy button, sideways scroll on iPhone (N5); simple table with header row and add/remove rows and columns (N6). `editor.*`
**Acceptance:** every block type renders as on S3 in both themes; Tab / Shift+Tab indent and outdent to 6+ levels; export → import of a page containing every type is lossless (ties to N1-18).

### N1-14 iPhone editing toolbar · M · S8
The toolbar above the keyboard, as SP-1 settled it: outdent, indent, insert block (slash sheet), to-do toggle, block actions sheet (convert, colour, move up/down, move to another page, duplicate, copy link, delete), undo, hide keyboard. Switches to formatting while text is selected. `mobileToolbar.*`
**Acceptance:** manual checklist on a real iPhone, current and previous iOS (Playwright can't drive the iOS keyboard); Playwright covers the sheets in an iPhone viewport.

## Milestone C: Files, links and search

### N1-15 Images and files · M · S3 S10
Upload by picker, paste and drag; limits enforced while streaming (images 30 MB, files 95 MB) with the M17 messages; sha256 dedupe per workspace; worker job builds `display` and `thumb` WebP variants with EXIF rotation and GPS removed; HEIC handled as SP-1 decided. Image block (caption, resize) and file block (name, type · size, download). `systemStates.upload.*`, `editor.file.*`
**Acceptance:** fixtures (HEIC, 48 MP JPEG, rotated JPEG, transparent PNG, 31 MB image, 96 MB file) each behave as specified; the display copy has no GPS tags; downloading returns the original byte for byte.

### N1-16 Links, backlinks and private pages · M · S6
`[[` picker with results across workspaces (Personal results marked «{name} no la verá») and «Crear página "…"» as a subpage of the current page (M5); `page_link` blocks; «Enlazada desde» at the end of the page (Personal sources only for their owner, M4). A link to a page the reader can't open renders as «Página privada», and the API never returns its title (M3). `mentions.*`
**Acceptance:** an API-level test asserts the private title appears in no response Camila can receive (page read, backlinks, search, export, SSE payloads).

### N1-17 Search · M · S7
Ctrl/⌘ K quick switcher and the iPhone Buscar tab: title search (trigram + unaccent) and content search (full text + unaccent) across every workspace the reader belongs to, with snippet, page path and workspace label (M7). Titles rank first; content search starts at 2 characters and ranks at most the 500 most recently edited matches. With nothing typed: recently opened pages from `page_visit` plus «Nueva página» and «Ir a Configuración» (M8). No results: «Crear página "…"». `search.*`
**Acceptance:** "cancion" finds "Canción"; results never include another person's Personal pages; opening a result scrolls to the matching block; p95 < 150 ms on the 300 000-block seed (`data-model/perf_baseline.sql`), 250 ms for a single very common prefix.

## Milestone D: History, Markdown and capture

### N1-18 Markdown round trip and export · L · S9
`toMarkdown` / `fromMarkdown` in `packages/domain` with Nido extensions (`> [!note]`, `<details>`, `- [ ]`, `[[Title]]`, `$…$`, mermaid fences), property-tested for losslessness. Export dialog: «Incluir subpáginas», a single `.md` or a `.zip` with subpage folders and an `archivos` folder, front matter with each page's Nido id (M15, N13). Import a `.md` or `.zip`; pasting Markdown creates blocks. On iPhone the share sheet opens. `pageMenu.export.*`
**Acceptance:** export → import of a subtree reproduces the same pages, blocks and links, including two pages with the same title.

### N1-19 Page history · L · S10
History dialog (iPhone sheet): versions = one person's editing session (that person's changes < 5 min apart; overlapping sessions give separate versions, M28), found through `audit.change.page_id`. Preview with word-level added/removed highlights (M26). «Restaurar esta versión» brings back title, icon, cover and blocks (deleted blocks return with their ids) as one new undoable change; place, subpages and Trash state stay (M27). `systemStates.history.*`
**Acceptance**
- Interleaved edits by two people produce the expected versions (fixture with timestamps).
- Restoring and then undoing returns the page exactly to its state before the restore.
- History of a 2 000-change page loads in < 300 ms.

### N1-20 Quick capture · S
"Add to page…" appends a line or to-do at the end of a page or under a chosen heading, without opening the editor and without a base version (append never conflicts). Same use case as the future MCP `append_blocks` (ADR-018).
**Acceptance:** two simultaneous appends to the same page both land, in order of arrival.

## Milestone E: Settings, smoke and dogfooding

### N1-21 Settings · M · S11
Profile name (saved when you leave the field; empty refused with the M29 message), fixed colours, account note; language, theme, time zone picker (city and country from Intl, device zone first, N22), week start; session row and «Cerrar sesión en Nido» (or «Cambiar de cuenta» if Pocket ID publishes `end_session_endpoint`, M20). Each choice saves at once and follows the person across devices. `settings.*`
**Acceptance:** changing the time zone updates every relative time on screen; a second device sees the change after reload.

### N1-22 Smoke, E2E coverage and guards · M
Runs alongside every story, following `qa-plan.md`:
- Each story ships its journey spec tagged with its id, with accessibility checks and screenshots of its screens (desktop + iPhone, light + dark).
- Add the page round trip to the post-deploy smoke suite (create page → write `# Hi` → read back H1 → delete, in the Smoke workspace).
- Hourly production check (API-only CronJob, ntfy after 2 failures in a row).
- Nightly guards: `perf_baseline.sql` budgets as assertions, page-open and save timings, bundle size.

**Acceptance**
- CI prints the story → tests table, and every Phase 1 acceptance criterion has a test or a `manual:` note.
- The smoke Job fails if the page round trip fails, and the deploy script reports it to ntfy.
- Stopping the server makes the hourly check alert on its second run.
- A deliberate 5 px layout shift on S3 fails the screenshot check; a button without a label fails the accessibility check.

### N1-23 Dogfood kickoff · S
Import our existing notes (Markdown from Notion/Obsidian exports via N1-18) into the right workspaces; publish a short "how we use Nido" page in Hogar; turn on a weekly ntfy summary of active days per person from wide events.
**Acceptance:** both of us have our real notes in Nido, and the weekly summary arrives.

---

## Suggested order

```
N1-01 ─┬─ N1-02 ── N1-03 ─┬─ N1-04 ── N1-05 ── N1-06
       │                  └─ N1-21
       └─ N1-07 ── N1-08 ─┬─ N1-09 ── N1-10 ── N1-11
                          ├─ N1-12 ── N1-13 ── N1-14
                          ├─ N1-15
                          ├─ N1-16 ── N1-17
                          ├─ N1-18 ── N1-20
                          └─ N1-19
N1-22 continuously · N1-23 last
```

The first usable build for daily notes is N1-01 to N1-13 plus N1-17 (search). Everything after that can ship while we are already dogfooding.

## Notes from the screen review (for the designer)
- S3 shows an H4 ("Preguntas frecuentes"). Headings are 1–3 only (BlockNote and the data model), so it renders as H3 or bold text.
- S1's no-access state names both of us to someone who isn't a member. It's harmless with a private Pocket ID, but naming only the owner («Pide a {owner}…») would reveal less.
- `signIn.description` and `signIn.descriptionMobile` differ by one phrase; one string would do.
