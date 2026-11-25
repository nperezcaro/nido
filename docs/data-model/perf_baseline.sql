-- Nido — database performance baseline (QA plan Q7)
-- Seeds about five years of heavy use (3 000 pages, 300 000 blocks, 570 000 audit rows), then times the main queries.
-- Run on an empty database after 001_schema.sql:  psql -f perf_baseline.sql
-- The seed takes about 7 minutes; the checks take seconds.
-- It prints timings; budgets are in data-model.md §10, and story N1-22 turns them into assertions.
-- First measured on Postgres 16, 2026-11-09.

-- ───────────────────────────── 1. seed
set nido.client = 'seed';
insert into app.user_account (id, oidc_subject, email, display_name) values
 ('00000000-0000-7000-8000-000000000001','n','n@example.test','Nicolás'),
 ('00000000-0000-7000-8000-000000000002','c','c@example.test','Camila');
insert into app.workspace (id,name,kind,owner_id) values
 ('00000000-0000-7000-8000-0000000000a1','Hogar','shared',null),
 ('00000000-0000-7000-8000-0000000000a2','Personal N','personal','00000000-0000-7000-8000-000000000001'),
 ('00000000-0000-7000-8000-0000000000a3','Personal C','personal','00000000-0000-7000-8000-000000000002');
insert into app.workspace_member values
 ('00000000-0000-7000-8000-0000000000a1','00000000-0000-7000-8000-000000000001','owner'),
 ('00000000-0000-7000-8000-0000000000a1','00000000-0000-7000-8000-000000000002','owner'),
 ('00000000-0000-7000-8000-0000000000a2','00000000-0000-7000-8000-000000000001','owner'),
 ('00000000-0000-7000-8000-0000000000a3','00000000-0000-7000-8000-000000000002','owner');
-- vocabulary: 8000 pseudo-words, zipf-ish use
create table public.vocab as select g as n, substr(md5(g::text),1,3 + (g % 7)) as w from generate_series(1,8000) g;
create function public.sentence(seed int, words int) returns text language sql as $$
  select string_agg(v.w, ' ') from generate_series(1, words) i
  join public.vocab v on v.n = 1 + ((abs(hashint4(seed * 31 + i)) % 8000) * (abs(hashint4(seed + i)) % 100) / 100)
$$;
-- 3000 pages: 1500 Hogar, 900 N, 600 C; ~1/3 nested one level
insert into app.page (id, workspace_id, title, sort_key, created_by, last_edited_at, last_edited_by)
select ('00000000-0000-7000-9000-' || lpad(g::text,12,'0'))::uuid,
       case when g <= 1500 then '00000000-0000-7000-8000-0000000000a1'
            when g <= 2400 then '00000000-0000-7000-8000-0000000000a2'
            else '00000000-0000-7000-8000-0000000000a3' end::uuid,
       public.sentence(g, 3), lpad(g::text, 8, '0'),
       '00000000-0000-7000-8000-000000000001', now(), '00000000-0000-7000-8000-000000000001'
from generate_series(1,3000) g;
update app.page c set parent_page_id = ('00000000-0000-7000-9000-' || lpad((substr(c.id::text,25)::int - (substr(c.id::text,25)::int % 3))::text,12,'0'))::uuid
 where substr(c.id::text,25)::int % 3 <> 0 and substr(c.id::text,25)::int not in (1,2,1501,1502,2401,2402)
   and (substr(c.id::text,25)::int - (substr(c.id::text,25)::int % 3)) not in (1500,2400);
-- blocks: page 1 = 2000 blocks, page 2 = 500, others ~100 → ~300k
insert into app.block (id, workspace_id, page_id, type, content, plain_text, sort_key, created_by)
select uuidv7(), p.workspace_id, p.id,
       (array['paragraph','paragraph','paragraph','heading','bulleted_list_item','todo','quote','code'])[1 + (b % 8)],
       jsonb_build_array(jsonb_build_object('type','text','text', s.t)), s.t, lpad(b::text, 8, '0'),
       '00000000-0000-7000-8000-000000000001'
