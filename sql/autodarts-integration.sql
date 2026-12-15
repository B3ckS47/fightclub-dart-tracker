-- Autodarts as an input method for FlightClub.
--
-- A member links Autodarts once in the settings: the app creates a personal
-- link token, the member pastes it into the userscript on the local Autodarts
-- board page (http://<board-ip>:3180). The userscript forwards every detected
-- dart (x/y coordinates from that page, no Autodarts match needed)
-- and every takeout to autodarts_ingest().
-- That function checks the token, computes the segment ITSELF from the
-- coordinates (Autodarts sometimes labels a correctly located dart as "Miss")
-- and stores the row in autodarts_throws. Game pages listen to new rows via
-- Supabase Realtime and use them like button presses.
--
-- Coordinates: x right, y up, centre (0,0), 1.0 = outer edge of the double
-- ring (170 mm). Checked against real throws: S12, S7 and a miss at r = 1.23.
--
-- Security: FlightClub uses its own login (app_users), not Supabase Auth, so
-- the database cannot tell who is calling. Tokens are therefore never readable
-- through the API (no select policy on autodarts_links); creating, checking
-- and removing a link goes through security-definer functions.
--
-- Rollback: see the commented block at the end of this file.

-- 1. Tables. players.id's type is looked up so the foreign keys always match.
do $$
declare
    id_type text;
begin
    select format_type(a.atttypid, a.atttypmod)
      into id_type
      from pg_attribute a
     where a.attrelid = 'public.players'::regclass
       and a.attname  = 'id';

    execute format($f$
        create table if not exists public.autodarts_links (
            player_id    %s primary key references public.players(id) on delete cascade,
            token        text not null unique,
            created_at   timestamptz not null default now(),
            last_seen_at timestamptz
        )$f$, id_type);

    execute format($f$
        create table if not exists public.autodarts_throws (
            id            bigint generated always as identity primary key,
            player_id     %s not null references public.players(id) on delete cascade,
            kind          text not null check (kind in ('dart', 'takeout')),
            x             double precision,
            y             double precision,
            segment_name  text,          -- computed here, e.g. 'T20', 'S7', 'DB', 'Miss'
            number        integer,       -- 1–20, 25 for bull, 0 for miss
            multiplier    integer,       -- 0 miss, 1 single, 2 double, 3 triple
            points        integer,
            ad_name       text,          -- Autodarts' own label, kept for comparison
            ad_match_id   text,
            created_at    timestamptz not null default now()
        )$f$, id_type);
end $$;

create index if not exists autodarts_throws_player_created_idx
    on public.autodarts_throws (player_id, created_at desc);

-- 2. Row level security: throws readable (needed for Realtime), never writable
--    directly; links completely hidden.
alter table public.autodarts_links  enable row level security;
alter table public.autodarts_throws enable row level security;

drop policy if exists autodarts_throws_read on public.autodarts_throws;
create policy autodarts_throws_read on public.autodarts_throws
    for select using (true);

-- 3. Realtime for new throws
do $$
begin
    if not exists (
        select 1 from pg_publication_tables
         where pubname = 'supabase_realtime'
           and schemaname = 'public'
           and tablename = 'autodarts_throws'
    ) then
        alter publication supabase_realtime add table public.autodarts_throws;
    end if;
end $$;

-- 4. Segment from coordinates (standard board, mm / 170)
create or replace function public.autodarts_segment(p_x double precision, p_y double precision)
returns table (segment_name text, number integer, multiplier integer, points integer)
language plpgsql
immutable
as $$
declare
    -- counter-clockwise from 3 o'clock (angle 0° = 6)
    seg_order integer[] := array[6,13,4,18,1,20,5,12,9,14,11,8,16,7,19,3,17,2,15,10];
    r   double precision;
    deg double precision;
    n   integer;
begin
    if p_x is null or p_y is null then
        return query select 'Miss'::text, 0, 0, 0; return;
    end if;

    r := sqrt(p_x * p_x + p_y * p_y);
    if r > 1.0 then
        return query select 'Miss'::text, 0, 0, 0; return;
    end if;
    if r <= 6.35 / 170.0 then
        return query select 'DB'::text, 25, 2, 50; return;
    end if;
    if r <= 15.9 / 170.0 then
        return query select '25'::text, 25, 1, 25; return;
    end if;

    deg := mod((degrees(atan2(p_y, p_x)) + 360.0)::numeric, 360)::double precision;
    n   := seg_order[(round(deg / 18.0)::integer % 20) + 1];

    if r >= 162.0 / 170.0 then
        return query select 'D' || n, n, 2, n * 2;
    elsif r >= 99.0 / 170.0 and r <= 107.0 / 170.0 then
        return query select 'T' || n, n, 3, n * 3;
    else
        return query select 'S' || n, n, 1, n;
    end if;
end $$;

-- 5. Called by the userscript (anon key + personal token)
create or replace function public.autodarts_ingest(
    p_token       text,
    p_kind        text,
    p_x           double precision default null,
    p_y           double precision default null,
    p_ad_name     text default null,
    p_ad_match_id text default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
    v_player  public.autodarts_links.player_id%type;
    seg       record;
begin
    select player_id into v_player
      from autodarts_links
     where token = p_token;

    if v_player is null then
        raise exception 'invalid token' using errcode = '28000';
    end if;
    if p_kind not in ('dart', 'takeout') then
        raise exception 'invalid kind';
    end if;

    update autodarts_links set last_seen_at = now() where player_id = v_player;

    if p_kind = 'takeout' then
        insert into autodarts_throws (player_id, kind, ad_match_id)
        values (v_player, 'takeout', p_ad_match_id);
        return 'takeout';
    end if;

    select * into seg from autodarts_segment(p_x, p_y);

    insert into autodarts_throws
        (player_id, kind, x, y, segment_name, number, multiplier, points, ad_name, ad_match_id)
    values
        (v_player, 'dart', p_x, p_y, seg.segment_name, seg.number, seg.multiplier, seg.points,
         p_ad_name, p_ad_match_id);

    return seg.segment_name;
end $$;

-- 6. Link management for the settings page
create or replace function public.autodarts_link_create(p_player_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
    v_token text := replace(gen_random_uuid()::text, '-', '');
begin
    execute format(
        'insert into autodarts_links (player_id, token) values ($1::%s, $2)
         on conflict (player_id) do update set token = excluded.token,
                                               created_at = now(),
                                               last_seen_at = null',
        (select format_type(a.atttypid, a.atttypmod)
           from pg_attribute a
          where a.attrelid = 'public.autodarts_links'::regclass and a.attname = 'player_id'))
    using p_player_id, v_token;
    return v_token;
end $$;

create or replace function public.autodarts_link_status(p_player_id text)
returns table (linked boolean, created_at timestamptz, last_seen_at timestamptz)
language sql
security definer
set search_path = public
as $$
    select true, l.created_at, l.last_seen_at
      from autodarts_links l
     where l.player_id::text = p_player_id
$$;

create or replace function public.autodarts_link_delete(p_player_id text)
returns void
language sql
security definer
set search_path = public
as $$
    delete from autodarts_links where player_id::text = p_player_id
$$;

grant execute on function public.autodarts_ingest(text, text, double precision, double precision, text, text) to anon, authenticated;
grant execute on function public.autodarts_link_create(text)  to anon, authenticated;
grant execute on function public.autodarts_link_status(text)  to anon, authenticated;
grant execute on function public.autodarts_link_delete(text)  to anon, authenticated;
grant execute on function public.autodarts_segment(double precision, double precision) to anon, authenticated;

-- ── Rollback ──
-- drop function if exists public.autodarts_ingest(text, text, double precision, double precision, text, text);
-- drop function if exists public.autodarts_link_create(text);
-- drop function if exists public.autodarts_link_status(text);
-- drop function if exists public.autodarts_link_delete(text);
-- drop function if exists public.autodarts_segment(double precision, double precision);
-- drop table if exists public.autodarts_throws;
-- drop table if exists public.autodarts_links;
