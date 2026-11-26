-- Schema tests. Each block raises on failure; the run must end with "ALL TESTS PASSED".
\set ON_ERROR_STOP on
set client_min_messages = warning;

create schema t;
grant usage on schema t to public;
create function t.expect_error(stmt text, expected_state text) returns void language plpgsql as $$
begin
  execute stmt;
  raise exception 'expected % but statement succeeded: %', expected_state, stmt;
exception when others then
  if sqlstate <> expected_state then
    raise exception 'expected % got % (%) for: %', expected_state, sqlstate, sqlerrm, stmt;
  end if;
end $$;
create function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAILED: %', msg; end if; end $$;

-- fixtures ------------------------------------------------------------------
insert into app.user_account (id, oidc_subject, email, display_name) values
  ('00000000-0000-7000-8000-000000000001', 'sub-n', 'nico@example.com', 'Nicolás'),
  ('00000000-0000-7000-8000-000000000002', 'sub-w', 'camila@example.com', 'Camila'),
  ('00000000-0000-7000-8000-000000000003', 'sub-x', 'other@example.com', 'Outsider');
insert into app.workspace (id, name, kind, owner_id) values
  ('00000000-0000-7000-8000-0000000000a1', 'Home', 'shared', null),
  ('00000000-0000-7000-8000-0000000000a2', 'Personal', 'personal', '00000000-0000-7000-8000-000000000001');
insert into app.workspace_member values
  ('00000000-0000-7000-8000-0000000000a1', '00000000-0000-7000-8000-000000000001', 'owner', now()),
  ('00000000-0000-7000-8000-0000000000a1', '00000000-0000-7000-8000-000000000002', 'editor', now()),
  ('00000000-0000-7000-8000-0000000000a2', '00000000-0000-7000-8000-000000000001', 'owner', now());

-- T1 identity constraints ---------------------------------------------------
select t.expect_error($$insert into app.user_account (oidc_subject, email, display_name) values ('s4','NICO@example.com','dup')$$, '23505');
select t.expect_error($$insert into app.workspace (name, kind) values ('x','personal')$$, '23514');
select t.expect_error($$insert into app.workspace (name, kind, owner_id) values ('p2','personal','00000000-0000-7000-8000-000000000001')$$, '23505');

-- T2 audit captures inserts with actor + request id, as the app role ------------
begin;
set local role nido_app;
set local nido.actor_id = '00000000-0000-7000-8000-000000000001';
set local nido.request_id = 'req-1';
set local nido.client = 'web';
insert into app.page (id, workspace_id, title, sort_key, created_by) values
  ('00000000-0000-7000-8000-0000000000b1', '00000000-0000-7000-8000-0000000000a1', 'Recetas', 'a0', '00000000-0000-7000-8000-000000000001');
insert into app.block (id, workspace_id, page_id, type, content, plain_text, sort_key) values
  ('00000000-0000-7000-8000-0000000000c1', '00000000-0000-7000-8000-0000000000a1', '00000000-0000-7000-8000-0000000000b1', 'heading', '[{"type":"text","text":"Canción de cuna"}]', 'Canción de cuna', 'a0'),
  ('00000000-0000-7000-8000-0000000000c2', '00000000-0000-7000-8000-0000000000a1', '00000000-0000-7000-8000-0000000000b1', 'bulleted_list_item', '[]', 'item', 'a1');
insert into app.block (id, workspace_id, page_id, parent_block_id, type, plain_text, sort_key) values
  ('00000000-0000-7000-8000-0000000000c3', '00000000-0000-7000-8000-0000000000a1', '00000000-0000-7000-8000-0000000000b1', '00000000-0000-7000-8000-0000000000c2', 'bulleted_list_item', 'nested', 'a0');
commit;
select t.ok((select count(*) = 4 from audit.change where request_id = 'req-1' and op = 'I'
             and actor_id = '00000000-0000-7000-8000-000000000001'), 'T2 four insert audit rows with actor');
select t.ok((select count(distinct txid) = 1 from audit.change where request_id = 'req-1'), 'T2 one txid per request');
select t.ok((select bool_and(client = 'web') from audit.change where request_id = 'req-1'), 'T2 client recorded');
select t.ok((select not (changed ? 'search_vector') and not (changed ? 'plain_text')
               from audit.change where row_pk = '{"id":"00000000-0000-7000-8000-0000000000c1"}'), 'T2 derived columns redacted');