from app.page p
cross join lateral generate_series(1, case substr(p.id::text,25)::int when 1 then 2000 when 2 then 500 else 100 end) b
cross join lateral (select public.sentence(substr(p.id::text,25)::int * 1000 + b, 8 + (b % 30)) t) s;
-- nesting: every 5th block becomes a child of the previous one
update app.block c set parent_block_id = p.id
  from app.block p where p.page_id = c.page_id and p.sort_key = lpad((c.sort_key::int - 1)::text, 8, '0')
   and c.sort_key::int % 5 = 0;
-- edit history: 2 updates per block on 100k blocks, 6000 edits on page 1
update app.block set content = content || '[{"type":"text","text":"x"}]', plain_text = plain_text || ' x', version = version + 1
 where id in (select id from app.block order by id limit 100000);
update app.block set plain_text = plain_text || ' y', version = version + 1
 where id in (select id from app.block order by id limit 100000);
update app.block set plain_text = plain_text || ' z', version = version + 1 where page_id = '00000000-0000-7000-9000-000000000001';
update app.block set plain_text = plain_text || ' w', version = version + 1 where page_id = '00000000-0000-7000-9000-000000000001';
-- links
insert into app.page_reference select b.id, ('00000000-0000-7000-9000-' || lpad((1 + abs(hashtext(b.id::text)) % 3000)::text,12,'0'))::uuid
  from app.block b where abs(hashtext(b.id::text)) % 20 = 0 on conflict do nothing;
insert into app.page_reference select b.id, '00000000-0000-7000-9000-000000000002' from app.block b where abs(hashtext(b.id::text)) % 1000 = 1 on conflict do nothing;
insert into app.page_visit select '00000000-0000-7000-8000-000000000001', id, now() - (random()*90 || ' days')::interval from app.page;
vacuum analyze;
select 'pages', count(*) from app.page union all select 'blocks', count(*) from app.block union all select 'audit rows', count(*) from audit.change;
select relname, pg_size_pretty(pg_total_relation_size(oid)) total, pg_size_pretty(pg_relation_size(oid)) heap from pg_class
 where relname in ('block','page') or relname like 'change_2026_11' order by 1;
select indexrelname, pg_size_pretty(pg_relation_size(indexrelid)) from pg_stat_user_indexes where schemaname in ('app','audit') and pg_relation_size(indexrelid) > 2000000 order by pg_relation_size(indexrelid) desc;

-- ───────────────────────────── 2. reads
\set hogar '''00000000-0000-7000-8000-0000000000a1'''
\set pn '''00000000-0000-7000-8000-0000000000a2'''
\set p1 '''00000000-0000-7000-9000-000000000001'''
\set p2 '''00000000-0000-7000-9000-000000000002'''
\set me '''00000000-0000-7000-8000-000000000001'''
\echo == Q1 sidebar tree (1500 pages)
explain (analyze, buffers, costs off, timing off, summary on) select id, parent_page_id, title, icon, sort_key from app.page where workspace_id = :hogar and deleted_at is null;
\echo == Q2 open 500-block page
explain (analyze, buffers, costs off, timing off, summary on) select id, parent_block_id, type, props, content, sort_key, version from app.block where page_id = :p2 and deleted_at is null;
\echo == Q2b open 2000-block page
explain (analyze, buffers, costs off, timing off, summary on) select id, parent_block_id, type, props, content, sort_key, version from app.block where page_id = :p1 and deleted_at is null;
\echo == Q3 search prefix, 2 workspaces, top 20 by rank
explain (analyze, buffers, costs off, timing off, summary on)
select b.id, b.page_id, ts_rank(b.search_vector, q) r from app.block b, to_tsquery('simple', 'c4c:*') q
 where b.search_vector @@ q and b.workspace_id in (:hogar, :pn) and b.deleted_at is null order by r desc limit 20;
\echo == Q3b search two words
explain (analyze, buffers, costs off, timing off, summary on)
select b.id, b.page_id, ts_rank(b.search_vector, q) r from app.block b, to_tsquery('simple', 'c4c:* & a8:*') q
 where b.search_vector @@ q and b.workspace_id in (:hogar, :pn) and b.deleted_at is null order by r desc limit 20;
