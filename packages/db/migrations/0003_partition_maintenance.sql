-- migrate:up
-- Partition maintenance run by the worker (N0-08) as nido_app, which can't run DDL. The functions become
-- SECURITY DEFINER (they run with the owner's rights, so new partitions belong to the owner) with a fixed
-- search_path, executable only by nido_app. They take `as_of` (default now()) so jobs pass their clock's time and
-- tests can fake it; the ensure functions return how many partitions they created.

drop function audit.ensure_partitions(integer);
drop function telemetry.ensure_partitions(integer);
drop function telemetry.drop_partitions_older_than(interval);

create function audit.ensure_partitions(months_ahead integer default 3, as_of timestamptz default now())
  returns integer language plpgsql security definer set search_path = pg_catalog as $$
declare
  m date;
  part text;
  created integer := 0;
begin
  for i in 0..months_ahead loop
    m := (date_trunc('month', as_of at time zone 'UTC') + make_interval(months => i))::date;
    part := format('change_%s', to_char(m, 'YYYY_MM'));
    if to_regclass('audit.' || part) is null then
      execute format(
        'create table audit.%I partition of audit.change for values from (%L) to (%L)',
        part, m::text || ' 00:00+00', (m + interval '1 month')::date::text || ' 00:00+00');
      created := created + 1;
    end if;
  end loop;
  return created;
end $$;

create function telemetry.ensure_partitions(days_ahead integer default 3, as_of timestamptz default now())
  returns integer language plpgsql security definer set search_path = pg_catalog as $$
declare
  d date;
  part text;
  created integer := 0;
begin
  for i in 0..days_ahead loop
    d := (as_of at time zone 'UTC')::date + i;
    part := format('wide_event_%s', to_char(d, 'YYYY_MM_DD'));
    if to_regclass('telemetry.' || part) is null then
      execute format(
        'create table telemetry.%I partition of telemetry.wide_event for values from (%L) to (%L)',
        part, d::text || ' 00:00+00', (d + 1)::text || ' 00:00+00');
      created := created + 1;
    end if;
  end loop;
  return created;
end $$;

create function telemetry.drop_partitions_older_than(keep interval default interval '30 days',
                                                     as_of timestamptz default now())
  returns integer language plpgsql security definer set search_path = pg_catalog as $$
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
          < ((as_of - keep) at time zone 'UTC')::date
  loop
    execute format('drop table telemetry.%I', p.relname);
    dropped := dropped + 1;
  end loop;
  return dropped;
end $$;

revoke execute on function audit.ensure_partitions(integer, timestamptz) from public;
revoke execute on function telemetry.ensure_partitions(integer, timestamptz) from public;
revoke execute on function telemetry.drop_partitions_older_than(interval, timestamptz) from public;
grant execute on function audit.ensure_partitions(integer, timestamptz) to nido_app;
grant execute on function telemetry.ensure_partitions(integer, timestamptz) to nido_app;
grant execute on function telemetry.drop_partitions_older_than(interval, timestamptz) to nido_app;

-- The daily check alerts when audit rows fall outside the monthly partitions.
grant select on audit.change_default to nido_app;

-- migrate:down
revoke select on audit.change_default from nido_app;
drop function audit.ensure_partitions(integer, timestamptz);
drop function telemetry.ensure_partitions(integer, timestamptz);
drop function telemetry.drop_partitions_older_than(interval, timestamptz);

-- The 0001 versions.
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
