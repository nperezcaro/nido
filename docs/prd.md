# Nido — Product Requirements (PRD) v1

_Owner: Nicolás · Status: v1, ready for Phase 0 · Companion docs: `decision-log.md`, `architecture.md`, `adrs.md`, `data-model.md`, `backlog-phase-0.md`, `design-brief.md`_

## 1. Vision

**Nido is our home's second brain.** A private, self-hosted space where the two of us take notes, share chores and plan meals. It combines Notion's document pages, xTiles' tile pages and xTiles' tasks, with markdown at its core (Obsidian-style links).

### Product principles
1. **Both of us use it every day, or it failed.** Daily use beats feature count.
2. **iPhone matters as much as desktop.** Anything we do daily must be pleasant on the phone.
3. **Markdown-fast.** Typing `# `, `- `, `[] `, `---` or `/` is always the quickest path.
4. **Our data, our hardware.** Self-hosted, backed up, exportable to Markdown.
5. **Bilingual.** English and Spanish, in the interface and in search.
6. **Calm.** No badges, streak pressure or noise beyond the reminders we ask for.

## 2. Users

| Persona | Devices | Calendar | Main jobs |
|---|---|---|---|
| **Nicolás**: builder, power user | Windows laptop, iPhone | Google (personal Gmail) | Notes, planning chores, technical notes (code, SQL, diagrams) |
| **Camila** | iPhone first | iCloud | Chores, meal planning, shared notes |

Both have a **private** workspace and share a **Home** workspace.

## 3. Use cases (in priority order)

1. **Notes:** capture and organise notes in nested pages; link pages with `[[ ]]`; find anything fast in either language.
2. **Chores:** recurring household tasks with an owner (or "either of us"), rotation between us, reminders on the phone, and a board plus an inbox to see what's due.
3. **Meal planning:** a weekly plan (one tile per day) built from a template and linking to recipe pages.

**Out of scope, permanently:** personal finance. **Not in v1:** real-time co-editing (designed for, built later), offline mode, native apps, two-way calendar sync, collections/databases (Phase 7).

## 4. Release plan

Each phase ends with a **dogfooding gate**: we use it for real before moving on.

| Phase | Theme | Exit criterion |
|---|---|---|
| 0 | **Foundations**: repo, CI/CD, tests, auth, deploy, backups, spikes | Both of us sign in at `nido.perez-hc.com` with Pocket ID; restore test green 3 runs in a row; spike decisions recorded |
| 1 | **Notes**: document pages, core blocks, markdown, slash menu, search, backlinks, export | **Both of us use Nido for notes daily for 2 weeks** |
| 2 | **Chores**: tasks, recurrence, rotation, inbox, board, push reminders | All recurring chores live in Nido for 4 weeks |
| 3 | **Meal planning**: tile pages + templates | 4 consecutive weekly meal plans made in Nido |
| 4 | **Rich blocks**: callout, LaTeX, Mermaid, bookmark, table of contents | — |
| 5 | **Calendar**: native events, Google + iCloud read-only sync | Both calendars visible and fresh (< 15 min) |
| 6 | **Widgets**: hydration, Pomodoro, quote, countdown, habit tracker | — |
| 7 | **Collections** (databases), designed after living with Phases 1–6 | — |
| 8 | **MCP server**: Claude (and other agents) read and write Nido on our behalf | We ask Claude to plan a week of meals or add chores, and it lands correctly in Nido, attributed and undoable |

Phase 8 is far away, but Nido is built **MCP-ready from Phase 0** (ADR-018), so Phase 8 is an adapter, not a rewrite.

## 5. Functional requirements

Acceptance criteria are written so they become tests (unit, integration or Playwright). "Both platforms" means desktop browser and iPhone PWA.

### Phase 1: Notes