-- T3 update stores only changed columns; no-op update writes nothing -------------
begin;
set local role nido_app;
set local nido.request_id = 'req-2';
update app.block set content = '[{"type":"text","text":"Nana"}]', plain_text = 'Nana', version = version + 1
 where id = '00000000-0000-7000-8000-0000000000c1' and version = 1;
update app.block set sort_key = sort_key where id = '00000000-0000-7000-8000-0000000000c2';
commit;
select t.ok((select count(*) = 1 from audit.change where request_id = 'req-2'), 'T3 exactly one audit row (no-op skipped)');
select t.ok((select changed ?& array['content','version'] and not (changed ? 'title') and not (changed ? 'updated_at')
               and old_row -> 'content' -> 0 ->> 'text' = 'Canción de cuna'
               from audit.change where request_id = 'req-2'), 'T3 diff + old row kept');

-- T4 delete captured with full old row ------------------------------------------
begin;
set local nido.request_id = 'req-3';
delete from app.block where id = '00000000-0000-7000-8000-0000000000c3';
commit;
select t.ok((select op = 'D' and old_row ->> 'plain_text' is null and old_row ->> 'type' = 'bulleted_list_item'
               from audit.change where request_id = 'req-3'), 'T4 delete audited');

-- T5 app role cannot tamper with audit ----------------------------------------
set role nido_app;
select t.expect_error($$delete from audit.change$$, '42501');
select t.expect_error($$update audit.change set actor_id = null$$, '42501');
select t.expect_error($$insert into audit.change (table_name,row_pk,op) values ('x','{}','I')$$, '42501');
reset role;

-- T6 tree integrity ----------------------------------------------------------------
insert into app.page (id, workspace_id, title, sort_key) values
  ('00000000-0000-7000-8000-0000000000b2', '00000000-0000-7000-8000-0000000000a1', 'Otra', 'a1');
-- parent block must be on the same page
select t.expect_error($$insert into app.block (workspace_id, page_id, parent_block_id, type, sort_key)
  values ('00000000-0000-7000-8000-0000000000a1','00000000-0000-7000-8000-0000000000b2','00000000-0000-7000-8000-0000000000c2','paragraph','a0')$$, '23503');
-- block workspace must match its page
select t.expect_error($$insert into app.block (workspace_id, page_id, type, sort_key)
  values ('00000000-0000-7000-8000-0000000000a2','00000000-0000-7000-8000-0000000000b2','paragraph','a0')$$, '23503');
-- parent page must be in the same workspace
select t.expect_error($$insert into app.page (workspace_id, parent_page_id, sort_key)
  values ('00000000-0000-7000-8000-0000000000a2','00000000-0000-7000-8000-0000000000b1','a0')$$, '23503');
-- unknown block type
select t.expect_error($$insert into app.block (workspace_id, page_id, type, sort_key)
  values ('00000000-0000-7000-8000-0000000000a1','00000000-0000-7000-8000-0000000000b2','video','a0')$$, '23514');

-- T7 moving a page subtree to another workspace cascades to child pages and blocks
insert into app.page (id, workspace_id, parent_page_id, title, sort_key) values
  ('00000000-0000-7000-8000-0000000000b3', '00000000-0000-7000-8000-0000000000a1', '00000000-0000-7000-8000-0000000000b1', 'Child', 'a0');
update app.page set workspace_id = '00000000-0000-7000-8000-0000000000a2' where id = '00000000-0000-7000-8000-0000000000b1';
select t.ok((select workspace_id = '00000000-0000-7000-8000-0000000000a2' from app.page where id = '00000000-0000-7000-8000-0000000000b3'), 'T7 child page moved');
select t.ok((select bool_and(workspace_id = '00000000-0000-7000-8000-0000000000a2') from app.block where page_id = '00000000-0000-7000-8000-0000000000b1'), 'T7 blocks moved');
update app.page set workspace_id = '00000000-0000-7000-8000-0000000000a1' where id = '00000000-0000-7000-8000-0000000000b1';

-- T8 sort keys compare byte-wise regardless of database collation -----------------
select t.ok((select array_agg(k order by k) = array['A','Z','a','a0','b']::text[]
               from (select (unnest(array['b','a0','Z','a','A']) collate "C") as k) s), 'T8 C collation ordering');
select t.ok((select array_agg(sort_key order by sort_key) = array['a0','a1']::text[]
               from app.block where page_id = '00000000-0000-7000-8000-0000000000b1' and parent_block_id is null), 'T8 block ordering');