\echo == Q3c title search trigram
explain (analyze, buffers, costs off, timing off, summary on)
select id, title from app.page where app.immutable_unaccent(lower(title)) like '%c4c%' and workspace_id in (:hogar, :pn) and deleted_at is null limit 20;
\echo == Q4 backlinks of page 2
explain (analyze, buffers, costs off, timing off, summary on)
select p.id, p.title, b.id, b.plain_text from app.page_reference r join app.block b on b.id = r.from_block_id join app.page p on p.id = b.page_id
 where r.to_page_id = :p2 and b.deleted_at is null and p.deleted_at is null;
\echo == Q5 page history: all changes of page 1 (6000 rows), newest first
explain (analyze, buffers, costs off, timing off, summary on)
select id, at, table_name, op, actor_id, txid, changed from audit.change where page_id = :p1 order by at desc limit 2000;
\echo == Q5b history headers only (no jsonb)
explain (analyze, buffers, costs off, timing off, summary on)
select id, at, op, actor_id, txid from audit.change where page_id = :p1 order by at desc;
\echo == Q6 recent pages
explain (analyze, buffers, costs off, timing off, summary on)
select p.id, p.title from app.page_visit v join app.page p on p.id = v.page_id where v.user_id = :me and p.deleted_at is null order by v.last_opened_at desc limit 10;
\echo == Q7 trash list
explain (analyze, buffers, costs off, timing off, summary on) select id, title, deleted_at from app.page where workspace_id = :hogar and deleted_at is not null;

-- ───────────────────────────── 3. writes
create temp table ids as select id, row_number() over () n from (select id from app.block where page_id = :p2 limit 400) s;
create function pg_temp.batch(k int, audit boolean) returns void language plpgsql as $$
begin
  perform set_config('nido.actor_id','00000000-0000-7000-8000-000000000001', true);
  perform set_config('nido.request_id','r'||k, true);
  perform set_config('nido.client','web', true);
  update app.block b set content = jsonb_build_array(jsonb_build_object('type','text','text', md5(k::text)||' hola mundo '||k)),
         plain_text = md5(k::text)||' hola mundo '||k, version = version + 1, updated_by = '00000000-0000-7000-8000-000000000001'
   where b.id in (select id from ids where n between (k % 20) * 20 + 1 and (k % 20) * 20 + 20);
  update app.page set last_edited_at = now(), last_edited_by = '00000000-0000-7000-8000-000000000001' where id = '00000000-0000-7000-9000-000000000002';
end $$;
-- A: with audit, 200 batches of 20 ops, each its own transaction
\timing on
\echo == A: 200 batches x 20 block updates, audit on
do $$ begin for k in 1..200 loop perform pg_temp.batch(k, true); commit; end loop; end $$;
\echo == B: same with audit trigger disabled on block and page
\timing off
alter table app.block disable trigger audit; alter table app.page disable trigger audit;
\timing on
do $$ begin for k in 201..400 loop perform pg_temp.batch(k, true); commit; end loop; end $$;
\timing off
alter table app.block enable trigger audit; alter table app.page enable trigger audit;
\echo == C: single-block save (the common case), 1000 transactions, audit on
create function pg_temp.one(k int) returns void language plpgsql as $$
begin
  perform set_config('nido.actor_id','00000000-0000-7000-8000-000000000001', true);
  update app.block b set content = jsonb_build_array(jsonb_build_object('type','text','text', 'typing '||k)), plain_text = 'typing '||k, version = version + 1
   where b.id = (select id from ids where n = 1 + k % 50);
  update app.page set last_edited_at = now(), last_edited_by = '00000000-0000-7000-8000-000000000001' where id = '00000000-0000-7000-9000-000000000002';
end $$;
\timing on
do $$ begin for k in 1..1000 loop perform pg_temp.one(k); commit; end loop; end $$;
\timing off
select n_tup_upd, n_tup_hot_upd from pg_stat_user_tables where relname = 'page';