**F1.1 Workspaces and page tree**
- The sidebar shows a workspace switcher (Home / Personal) and a nested page tree with collapsible children.
- Pages can be created, renamed, given an emoji icon and a cover image, nested, reordered and moved (drag on desktop, "Move to…" on both platforms).
- Deleting a page moves it and its children to Trash; restore works for 30 days, then it is purged.
- Personal pages are never visible to the other user (tested at the API level).
- Pages can move between Hogar and Personal, always after a confirmation. Moving to Personal says the other person will lose access to the page and its subpages, and that links to it from Hogar will show as «Página privada». Moving to Hogar says it will be shared with the other person, with its number of subpages.
- «Duplicar» copies the page with its subpages, right below the original, titled «… (copia)». Files are shared, not uploaded again; links keep pointing where they pointed; history starts fresh and the copy is created by whoever duplicated it. A copied task becomes a new task (same title, recurrence and assignee, not done, no completion history).
- Restoring a page whose parent is in the Trash or gone puts it at the top level of its workspace, and the notice says where it went.
- Trash: in Hogar either of us can restore or «Eliminar para siempre»; the confirmation names who deleted it. Personal trash is private.
- Covers: an uploaded image or one of the built-in covers from the design system.
- Phase 1 navigation: iPhone tabs Páginas · Buscar · Nueva. Inbox and Calendar appear in their own phases, and the Document ↔ Tiles switch in Phase 3; nothing is shown disabled.

**F1.2 Editor: markdown shortcuts**