-- T9 accent-insensitive search (ES/EN) -----------------------------------------
update app.block set plain_text = 'Canción de cuna' where id = '00000000-0000-7000-8000-0000000000c1';
select t.ok((select count(*) = 1 from app.block
               where search_vector @@ plainto_tsquery('simple', app.immutable_unaccent('cancion'))), 'T9 cancion finds Canción');
select t.ok((select count(*) = 1 from app.page
               where app.immutable_unaccent(lower(title)) % app.immutable_unaccent(lower('recetas'))), 'T9 trigram page title');

-- T10 task rules ---------------------------------------------------------------------
insert into app.task (workspace_id, title, sort_key, assignee_id, due_date) values
  ('00000000-0000-7000-8000-0000000000a1', 'Sacar la basura', 'a0', '00000000-0000-7000-8000-000000000002', current_date);
select t.expect_error($$insert into app.task (workspace_id, title, sort_key, due_date, due_at, timezone)
  values ('00000000-0000-7000-8000-0000000000a1','x','a1',current_date,now(),'UTC')$$, '23514');
select t.expect_error($$insert into app.task (workspace_id, title, sort_key, assignment, assignee_id)
  values ('00000000-0000-7000-8000-0000000000a1','x','a1','anyone','00000000-0000-7000-8000-000000000001')$$, '23514');
select t.expect_error($$insert into app.task (workspace_id, title, sort_key, assignee_id)
  values ('00000000-0000-7000-8000-0000000000a1','x','a1','00000000-0000-7000-8000-000000000003')$$, '23503');
select t.expect_error($$insert into app.task (workspace_id, title, sort_key, status)
  values ('00000000-0000-7000-8000-0000000000a1','x','a1','done')$$, '23514');
insert into app.task (id, workspace_id, title, sort_key) values
  ('00000000-0000-7000-8000-0000000000d1', '00000000-0000-7000-8000-0000000000a1', 'Cambiar sábanas', 'a2');
insert into app.task_recurrence (task_id, mode, interval_value, interval_unit, timezone, rotate)
  values ('00000000-0000-7000-8000-0000000000d1', 'after_completion', 7, 'day', 'America/Bogota', true);
select t.expect_error($$insert into app.task_recurrence (task_id, mode, timezone)
  values ((select id from app.task where title = 'Sacar la basura'), 'schedule', 'UTC')$$, '23514');
insert into app.task_rotation_member values
  ('00000000-0000-7000-8000-0000000000d1', 0, '00000000-0000-7000-8000-000000000001'),
  ('00000000-0000-7000-8000-0000000000d1', 1, '00000000-0000-7000-8000-000000000002');
select t.ok((select count(*) = 1 from audit.change where table_name = 'app.task_rotation_member'
              and row_pk = '{"task_id":"00000000-0000-7000-8000-0000000000d1","position":1}'), 'T10 composite pk audited');

-- T11 calendar rules + sync worker can skip audit for app.event -------------------
insert into app.calendar_account (id, user_id, provider, external_account, credentials) values
  ('00000000-0000-7000-8000-0000000000e1', '00000000-0000-7000-8000-000000000002', 'icloud', 'wife@icloud.com', '\xdeadbeef');
select t.ok((select not (changed ? 'credentials') from audit.change where table_name = 'app.calendar_account'), 'T11 credentials redacted');
insert into app.calendar (id, account_id, owner_id, external_id, name, read_only) values
  ('00000000-0000-7000-8000-0000000000e2', '00000000-0000-7000-8000-0000000000e1', '00000000-0000-7000-8000-000000000002', 'home', 'Casa', true);
select t.expect_error($$insert into app.calendar (account_id, owner_id, external_id, name)
  values ('00000000-0000-7000-8000-0000000000e1','00000000-0000-7000-8000-000000000002','work','Work')$$, '23514'); -- synced must be read-only
select t.expect_error($$insert into app.calendar (owner_id, name)
  values ('00000000-0000-7000-8000-000000000001','Native without workspace')$$, '23514');
begin;
set local nido.audit = 'off';
insert into app.event (calendar_id, external_id, title, start_at, end_at) values
  ('00000000-0000-7000-8000-0000000000e2', 'ev1', 'Cita', now(), now() + interval '1 hour');
