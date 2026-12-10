-- migrate:up
-- Nido data model v1 — Postgres 18
-- Schemas: app (domain), audit (change history), telemetry (wide events)
-- Conventions: uuidv7 PKs, timestamptz, text+CHECK instead of ENUM types,
-- sort_key collate "C" (fractional index keys compare byte-wise), soft delete via deleted_at.

create extension if not exists pg_trgm;
create extension if not exists unaccent;

create schema app;
create schema audit;
create schema telemetry;

-- ─────────────────────────────────────────────────────────────── helpers
create function app.immutable_unaccent(text) returns text
  language sql immutable parallel safe strict
  as $$ select public.unaccent('public.unaccent'::regdictionary, $1) $$;

create function app.touch_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ─────────────────────────────────────────────────────────────── identity
create table app.user_account (
  id            uuid primary key default uuidv7(),
  oidc_subject  text not null unique,                 -- Pocket ID "sub"
  email         text not null,
  display_name  text not null check (length(display_name) between 1 and 80),
  avatar_color  text not null default 'blue',
  locale        text not null default 'es' check (locale in ('en', 'es')),
  timezone      text not null default 'America/Bogota', -- IANA
  week_start    smallint not null default 1 check (week_start between 0 and 6), -- 0 = Sunday
  theme         text not null default 'system' check (theme in ('system', 'light', 'dark')),
  preferences   jsonb not null default '{}' check (jsonb_typeof(preferences) = 'object'), -- Zod-validated: hydration goal, notification prefs…
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  disabled_at   timestamptz
);
create unique index user_account_email_uq on app.user_account (lower(email));

create table app.session (
  token_hash    bytea primary key check (length(token_hash) = 32), -- sha256 of the cookie token; raw token never stored
  user_id       uuid not null references app.user_account (id) on delete cascade,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  expires_at    timestamptz not null,
  user_agent    text,
  ip            inet
);
create index session_user_idx on app.session (user_id);
create index session_expires_idx on app.session (expires_at);

create table app.api_token ( -- non-browser access: smoke tests now, MCP clients later
  token_hash    bytea primary key check (length(token_hash) = 32),
  user_id       uuid not null references app.user_account (id) on delete cascade,
  name          text not null,
  client        text not null check (client in ('smoke', 'mcp', 'automation')),
  scopes        text[] not null default '{}',  -- e.g. {pages:read,tasks:write}; intersected with the workspace role
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  last_used_at  timestamptz,
  revoked_at    timestamptz
);

create table app.workspace (
  id          uuid primary key default uuidv7(),
  name        text not null check (length(name) between 1 and 80),
  kind        text not null check (kind in ('shared', 'personal')),
  owner_id    uuid references app.user_account (id),
  icon        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint workspace_personal_owner_ck check ((kind = 'personal') = (owner_id is not null))
);
create unique index workspace_one_personal_per_user on app.workspace (owner_id) where kind = 'personal';