| Typed at line start | Becomes |
|---|---|
| `# ` `## ` `### ` | Heading 1/2/3 |
| `- ` or `* ` | Bulleted list |
| `1. ` | Numbered list |
| `[] ` or `[ ] ` | To-do |
| `> ` | Quote (standard Markdown, as in Obsidian; Notion uses `>` for toggles, so toggles come from `/toggle` instead) |
| `---` | Divider |
| ```` ``` ```` | Code block |
| `$$` | Equation block (Phase 4) |

Inline: `**bold**`, `*italic*`, `` `code` ``, `~~strike~~`, `[text](url)`, and pasted URLs become links. Pasting Markdown converts to blocks.
- Tab and Shift+Tab indent and outdent list items **to any depth**; on iPhone, toolbar buttons do the same.

**F1.3 Slash menu (`/`)**
- Opens at the cursor, filters as you type (EN and ES keywords: `/lista`, `/list`), and works fully from the keyboard.
- On iPhone it is reachable from the editing toolbar.

**F1.4 Phase 1 block set:** paragraph, headings 1–3 (including **toggle headings**), bulleted / numbered / to-do / toggle lists (nested), quote, divider, **code** (syntax highlighting for Python, SQL, Go, Bash, Rust, plus plain text, with a language picker and a copy button), simple **table** (add/remove rows and columns, optional header row), **image** (upload, paste or drag; caption; resize), **file** (upload; download keeps the name).
- Images up to 30 MB, other files up to 95 MB, each rejected above that with a clear message. iPhone HEIC photos are converted so they show everywhere; the original is kept, plus a display copy and a thumbnail with location data removed.

**F1.5 Links and backlinks**
- Typing `[[` opens a page picker; choosing creates a page mention. Choosing "Create '<name>'" makes a new page.
- Every page shows a **Backlinks** section («Enlazada desde») listing the pages that mention it. A link from a Personal page shows only to its owner.
- A Hogar page may link to a Personal page. The other person sees a locked «Página privada» chip that never reveals the title.

**F1.6 Search**
- `Ctrl/⌘+K` opens a quick switcher that searches page titles (fuzzy) and block text (full-text), across Hogar and your Personal pages, each result labelled with its workspace. With text selected in the editor, `Ctrl/⌘+K` makes a link instead.
- With nothing typed, it shows your recently opened pages and the actions «Nueva página» and «Ir a Configuración».
- Search ignores accents ("cancion" finds "Canción"). Results show a snippet and the page path, and open the page scrolled to the matching block.

**F1.7 Saving and conflicts**
- Edits save automatically, with no save button; a subtle indicator shows "Saving… / Saved / Can't reach Nido".
- Conflicts are detected **per block**. If Camila saved a block after I started editing it, **her save stays**; my rejected text appears as a copy under the block with «Usar mi versión» and «Mantener la de Camila». Nothing is lost, and edits to different blocks never conflict.
- The copy is kept on the server and shown only to me, until I choose or the block is deleted. It survives a reload and appears on my other devices.
- If the other person edits a page I have open, the changes merge in within 2 s without moving my cursor. A short «Camila actualizó la página» note appears only if a block I was reading changed.
- Without a connection, unsent edits stay in memory and are retried while the page is open; navigating away inside Nido warns first. There is no offline mode, and the banner never promises that changes will be sent later (closing the iPhone app can't be intercepted). When the app goes to the background, Nido makes one last attempt to send pending changes. Closing a desktop tab with unsent changes shows the browser's own prompt.

**F1.7b Page history**
- Each page has a history: one version per person's editing session (that person's saves less than 5 minutes apart; two people editing at once give two versions), with author, time and a preview that highlights words added and removed. On iPhone it opens as a sheet.
- «Restaurar esta versión» brings back the title, icon, cover and every block, including deleted and moved blocks, as one change that can itself be undone. The page's place, subpages and Trash state stay as they are.

**F1.8 Markdown round trip**
- Any page exports to Markdown, with an «Incluir subpáginas» option: a single `.md` when there are no files or subpages, otherwise a `.zip` with subpages as folders.
- Mentions export as `[[Title]]` (Obsidian style). Each file's front matter carries its Nido id, so importing resolves links correctly even when titles repeat.
- A `.md` file can be imported, and pasted Markdown becomes blocks.
- Nido-specific blocks use readable extensions: `> [!note]` callouts, `<details>` toggles, `- [ ]` to-dos, `[[Page]]` links, `$…$` and `$$…$$` equations, mermaid code fences.
- **Export → import gives back the same blocks** for every supported block type (tested). This is also how agents will read and write pages in Phase 8.

**F1.8b Quick capture:** "Add to page…" appends a line or a to-do to the end of a page, or under a chosen heading, without opening the editor (e.g. adding to the shopping list from the iPhone). It never conflicts with someone editing the same page.

**F1.9 Settings:** each choice saves at once, with no «Guardar» button; the name saves when you leave the field and can't be empty. Display name (edited in Nido; later Pocket ID sign-ins don't overwrite it), language (EN/ES), theme (system/light/dark), time zone, week start day. First sign-in takes language from the browser, theme from the system, time zone from the device, and week start Monday. Initials only, no photos; colours are fixed (Nicolás lake blue, Camila marigold). Sign-out also signs out of Pocket ID only if Pocket ID supports it (checked in Phase 0); otherwise the item reads «Cerrar sesión en Nido». Sessions last 30 days and renew while in use.

**F1.10 PWA:** installable on the iPhone Home Screen with the app icon; opens full-screen.

### Phase 2: Chores

**F2.1 Task entity:** a task has a title, notes, status (to do / in progress / done / cancelled), priority, assignee **or "either of us"**, an all-day or timed due date, and a reminder. To-do checkboxes in pages stay simple checkboxes; a task is created explicitly (`/task`, quick-add, or "Convert to task" on a to-do).

**F2.2 Recurrence**
- **Fixed schedule**, e.g. "every Saturday" or "1st of the month", using RFC 5545 rules.
- **After completion**, e.g. "7 days after last done".
- Optional **rotation**: each completion hands the next occurrence to the other person.
- Completing a recurring task logs the completion (who, when) and rolls the task forward to the next occurrence.

**F2.3 Views**
- **Inbox:** Overdue / Today / Upcoming, filterable to Mine / the other person's / Either. On iPhone the Bandeja tab joins the bottom tabs in this phase.
- **Board:** columns by status, drag between columns.
- A task embedded in a page (a `task` block) shows as an inline row with its checkbox, assignee avatar and due date.

**F2.4 Reminders:** a push notification to the assignee's iPhone at the reminder time (or to both for "either of us" tasks). Onboarding explains "Add to Home Screen → Allow notifications".

### Phase 3: Meal planning

**F3.1 Tile pages**
- A page can switch between Document and Tiles layouts.
- Tiles sit on a snap-to grid, can be moved and resized, and hold any blocks. On iPhone, tiles stack vertically in reading order.

**F3.2 Templates**
- Any page can be marked as a template. "New from template" deep-copies it.
- Nido ships a **Weekly meal plan** template: 7 day tiles plus a notes tile.

**F3.3** Recipe pages are ordinary pages; the meal plan links to them with `[[ ]]`.

### Phase 4: Rich blocks
Callout (icon + colour); **LaTeX**, inline (`$…$`) and block (KaTeX); **Mermaid** with three views: code only, chart only, or both; **web bookmark** card (fetched server-side: title, description, image); **table of contents** that updates live from the page's headings.

### Phase 5: Calendar
- Each person connects their own account: Nicolás → Google (OAuth), Camila → iCloud (app-specific password).
- Synced calendars are **read-only** and visible **only to their owner**.
- Nido-native events can be created in the Home or Personal workspace.
- Month / week / day views. Tasks with due dates appear on the calendar.
- Sync freshness is under 15 minutes, and a stale or broken connection shows a clear "reconnect" state.

### Phase 6: Widgets
Widget blocks: **Hydration** (per-person goal, quick-add, reminders), **Pomodoro** (focus and breaks, push when a phase ends), **Quote** (random from our own list), **Countdown** (to a date and time), **Habit tracker** (per person, daily or weekly target, check-ins).

### Phase 7: Collections
Typed properties and multiple views over pages, with items allowed in several collections (data shape reserved in `data-model.md` §8). Detailed requirements will be written after Phase 6.

### Phase 8: MCP server
- Connect Nido to Claude as a custom connector at `https://nido.perez-hc.com/mcp`, signing in with our normal Nido login and approving scopes (read pages, write pages, tasks, calendar read).
- Tools: search, read a page (Markdown), create a page from Markdown, append to a page or section, replace a section, list, create and complete tasks, get the agenda for a date range.
- Every change an agent makes shows "by Claude" in page history and can be undone in one click; agents can move things to Trash but never empty it.
- Detailed requirements will be written when the phase starts.

## 6. Non-functional requirements

| Area | Requirement |
|---|---|
| **Performance** | Open a 500-block page: < 1 s p95 on home Wi-Fi. Typing latency < 50 ms on iPhone. Save round-trip < 300 ms p95. |
| **Availability** | Best effort on the homelab; deploys cause less than 1 minute of downtime. |
| **Data safety** | RPO 24 h (nightly `pg_dump` + Garage sync); RTO 4 h; off-site encrypted copy in R2; **weekly automated restore test**. |
| **Security** | Pocket ID login (passkeys); no passwords stored; httpOnly secure session cookies; CSRF protection; strict CSP; bookmark fetcher guarded against SSRF (no private or cluster IPs); calendar credentials encrypted at rest. |
| **Privacy** | Personal workspaces and synced calendars are visible only to their owner. No third-party analytics. |
| **i18n** | All UI strings in EN and ES; user picks the language; dates and numbers formatted per locale. |
| **Accessibility** | Full keyboard operation on desktop; WCAG 2.2 AA contrast; 44 pt touch targets on iPhone. |
| **Browsers** | iOS Safari (current and previous major version) as an installed PWA; current Chrome and Edge on Windows. |
| **Observability** | One wide event per request, job and sync run; error digest to ntfy; `application_log` view for debugging. |
| **Portability** | Markdown export of any page; full data in Postgres plus Garage, backed up off-site. |

## 7. Success metrics

- Both users active on 5+ days a week by the end of Phase 1 (measured from wide events, not guessed).
- 100% of recurring household chores in Nido by the end of Phase 2; overdue chores trend down.
- 4 consecutive weekly meal plans by the end of Phase 3.
- Zero data-loss incidents; restore test green every week.
- Fewer than 1 unhandled error per user per day (from `telemetry.application_log`).

## 8. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| BlockNote is pre-1.0; breaking changes or missing pieces | Editor rework | Adapter layer (ADR-004); spike in Phase 0; TipTap as fallback |
| Mobile editing feels clumsy | iPhone adoption fails | iPhone-first design round; editing toolbar; dogfood gate |
| iOS PWA quirks (push needs Home Screen install; storage eviction) | Missed reminders | Push spike in Phase 0; onboarding; server is the source of truth |
| Scope creep (long feature list, two people + Claude Code) | Never daily-usable | Phase gates; Phase 1 is the first must-ship; later phases re-prioritised after use |
| Recurrence and time-zone bugs | Wrong chores or events | Domain-level property tests; RFC 5545 library; fixtures from real calendars |
| Homelab hardware failure | Downtime, data loss | Off-site backups + weekly restore test; documented rebuild |
| Google OAuth "unverified app" | Sign-in friction | Publish to production unverified (personal use); read-only scope only |

## 9. Glossary

**Block**: smallest unit of content. **Page**: tree of blocks with a Document or Tiles layout. **Tile**: a container block on a tile page. **To-do**: checkbox block. **Task**: first-class chore with assignee, due date and recurrence. **Workspace**: Home (shared) or Personal (private). **Wide event**: one rich structured log record per unit of work.