commit;
select t.ok((select count(*) = 0 from audit.change where table_name = 'app.event'), 'T11 synced events not audited');
begin;
set local nido.audit = 'off';  -- ignored by every other table
insert into app.quote (workspace_id, text) values ('00000000-0000-7000-8000-0000000000a1', 'Poco a poco se anda lejos');
commit;
select t.ok((select count(*) = 1 from audit.change where table_name = 'app.quote'), 'T11 flag only honoured by app.event');
select t.expect_error($$insert into app.event (calendar_id, title, all_day, start_date, end_date)
  values ('00000000-0000-7000-8000-0000000000e2','bad',true,current_date,current_date)$$, '23514');

-- T12 partitions + telemetry ----------------------------------------------------------
select t.ok((select count(*) = 0 from audit.change_default), 'T12 audit rows land in monthly partitions');
select t.ok(to_regclass('audit.change_' || to_char(now() + interval '3 months', 'YYYY_MM')) is not null, 'T12 future audit partitions');
create table telemetry.wide_event_2000_01_01 partition of telemetry.wide_event
  for values from ('2000-01-01 00:00+00') to ('2000-01-02 00:00+00');
set role nido_app;
insert into telemetry.wide_event (ts, service, kind, name, request_id, user_id, outcome, status_code, duration_ms, error_type, error_message, attrs)
values (now(), 'nido-server', 'http', 'POST /api/pages/:id/ops', 'req-9', '00000000-0000-7000-8000-000000000001', 'error', 409, 38,
        'VersionConflict', 'block changed', '{"page.id":"00000000-0000-7000-8000-0000000000b1","error":{"causes":[{"type":"VersionConflict"},{"type":"OpsRejected"}]}}');
reset role;
select t.ok((select page_id = '00000000-0000-7000-8000-0000000000b1' and jsonb_array_length(error_causes) = 2
               from telemetry.application_log where request_id = 'req-9'), 'T12 application_log view');
select t.ok(telemetry.drop_partitions_older_than('30 days') = 1, 'T12 old telemetry partition dropped');
select t.ok(to_regclass('telemetry.wide_event_2000_01_01') is null, 'T12 partition gone');

-- T13 readonly role cannot read secrets -----------------------------------------
set role nido_readonly;
select t.expect_error($$select * from app.session$$, '42501');
select t.ok((select count(*) > 0 from app.page), 'T13 readonly reads content');
reset role;

-- T14 MCP readiness: agent changes are attributable and groupable for undo ----------
insert into app.api_token (token_hash, user_id, name, client, scopes, expires_at) values
  (sha256('tok-mcp'), '00000000-0000-7000-8000-000000000001', 'Claude', 'mcp', '{pages:read,tasks:write}', now() + interval '90 days');
select t.expect_error($$insert into app.api_token (token_hash, user_id, name, client, expires_at)
  values (sha256('tok-x'), '00000000-0000-7000-8000-000000000001', 'x', 'browser', now())$$, '23514');
begin;
set local role nido_app;
set local nido.actor_id = '00000000-0000-7000-8000-000000000001';
set local nido.request_id = 'req-mcp-1';
set local nido.client = 'mcp';
insert into app.block (id, workspace_id, page_id, type, plain_text, sort_key) values
  ('00000000-0000-7000-8000-0000000000f1', '00000000-0000-7000-8000-0000000000a1', '00000000-0000-7000-8000-0000000000b1', 'todo', 'Comprar leche', 'a2');
insert into app.task (id, workspace_id, title, sort_key, assignment) values
  ('00000000-0000-7000-8000-0000000000f2', '00000000-0000-7000-8000-0000000000a1', 'Regar las plantas', 'a3', 'anyone');
commit;
select t.ok((select count(*) = 2 and count(distinct txid) = 1 from audit.change where client = 'mcp'),
            'T14 everything the agent did is one undoable txid');
select t.ok((select count(*) = 0 from audit.change where client is null and request_id = 'req-mcp-1'), 'T14 no unattributed rows');
set role nido_app;
insert into telemetry.wide_event (ts, service, kind, name, outcome, attrs)
values (now(), 'nido-server', 'mcp', 'tool:append_blocks', 'ok', '{"mcp.client":"claude"}');
reset role;
select t.ok((select count(*) = 1 from telemetry.wide_event where kind = 'mcp'), 'T14 mcp wide events accepted');