create table app.workspace_member (
  workspace_id  uuid not null references app.workspace (id) on delete cascade,
  user_id       uuid not null references app.user_account (id) on delete cascade,
  role          text not null check (role in ('owner', 'editor', 'viewer')),
  created_at    timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_member_user_idx on app.workspace_member (user_id);

-- ─────────────────────────────────────────────────────────────── content
create table app.blob (
  id             uuid primary key default uuidv7(),
  workspace_id   uuid not null references app.workspace (id),
  sha256         bytea not null check (length(sha256) = 32),
  byte_size      bigint not null check (byte_size between 0 and 104857600), -- < 100 MB (Cloudflare limit)
  mime_type      text not null,
  storage_key    text not null unique,      -- Garage object key
  width          integer check (width > 0),
  height         integer check (height > 0),
  uploaded_by    uuid references app.user_account (id),
  created_at     timestamptz not null default now(),
  unique (workspace_id, sha256),            -- content-addressed dedupe per workspace
  unique (workspace_id, id)
);

create table app.blob_variant ( -- derived copies of an image (display size, thumbnail); GPS stripped; not audited
  blob_id      uuid not null references app.blob (id) on delete cascade,
  kind         text not null check (kind in ('display', 'thumb')),
  storage_key  text not null unique,
  mime_type    text not null,
  byte_size    bigint not null check (byte_size > 0),
  width        integer not null check (width > 0),
  height       integer not null check (height > 0),
  created_at   timestamptz not null default now(),
  primary key (blob_id, kind)
);

create table app.page (
  id              uuid primary key default uuidv7(),
  workspace_id    uuid not null references app.workspace (id),
  parent_page_id  uuid,
  title           text not null default '',
  icon            text,
  cover_blob_id   uuid,
  cover_preset    text check (cover_preset ~ '^[a-z0-9-]{1,40}$'), -- built-in cover from the design system
  layout          text not null default 'doc' check (layout in ('doc', 'tiles')),
  is_template     boolean not null default false,
  sort_key        text collate "C" not null,
  version         integer not null default 1,
  created_by      uuid references app.user_account (id),
  updated_by      uuid references app.user_account (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  last_edited_at  timestamptz,               -- last change to the page or any of its blocks (byline, page menu)
  last_edited_by  uuid references app.user_account (id),
  deleted_at      timestamptz,
  deleted_by      uuid references app.user_account (id),
  unique (workspace_id, id),
  check (parent_page_id is distinct from id),
  check (cover_blob_id is null or cover_preset is null),
  check (deleted_by is null or deleted_at is not null),
  -- parent must live in the same workspace; moving a page moves its subtree.
  -- Deleting a parent for good leaves its children (at the top level); the purge job deletes subtrees explicitly.
  foreign key (workspace_id, parent_page_id) references app.page (workspace_id, id)
    on update cascade on delete set null (parent_page_id),
  -- deferrable: a cross-workspace move updates the page and its cover blob in two statements,
  -- so the move use case runs "set constraints app.page_cover_blob_fk deferred" first.
  constraint page_cover_blob_fk foreign key (workspace_id, cover_blob_id) references app.blob (workspace_id, id)
    on delete set null (cover_blob_id) deferrable initially immediate
);
create index page_tree_idx on app.page (workspace_id, parent_page_id, sort_key) where deleted_at is null;
create index page_title_trgm_idx on app.page using gin (app.immutable_unaccent(lower(title)) gin_trgm_ops);

create table app.block (
  id               uuid primary key default uuidv7(), -- normally generated by the client
  workspace_id     uuid not null,                     -- denormalised for scoping/search; kept in sync by FK cascade
  page_id          uuid not null,
  parent_block_id  uuid,                              -- nesting = indentation, toggles, tile children
  type             text not null check (type in (
                     'paragraph', 'heading', 'bulleted_list_item', 'numbered_list_item', 'todo',
                     'toggle_list_item', 'quote', 'callout', 'divider', 'code', 'table', 'image',
                     'file', 'bookmark', 'toc', 'equation', 'mermaid', 'widget', 'tile', 'task',
                     'page_link')),
  props            jsonb not null default '{}' check (jsonb_typeof(props) = 'object'), -- per-type Zod schema
  content          jsonb check (content is null or jsonb_typeof(content) in ('array', 'object')), -- inline rich text / table cells
  plain_text       text not null default '',          -- derived by the app: search + backlinks
  search_vector    tsvector generated always as
                     (to_tsvector('simple', app.immutable_unaccent(plain_text))) stored,
  sort_key         text collate "C" not null,
  version          integer not null default 1,
  created_by       uuid references app.user_account (id),
  updated_by       uuid references app.user_account (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  deleted_by       uuid references app.user_account (id),
  unique (page_id, id),
  check (parent_block_id is distinct from id),
  check (deleted_by is null or deleted_at is not null),
  foreign key (workspace_id, page_id) references app.page (workspace_id, id)
    on update cascade on delete cascade,
  foreign key (page_id, parent_block_id) references app.block (page_id, id) -- parent in the same page
    on delete cascade
);
create index block_children_idx on app.block (page_id, parent_block_id, sort_key) where deleted_at is null;
create index block_search_idx on app.block using gin (search_vector);
create index block_workspace_idx on app.block (workspace_id) where deleted_at is null;

create table app.block_conflict ( -- a losing save kept for its author only (M10 B, M24); not audited
  id            uuid primary key default uuidv7(),
  block_id      uuid not null references app.block (id) on delete cascade,
  user_id       uuid not null references app.user_account (id) on delete cascade,
  base_version  integer not null,          -- the block version the losing save was based on
  props         jsonb not null default '{}' check (jsonb_typeof(props) = 'object'),
  content       jsonb,
  created_at    timestamptz not null default now(),
  resolved_at   timestamptz,
  resolution    text check (resolution in ('mine', 'theirs', 'block_deleted')),
  check ((resolved_at is null) = (resolution is null))
);
create unique index block_conflict_open_uq on app.block_conflict (block_id, user_id) where resolved_at is null;
create index block_conflict_resolved_idx on app.block_conflict (resolved_at) where resolved_at is not null; -- 30-day cleanup

create table app.page_reference ( -- derived from [[links]] and page_link blocks; powers backlinks
  from_block_id  uuid not null references app.block (id) on delete cascade,
  to_page_id     uuid not null references app.page (id) on delete cascade,
  primary key (from_block_id, to_page_id)
);
create index page_reference_to_idx on app.page_reference (to_page_id);

create table app.page_visit ( -- "recently opened" (search with nothing typed); per user; not audited
  user_id         uuid not null references app.user_account (id) on delete cascade,
  page_id         uuid not null references app.page (id) on delete cascade,
  last_opened_at  timestamptz not null default now(),
  primary key (user_id, page_id)
);
create index page_visit_recent_idx on app.page_visit (user_id, last_opened_at desc);

-- ─────────────────────────────────────────────────────────────── tasks (chores)
create table app.task (
  id             uuid primary key default uuidv7(),
  workspace_id   uuid not null references app.workspace (id),
  title          text not null check (length(title) between 1 and 500),
  notes          jsonb,
  status         text not null default 'todo' check (status in ('todo', 'in_progress', 'done', 'cancelled')),
  priority       smallint not null default 0 check (priority between 0 and 3), -- 0 none … 3 high
  assignment     text not null default 'assignee' check (assignment in ('assignee', 'anyone')),
  assignee_id    uuid,
  due_date       date,           -- all-day due
  due_at         timestamptz,    -- timed due
  timezone       text,           -- IANA zone the timed due was set in
  remind_at      timestamptz,    -- next concrete reminder (worker schedules the push)
  reminder_rule  jsonb,          -- recomputes remind_at when a recurring task rolls forward
  block_id       uuid unique references app.block (id) on delete set null, -- the 'task' block embedding it
  sort_key       text collate "C" not null,
  completed_at   timestamptz,
  completed_by   uuid references app.user_account (id),
  version        integer not null default 1,
  created_by     uuid references app.user_account (id),
  updated_by     uuid references app.user_account (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  deleted_by     uuid references app.user_account (id),
  check (deleted_by is null or deleted_at is not null),
  check (not (due_date is not null and due_at is not null)),
  check (due_at is null or timezone is not null),
  check (assignment = 'assignee' or assignee_id is null),        -- "either of us" has no assignee
  check ((status = 'done') = (completed_at is not null)),
  -- assignee must be a member of the task's workspace
  foreign key (workspace_id, assignee_id) references app.workspace_member (workspace_id, user_id)
    on delete set null (assignee_id)
);
create index task_board_idx on app.task (workspace_id, status, sort_key) where deleted_at is null;
create index task_assignee_due_idx on app.task (assignee_id, due_date, due_at) where deleted_at is null;
create index task_remind_idx on app.task (remind_at) where remind_at is not null and deleted_at is null;

create table app.task_recurrence (
  task_id         uuid primary key references app.task (id) on delete cascade,
  mode            text not null check (mode in ('schedule', 'after_completion')),
  rrule           text,              -- RFC 5545, e.g. FREQ=WEEKLY;BYDAY=SA   (mode = schedule)
  interval_value  integer check (interval_value > 0),                    -- (mode = after_completion)
  interval_unit   text check (interval_unit in ('day', 'week', 'month')),
  timezone        text not null,     -- zone used to expand the rule
  rotate          boolean not null default false,
  ends_on         date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (
    (mode = 'schedule' and rrule is not null and interval_value is null and interval_unit is null)
    or (mode = 'after_completion' and rrule is null and interval_value is not null and interval_unit is not null)
  )
);

create table app.task_rotation_member (
  task_id   uuid not null references app.task_recurrence (task_id) on delete cascade,
  position  smallint not null check (position >= 0),
  user_id   uuid not null references app.user_account (id),
  primary key (task_id, position),
  unique (task_id, user_id)
);

create table app.task_completion ( -- one row per completed occurrence (recurring tasks roll forward)
  id                   uuid primary key default uuidv7(),
  task_id              uuid not null references app.task (id) on delete cascade,
  occurrence_due_date  date,
  occurrence_due_at    timestamptz,
  assignee_id          uuid references app.user_account (id),
  completed_by         uuid not null references app.user_account (id),
  completed_at         timestamptz not null default now()
);
create index task_completion_task_idx on app.task_completion (task_id, completed_at desc);

-- ─────────────────────────────────────────────────────────────── calendar
create table app.calendar_account (
  id                uuid primary key default uuidv7(),
  user_id           uuid not null references app.user_account (id) on delete cascade,
  provider          text not null check (provider in ('google', 'icloud')),
  external_account  text not null,      -- e.g. the Google/Apple account email
  credentials       bytea not null,     -- AES-256-GCM ciphertext (refresh token / app-specific password); never audited or logged
  status            text not null default 'active' check (status in ('active', 'error', 'revoked')),
  last_error        text,
  last_synced_at    timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (user_id, provider, external_account)
);

create table app.calendar (
  id            uuid primary key default uuidv7(),
  account_id    uuid references app.calendar_account (id) on delete cascade, -- null = Nido-native
  workspace_id  uuid references app.workspace (id),                          -- native calendars live in a workspace
  owner_id      uuid not null references app.user_account (id),              -- synced: visible to owner only
  external_id   text,
  name          text not null,
  color         text not null default 'blue',
  timezone      text,
  read_only     boolean not null default false,
  is_visible    boolean not null default true,
  sync_token    text,               -- Google syncToken / CalDAV sync-token
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  check ((account_id is null) = (workspace_id is not null)),
  check ((account_id is null) = (external_id is null)),
  check (account_id is null or read_only),   -- v1: synced calendars are read-only (drop for two-way sync)
  unique (account_id, external_id)
);

create table app.event (
  id                   uuid primary key default uuidv7(),
  calendar_id          uuid not null references app.calendar (id) on delete cascade,
  external_id          text,
  ical_uid             text,
  etag                 text,
  title                text not null default '',
  description          text,
  location             text,
  all_day              boolean not null default false,
  start_at             timestamptz,
  end_at               timestamptz,
  start_date           date,
  end_date             date,           -- exclusive
  timezone             text,
  recurrence           text[],         -- iCal lines (RRULE/EXDATE/RDATE) for a recurring master
  recurring_event_id   uuid references app.event (id) on delete cascade, -- set on an overridden instance
  original_start_at    timestamptz,
  original_start_date  date,
  status               text not null default 'confirmed' check (status in ('confirmed', 'tentative', 'cancelled')),
  raw                  jsonb,          -- provider payload, for debugging the sync
  version              integer not null default 1,
  created_by           uuid references app.user_account (id),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  deleted_at           timestamptz,
  unique (calendar_id, external_id),
  check (
    (all_day and start_date is not null and end_date > start_date and start_at is null and end_at is null)
    or (not all_day and start_at is not null and end_at >= start_at and start_date is null and end_date is null)
  ),
  check (recurring_event_id is null or recurrence is null)
);
create index event_timed_idx on app.event (calendar_id, start_at, end_at) where deleted_at is null and not all_day;
create index event_allday_idx on app.event (calendar_id, start_date, end_date) where deleted_at is null and all_day;
create index event_recurring_idx on app.event (calendar_id) where recurrence is not null and deleted_at is null;

-- ─────────────────────────────────────────────────────────────── widgets
-- Widget configuration lives in block.props (type = 'widget'); per-user time series live here.
create table app.habit (
  id            uuid primary key default uuidv7(),
  workspace_id  uuid not null references app.workspace (id),
  block_id      uuid not null references app.block (id) on delete cascade,
  name          text not null check (length(name) between 1 and 120),
  period        text not null default 'day' check (period in ('day', 'week')),
  target        smallint not null default 1 check (target > 0),
  sort_key      text collate "C" not null,
  created_by    uuid references app.user_account (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

create table app.habit_checkin (
  habit_id    uuid not null references app.habit (id) on delete cascade,
  user_id     uuid not null references app.user_account (id),
  day         date not null,          -- calendar day in the user's time zone
  count       smallint not null default 1 check (count > 0),
  created_at  timestamptz not null default now(),
  primary key (habit_id, user_id, day)
);

create table app.hydration_log (
  id         uuid primary key default uuidv7(),
  user_id    uuid not null references app.user_account (id) on delete cascade,
  amount_ml  integer not null check (amount_ml between 1 and 5000),
  logged_at  timestamptz not null default now()
);
create index hydration_log_user_idx on app.hydration_log (user_id, logged_at desc);

create table app.pomodoro_session (
  id               uuid primary key default uuidv7(),
  user_id          uuid not null references app.user_account (id) on delete cascade,
  block_id         uuid references app.block (id) on delete set null,
  kind             text not null check (kind in ('focus', 'short_break', 'long_break')),
  planned_minutes  smallint not null check (planned_minutes between 1 and 180),
  started_at       timestamptz not null,
  ended_at         timestamptz,
  completed        boolean not null default false,
  check (ended_at is null or ended_at >= started_at)
);
create index pomodoro_session_user_idx on app.pomodoro_session (user_id, started_at desc);

create table app.quote (
  id            uuid primary key default uuidv7(),
  workspace_id  uuid not null references app.workspace (id),
  text          text not null check (length(text) between 1 and 1000),
  author        text,
  created_by    uuid references app.user_account (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

-- ─────────────────────────────────────────────────────────────── notifications
create table app.push_subscription (
  id               uuid primary key default uuidv7(),
  user_id          uuid not null references app.user_account (id) on delete cascade,
  endpoint         text not null unique,
  p256dh           text not null,
  auth_secret      text not null,
  user_agent       text,
  created_at       timestamptz not null default now(),
  last_success_at  timestamptz,
  last_failure_at  timestamptz,
  failure_count    integer not null default 0
);

-- updated_at maintenance on every app table that has the column
do $$
declare t record;
begin
  for t in
    select c.table_name from information_schema.columns c
    where c.table_schema = 'app' and c.column_name = 'updated_at'
  loop
    execute format('create trigger touch_updated_at before update on app.%I
                    for each row execute function app.touch_updated_at()', t.table_name);
  end loop;
end $$;

-- ─────────────────────────────────────────────────────────────── audit
create sequence audit.change_id_seq;

create table audit.change (
  id          bigint not null default nextval('audit.change_id_seq'),
  at          timestamptz not null default now(),
  table_name  text not null,
  row_pk      jsonb not null,           -- {"id": "..."} or composite {"workspace_id": "...", "user_id": "..."}
  op          char(1) not null check (op in ('I', 'U', 'D')),
  old_row     jsonb,                    -- full row before (U, D): enough to restore
  changed     jsonb,                    -- I: full new row · U: only changed columns (new values)
  actor_id    uuid,                     -- SET LOCAL nido.actor_id
  request_id  text,                     -- SET LOCAL nido.request_id → joins telemetry.wide_event
  client      text,                     -- SET LOCAL nido.client: web | mcp | job | sync | smoke (null = manual SQL)
  page_id     uuid,                     -- the page this row belongs to (pages: itself; blocks: their page) → page history
  txid        xid8 not null default pg_current_xact_id(), -- groups one user action (undo unit)
  primary key (id, at)
) partition by range (at);
create index change_row_idx on audit.change (table_name, row_pk, at);
create index change_txid_idx on audit.change (txid);
create index change_request_idx on audit.change (request_id) where request_id is not null;
create index change_actor_idx on audit.change (actor_id, at);
create index change_client_idx on audit.change (client, at) where client is not null;
create index change_page_idx on audit.change (page_id, at) where page_id is not null;
create table audit.change_default partition of audit.change default; -- safety net; maintenance job alerts if non-empty

-- One trigger function for every audited table. TG_ARGV = primary-key column names.
create function audit.capture() returns trigger
  language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  redacted constant text[] := array['search_vector', 'plain_text', 'credentials', 'token_hash'];
  bookkeeping constant text[] := array['updated_at', 'last_edited_at', 'last_edited_by']; -- never a change on their own
  v_old     jsonb;
  v_new     jsonb;
  v_row     jsonb;
  v_changed jsonb;
  v_pk      jsonb := '{}';
  v_page    uuid;
  k         text;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old) - redacted; end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new) - redacted; end if;
  v_row := coalesce(v_new, v_old);

  foreach k in array tg_argv loop
    v_pk := v_pk || jsonb_build_object(k, v_row -> k);
  end loop;

  v_page := case
              when tg_table_schema = 'app' and tg_table_name = 'page' then (v_row ->> 'id')::uuid
              when v_row ? 'page_id' then (v_row ->> 'page_id')::uuid
            end;

  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(n.key, n.value), '{}')
      into v_changed
      from jsonb_each(v_new) n
     where n.key <> all (bookkeeping)
       and (v_old -> n.key) is distinct from n.value;
    if v_changed = '{}' then
      return null;               -- nothing meaningful changed: no audit row
    end if;
  elsif tg_op = 'INSERT' then
    v_changed := v_new;
  end if;

  insert into audit.change (table_name, row_pk, op, old_row, changed, actor_id, request_id, client, page_id)
  values (tg_table_schema || '.' || tg_table_name, v_pk, left(tg_op, 1), v_old, v_changed,
          nullif(current_setting('nido.actor_id', true), '')::uuid,
          nullif(current_setting('nido.request_id', true), ''),
          nullif(current_setting('nido.client', true), ''),
          v_page);
  return null;
end $$;

create function audit.ensure_partitions(months_ahead integer default 3) returns void
  language plpgsql as $$
declare
  m date;
  part text;
begin
  for i in 0..months_ahead loop
    m := (date_trunc('month', now() at time zone 'UTC') + make_interval(months => i))::date;
    part := format('change_%s', to_char(m, 'YYYY_MM'));
    if to_regclass('audit.' || part) is null then
      execute format(
        'create table audit.%I partition of audit.change for values from (%L) to (%L)',
        part, m::text || ' 00:00+00', (m + interval '1 month')::date::text || ' 00:00+00');
    end if;
  end loop;
end $$;

-- Attach audit triggers. Synced calendar data (app.event) can be skipped by the sync worker
-- with SET LOCAL nido.audit = 'off'; no other table honours that flag.
do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('user_account', array['id']), ('workspace', array['id']),
      ('workspace_member', array['workspace_id', 'user_id']),
      ('blob', array['id']), ('page', array['id']), ('block', array['id']),
      ('task', array['id']), ('task_recurrence', array['task_id']),
      ('task_rotation_member', array['task_id', 'position']), ('task_completion', array['id']),
      ('calendar_account', array['id']), ('calendar', array['id']),
      ('habit', array['id']), ('habit_checkin', array['habit_id', 'user_id', 'day']),
      ('hydration_log', array['id']), ('pomodoro_session', array['id']), ('quote', array['id'])
    ) as x(tbl, pk)
  loop
    execute format('create trigger audit after insert or update or delete on app.%I
                    for each row execute function audit.capture(%s)',
                   t.tbl, (select string_agg(quote_literal(c), ', ') from unnest(t.pk) c));
  end loop;
end $$;

create trigger audit after insert or update or delete on app.event
  for each row
  when (coalesce(current_setting('nido.audit', true), 'on') <> 'off')
  execute function audit.capture('id');

-- ─────────────────────────────────────────────────────────────── telemetry (wide events)
create table telemetry.wide_event (
  ts             timestamptz not null,
  service        text not null,                 -- nido-server | nido-worker | nido-web
  kind           text not null check (kind in ('http', 'job', 'sync', 'client', 'mcp')),
  name           text not null,                 -- route template or job name
  request_id     text,
  user_id        uuid,
  workspace_id   uuid,
  outcome        text not null check (outcome in ('ok', 'error')),
  status_code    integer,
  duration_ms    integer,
  error_type     text,
  error_message  text,
  attrs          jsonb not null default '{}'    -- the full wide event (incl. error cause chain)
) partition by range (ts);
create index wide_event_ts_idx on telemetry.wide_event (ts);
create index wide_event_request_idx on telemetry.wide_event (request_id);
create index wide_event_user_idx on telemetry.wide_event (user_id, ts);
create index wide_event_errors_idx on telemetry.wide_event (ts) where outcome = 'error';

create function telemetry.ensure_partitions(days_ahead integer default 3) returns void
  language plpgsql as $$
declare
  d date;
  part text;
begin
  for i in 0..days_ahead loop
    d := (now() at time zone 'UTC')::date + i;
    part := format('wide_event_%s', to_char(d, 'YYYY_MM_DD'));
    if to_regclass('telemetry.' || part) is null then
      execute format(
        'create table telemetry.%I partition of telemetry.wide_event for values from (%L) to (%L)',
        part, d::text || ' 00:00+00', (d + 1)::text || ' 00:00+00');
    end if;
  end loop;
end $$;

create function telemetry.drop_partitions_older_than(keep interval default interval '30 days')
  returns integer language plpgsql as $$
declare
  p record;
  dropped integer := 0;
begin
  for p in
    select c.relname from pg_inherits i
    join pg_class c on c.oid = i.inhrelid
    join pg_class parent on parent.oid = i.inhparent
    join pg_namespace n on n.oid = parent.relnamespace
    where n.nspname = 'telemetry' and parent.relname = 'wide_event'
      and c.relname ~ '^wide_event_\d{4}_\d{2}_\d{2}$'
      and to_date(substring(c.relname from '\d{4}_\d{2}_\d{2}$'), 'YYYY_MM_DD')
          < ((now() - keep) at time zone 'UTC')::date
  loop
    execute format('drop table telemetry.%I', p.relname);
    dropped := dropped + 1;
  end loop;
  return dropped;
end $$;

-- What you asked for as "application_log": a view over error wide events.
create view telemetry.application_log as
select ts, service, kind, name, request_id, user_id, workspace_id, status_code,
       error_type, error_message,
       attrs -> 'error' -> 'causes' as error_causes,   -- inner → outer exceptions
       attrs ->> 'page.id'  as page_id,
       attrs ->> 'block.id' as block_id,
       attrs ->> 'task.id'  as task_id,
       attrs
  from telemetry.wide_event
 where outcome = 'error';

select audit.ensure_partitions(3);
select telemetry.ensure_partitions(3);

-- ─────────────────────────────────────────────────────────────── roles & grants
-- Roles are created by infra (passwords in SOPS). Migrations run as the owner role.
--   nido_app      runtime (server + worker)
--   nido_readonly WhoDB / ad-hoc analysis
grant usage on schema app, telemetry, audit to nido_app;
grant select, insert, update, delete on all tables in schema app to nido_app;
grant select, insert on telemetry.wide_event to nido_app;
grant select on audit.change to nido_app;          -- read for history/undo; writes only via trigger
grant usage on schema app, telemetry, audit to nido_readonly;
grant select on all tables in schema app, telemetry, audit to nido_readonly;
revoke select on app.session, app.api_token, app.calendar_account from nido_readonly;
alter default privileges in schema app grant select, insert, update, delete on tables to nido_app;
alter default privileges in schema app grant select on tables to nido_readonly;

-- migrate:down
-- Reverts 0001 completely (only meant for an empty or throwaway database).
drop schema telemetry cascade;
drop schema audit cascade;
drop schema app cascade;
drop extension if exists unaccent;
drop extension if exists pg_trgm;