-- T15 Round 1 design answers: covers (M18), trash attribution (M14), image variants (M17), recent pages (M8)
insert into app.blob (id, workspace_id, sha256, byte_size, mime_type, storage_key, width, height) values
  ('00000000-0000-7000-8000-000000000101', '00000000-0000-7000-8000-0000000000a1', sha256('photo'), 2400000, 'image/heic',
   'ws/a1/photo', 4032, 3024);
select t.expect_error($$update app.page set cover_blob_id = '00000000-0000-7000-8000-000000000101', cover_preset = 'clay-1'
  where id = '00000000-0000-7000-8000-0000000000b1'$$, '23514');      -- upload or preset, not both
select t.expect_error($$update app.page set cover_preset = 'Clay 1!' where id = '00000000-0000-7000-8000-0000000000b1'$$, '23514');
update app.page set cover_preset = 'clay-1' where id = '00000000-0000-7000-8000-0000000000b1';
select t.expect_error($$update app.page set deleted_by = '00000000-0000-7000-8000-000000000001'
  where id = '00000000-0000-7000-8000-0000000000b2'$$, '23514');      -- deleted_by only with deleted_at
update app.page set deleted_at = now(), deleted_by = '00000000-0000-7000-8000-000000000002'
  where id = '00000000-0000-7000-8000-0000000000b2';
select t.ok((select deleted_by = '00000000-0000-7000-8000-000000000002' from app.page
              where id = '00000000-0000-7000-8000-0000000000b2'), 'T15 trash names who deleted');
select t.expect_error($$update app.task set deleted_by = '00000000-0000-7000-8000-000000000001'
  where id = '00000000-0000-7000-8000-0000000000d1'$$, '23514');
insert into app.blob_variant (blob_id, kind, storage_key, mime_type, byte_size, width, height) values
  ('00000000-0000-7000-8000-000000000101', 'display', 'ws/a1/photo.display.webp', 'image/webp', 380000, 2560, 1920),
  ('00000000-0000-7000-8000-000000000101', 'thumb', 'ws/a1/photo.thumb.webp', 'image/webp', 21000, 400, 300);
select t.expect_error($$insert into app.blob_variant (blob_id, kind, storage_key, mime_type, byte_size, width, height)
  values ('00000000-0000-7000-8000-000000000101','display','x','image/webp',1,1,1)$$, '23505'); -- one per kind
insert into app.page_visit (user_id, page_id, last_opened_at) values
  ('00000000-0000-7000-8000-000000000001', '00000000-0000-7000-8000-0000000000b1', now() - interval '1 hour'),
  ('00000000-0000-7000-8000-000000000001', '00000000-0000-7000-8000-0000000000b3', now() - interval '2 hours');
insert into app.page_visit (user_id, page_id) values ('00000000-0000-7000-8000-000000000001', '00000000-0000-7000-8000-0000000000b3')
  on conflict (user_id, page_id) do update set last_opened_at = excluded.last_opened_at;   -- reopening bumps it
select t.ok((select array_agg(page_id order by last_opened_at desc) =
               array['00000000-0000-7000-8000-0000000000b3', '00000000-0000-7000-8000-0000000000b1']::uuid[]
               from app.page_visit where user_id = '00000000-0000-7000-8000-000000000001'), 'T15 recent pages newest first');
select t.ok((select count(*) = 0 from audit.change where table_name in ('app.page_visit', 'app.blob_variant')),
            'T15 derived tables not audited');
delete from app.blob where id = '00000000-0000-7000-8000-000000000101';
select t.ok((select count(*) = 0 from app.blob_variant where blob_id = '00000000-0000-7000-8000-000000000101'),
            'T15 variants go with their blob');

-- T16 Round 1 part 2 answers: orphan restore (M23), conflict copies (M24), page history lookup (M26/M28)
insert into app.page (id, workspace_id, title, sort_key) values
  ('00000000-0000-7000-8000-000000000201', '00000000-0000-7000-8000-0000000000a1', 'Parent', 'b0');
insert into app.page (id, workspace_id, parent_page_id, title, sort_key) values
  ('00000000-0000-7000-8000-000000000202', '00000000-0000-7000-8000-0000000000a1', '00000000-0000-7000-8000-000000000201', 'Child', 'a0');
delete from app.page where id = '00000000-0000-7000-8000-000000000201';                  -- parent purged
select t.ok((select parent_page_id is null from app.page where id = '00000000-0000-7000-8000-000000000202'),
            'T16 purging a parent keeps its child, now at the top level');
insert into app.block_conflict (block_id, user_id, base_version, content) values
  ('00000000-0000-7000-8000-0000000000c1', '00000000-0000-7000-8000-000000000002', 1, '[{"type":"text","text":"Mi versión"}]');
select t.expect_error($$insert into app.block_conflict (block_id, user_id, base_version)
  values ('00000000-0000-7000-8000-0000000000c1','00000000-0000-7000-8000-000000000002',2)$$, '23505'); -- one open copy per block and person
select t.expect_error($$update app.block_conflict set resolution = 'mine'
  where block_id = '00000000-0000-7000-8000-0000000000c1'$$, '23514');                  -- resolution needs resolved_at
update app.block_conflict set resolved_at = now(), resolution = 'theirs'
  where block_id = '00000000-0000-7000-8000-0000000000c1';
insert into app.block_conflict (block_id, user_id, base_version) values
  ('00000000-0000-7000-8000-0000000000c1', '00000000-0000-7000-8000-000000000002', 2); -- a new open copy after resolving
select t.ok((select count(*) = 0 from audit.change where table_name = 'app.block_conflict'), 'T16 conflict copies not audited');
select t.ok((select count(*) filter (where table_name = 'app.page') >= 1
                and count(*) filter (where table_name = 'app.block') >= 3
                and bool_and(page_id = '00000000-0000-7000-8000-0000000000b1')
               from audit.change where page_id = '00000000-0000-7000-8000-0000000000b1'),
            'T16 page history finds the page and its blocks by page_id');
select t.ok((select count(*) = 0 from audit.change where table_name = 'app.task' and page_id is not null),
            'T16 rows outside pages carry no page_id');

-- T17 byline: last edit is tracked on the page without flooding the audit log
begin;
set local nido.request_id = 'req-edit-1';
update app.page set last_edited_at = now(), last_edited_by = '00000000-0000-7000-8000-000000000002'
 where id = '00000000-0000-7000-8000-0000000000b1';
commit;
select t.ok((select count(*) = 0 from audit.change where request_id = 'req-edit-1'), 'T17 last-edited bookkeeping alone writes no audit row');
begin;
set local nido.request_id = 'req-edit-2';
update app.page set title = 'Recetas de la casa', last_edited_at = now(), last_edited_by = '00000000-0000-7000-8000-000000000001'
 where id = '00000000-0000-7000-8000-0000000000b1';
commit;
select t.ok((select changed ? 'title' and not (changed ? 'last_edited_at') and not (changed ? 'last_edited_by')
               from audit.change where request_id = 'req-edit-2'), 'T17 a real change is audited without the bookkeeping columns');

-- T18 a page with an uploaded cover can move to another workspace (the cover check waits until commit)
insert into app.blob (id, workspace_id, sha256, byte_size, mime_type, storage_key) values
  ('00000000-0000-7000-8000-000000000301', '00000000-0000-7000-8000-0000000000a1', sha256('cover-t18'), 10, 'image/webp', 't18/cover');
insert into app.page (id, workspace_id, title, sort_key, cover_blob_id) values
  ('00000000-0000-7000-8000-000000000302', '00000000-0000-7000-8000-0000000000a1', 'Con portada', 't18', '00000000-0000-7000-8000-000000000301');
select t.expect_error($$update app.page set workspace_id = '00000000-0000-7000-8000-0000000000a2'
  where id = '00000000-0000-7000-8000-000000000302'$$, '23503');                          -- still checked at once by default
select t.expect_error($$set constraints app.page_cover_blob_fk deferred;
  update app.page set workspace_id = '00000000-0000-7000-8000-0000000000a2' where id = '00000000-0000-7000-8000-000000000302';
  set constraints app.page_cover_blob_fk immediate$$, '23503');                           -- the cover can't be left behind
begin;
set constraints app.page_cover_blob_fk deferred;
update app.page set workspace_id = '00000000-0000-7000-8000-0000000000a2' where id = '00000000-0000-7000-8000-000000000302';
update app.blob set workspace_id = '00000000-0000-7000-8000-0000000000a2' where id = '00000000-0000-7000-8000-000000000301';
commit;
select t.ok((select p.workspace_id = '00000000-0000-7000-8000-0000000000a2' and p.cover_blob_id = b.id and b.workspace_id = p.workspace_id
               from app.page p join app.blob b on b.id = p.cover_blob_id
              where p.id = '00000000-0000-7000-8000-000000000302'), 'T18 page and its cover moved together');

select 'ALL TESTS PASSED' as result;
