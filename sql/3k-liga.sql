-- 3K Darts: league data (Kreisliga) from the public 3K portal.
--
-- The NWDV league games are scored and reported in the 3K Darts app, not in
-- FlightClub. The 3K portal (portal.3k-darts.com) shows them publicly and
-- loads them from a JSON API. Browsers may only call that API from the portal
-- itself (CORS), so the database fetches it: the "http" extension makes the
-- requests, the functions below store
--   * the squad with the NWDV player numbers       -> league_squad
--   * all teams of the league with their venue     -> league_teams
--   * the fixtures and results of our team         -> league_matches
--   * every single game of a played match day      -> league_games
--   * the league table and the best performances   -> league_table, league_performances
-- and keep the match days in the calendar (appointments, type 'Gameday') in
-- step: date, time, opponent and the address of the venue. An appointment of
-- the same day that was entered by hand is taken over, so its answers stay.
--
-- Members are linked to the squad by their NWDV player number
-- (players.nwdv_pass_nr, set on the match day planning page).
--
-- Calls:
--   * the button on the match day planning page calls threek_sync_step()
--     step by step (each call stays well below the API's statement timeout)
--   * pg_cron calls threek_sync_all() every night and on Saturday evening
--
-- The 3K API is not officially documented. If it changes, the functions
-- write the error into threek_config.last_error and nothing else breaks.
--
-- Next season: update threek_config (event_id, participant_id) with the ids
-- from the portal links .../event/<event_id>/participants/<participant_id>.
--
-- Rollback: see the commented block at the end of this file.

create extension if not exists http with schema extensions;

-- 1. Settings and state
create table if not exists public.threek_config (
    id             integer primary key default 1 check (id = 1),
    api_base       text not null default 'https://backend-ddv.3k-darts.com/2k-backend-ddv/api/v1/frontend',
    event_id       integer not null,
    participant_id integer not null,
    league_name    text,
    team_name      text,
    last_sync      timestamptz,
    last_error     text
);
insert into public.threek_config (id, event_id, participant_id)
values (1, 1591, 178520)
on conflict (id) do nothing;

-- 2. Tables. appointments.id's type is looked up so the foreign key always matches.
create table if not exists public.league_squad (
    pass_nr          integer primary key,          -- NWDV player number
    threek_player_id bigint,
    name             text not null,
    firstname        text,
    lastname         text,
    updated_at       timestamptz not null default now()
);

create table if not exists public.league_teams (
    id           bigint primary key,
    name         text not null,
    venue_name   text,
    venue_street text,
    venue_zip    text,
    venue_city   text,
    updated_at   timestamptz not null default now()
);

do $$
declare
    id_type text;
begin
    select format_type(a.atttypid, a.atttypmod)
      into id_type
      from pg_attribute a
     where a.attrelid = 'public.appointments'::regclass
       and a.attname  = 'id';

    execute format($f$
        create table if not exists public.league_matches (
            id               bigint primary key,      -- 3K match id
            round_name       text,
            round_index      integer,
            date_planned     timestamptz,
            status           text,                    -- OPEN, FINISH, ...
            is_home          boolean not null,
            home_id          bigint,
            opponent_id      bigint,
            opponent         text,
            sets_for         integer,
            sets_against     integer,
            legs_for         integer,
            legs_against     integer,
            appointment_id   %s references public.appointments(id) on delete set null,
            report_synced_at timestamptz,
            updated_at       timestamptz not null default now()
        )$f$, id_type);
end $$;

create table if not exists public.league_games (
    match_id      bigint not null references public.league_matches(id) on delete cascade,
    game_nr       integer not null,
    block         integer,
    kind          text,                -- 'EZ' single, 'DP' doubles
    status        text,
    our_names     text,                -- 'Name' or 'Name & Name'
    opp_names     text,
    our_pass_nrs  integer[],
    legs_for      integer,
    legs_against  integer,
    darts_for     integer,
    score_for     integer,
    darts_against integer,
    score_against integer,
    primary key (match_id, game_nr)
);

create table if not exists public.league_table (
    team_id        bigint primary key,
    position       integer,
    name           text,
    played         integer,
    won            integer,
    drawn          integer,
    lost           integer,
    points_for     numeric,
    points_against numeric,
    sets_for       integer,
    sets_against   integer,
    legs_for       integer,
    legs_against   integer
);

create table if not exists public.league_performances (
    id      bigint generated always as identity primary key,
    pass_nr integer not null,
    type    text,                      -- HS 180, HF high finish, SG short game, ...
    label   text,
    value   integer,
    count   integer
);

alter table public.players add column if not exists nwdv_pass_nr integer;
create unique index if not exists players_nwdv_pass_nr_key on public.players (nwdv_pass_nr) where nwdv_pass_nr is not null;

-- 3. Row level security: everything readable, written only by the functions
do $$
declare
    t text;
begin
    foreach t in array array['threek_config', 'league_squad', 'league_teams', 'league_matches', 'league_games', 'league_table', 'league_performances']
    loop
        execute format('alter table public.%I enable row level security', t);
        execute format('drop policy if exists %I on public.%I', t || '_read', t);
        execute format('create policy %I on public.%I for select using (true)', t || '_read', t);
    end loop;
end $$;

-- 4. One GET request to the 3K API
create or replace function public.threek_get(p_path text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
    base text;
    st   integer;
    body text;
begin
    select api_base into base from threek_config where id = 1;
    begin
        perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '15000');
    exception when others then null;
    end;
    select r.status, r.content into st, body from extensions.http_get(base || p_path) r;
    if st is distinct from 200 then
        raise exception '3K antwortet mit Status % für %', st, p_path;
    end if;
    return body::jsonb;
end $$;

-- "KrefeldKrefeld " -> "Krefeld" (doubled entries in the portal data)
create or replace function public.threek_clean(p text)
returns text
language sql immutable
as $$ select nullif(regexp_replace(btrim(coalesce(p, '')), '^(.+?)\1$', '\1'), '') $$;

-- 5. The steps
-- teams of the league with their venue
create or replace function public.threek_sync_teams()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    cfg threek_config;
    js  jsonb;
    n   integer;
begin
    select * into cfg from threek_config where id = 1;
    js := threek_get('/event/' || cfg.event_id || '/participant');
    insert into league_teams (id, name, venue_name, venue_street, venue_zip, venue_city, updated_at)
    select (t->>'id')::bigint,
           t->>'displayName',
           threek_clean(t->'teamSeason'->'playingVenue'->>'name'),
           threek_clean(t->'teamSeason'->'playingVenue'->>'locationStreet'),
           threek_clean(t->'teamSeason'->'playingVenue'->>'locationPostalCode'),
           threek_clean(t->'teamSeason'->'playingVenue'->>'locationCity'),
           now()
      from jsonb_array_elements(js) t
    on conflict (id) do update
       set name = excluded.name, venue_name = excluded.venue_name, venue_street = excluded.venue_street,
           venue_zip = excluded.venue_zip, venue_city = excluded.venue_city, updated_at = now();
    get diagnostics n = row_count;
    return n;
end $$;

-- squad, fixtures and results of our team, and the calendar
create or replace function public.threek_sync_matches()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    cfg      threek_config;
    js       jsonb;
    m        record;
    appt_id  text;
    venue    text;
    created  integer := 0;
    linked   integer := 0;
begin
    select * into cfg from threek_config where id = 1;
    js := threek_get('/participant/' || cfg.participant_id);

    update threek_config
       set league_name = js->'eventDTO'->>'name',
           team_name   = js->'participant'->'teamSeason'->>'name'
     where id = 1;

    -- squad (players who left keep their row: their old games still name them)
    insert into league_squad (pass_nr, threek_player_id, name, firstname, lastname, updated_at)
    select (tm->'member'->'player'->>'passNr')::integer,
           (tm->'member'->'player'->>'id')::bigint,
           btrim(tm->'member'->'player'->>'displayName'),
           btrim(tm->'member'->'player'->>'firstname'),
           btrim(tm->'member'->'player'->>'name'),
           now()
      from jsonb_array_elements(js->'participant'->'teamSeason'->'teamMembers') tm
     where tm->'member'->'player'->>'passNr' is not null
    on conflict (pass_nr) do update
       set threek_player_id = excluded.threek_player_id, name = excluded.name,
           firstname = excluded.firstname, lastname = excluded.lastname, updated_at = now();

    -- fixtures and results
    insert into league_matches (id, round_name, round_index, date_planned, status, is_home, home_id,
                                opponent_id, opponent, sets_for, sets_against, legs_for, legs_against, updated_at)
    select (x->>'id')::bigint,
           x->'round'->>'name',
           (x->'round'->>'index')::integer,
           (x->>'datePlanned')::timestamptz,
           x->>'statusCd',
           home,
           (x->'participantHome'->>'id')::bigint,
           case when home then (x->'participantGuest'->>'id')::bigint else (x->'participantHome'->>'id')::bigint end,
           btrim(case when home then x->'participantGuest'->>'displayName' else x->'participantHome'->>'displayName' end),
           (case when home then x->>'setsHome' else x->>'setsAway' end)::integer,
           (case when home then x->>'setsAway' else x->>'setsHome' end)::integer,
           (case when home then x->>'legsHome' else x->>'legsAway' end)::integer,
           (case when home then x->>'legsAway' else x->>'legsHome' end)::integer,
           now()
      from jsonb_array_elements(js->'matches') x,
           lateral (select (x->'participantHome'->>'id')::bigint = cfg.participant_id as home) h
    on conflict (id) do update
       set round_name = excluded.round_name, round_index = excluded.round_index,
           date_planned = excluded.date_planned, status = excluded.status, is_home = excluded.is_home,
           home_id = excluded.home_id, opponent_id = excluded.opponent_id, opponent = excluded.opponent,
           sets_for = excluded.sets_for, sets_against = excluded.sets_against,
           legs_for = excluded.legs_for, legs_against = excluded.legs_against, updated_at = now();

    -- calendar: every fixture gets its match day appointment
    for m in
        select lm.*, t.venue_name, t.venue_street, t.venue_zip, t.venue_city
          from league_matches lm
          left join league_teams t on t.id = lm.home_id
         where lm.date_planned is not null
         order by lm.date_planned
    loop
        venue := nullif(concat_ws(', ', m.venue_name, m.venue_street, nullif(concat_ws(' ', m.venue_zip, m.venue_city), '')), '');

        appt_id := null;
        if m.appointment_id is not null then
            select a.id::text into appt_id from appointments a where a.id = m.appointment_id;
        end if;
        if appt_id is null then
            -- a match day of the same (local) day that no other fixture has taken
            select a.id::text into appt_id
              from appointments a
             where a.type = 'Gameday'
               and (coalesce(a.start_time, a."date") at time zone 'Europe/Berlin')::date
                   = (m.date_planned at time zone 'Europe/Berlin')::date
               and not exists (select 1 from league_matches o where o.appointment_id = a.id and o.id <> m.id)
             order by a.id
             limit 1;
            if appt_id is not null then linked := linked + 1; end if;
        end if;

        if appt_id is null then
            insert into appointments (title, type, "date", start_time, place, status, created_by)
            values (m.opponent, 'Gameday', m.date_planned, m.date_planned, venue,
                    case when m.date_planned < now() then 'past' else 'upcoming' end, '3K Darts')
            returning id::text into appt_id;
            created := created + 1;
        else
            update appointments a
               set title      = m.opponent,
                   type       = 'Gameday',
                   "date"     = m.date_planned,
                   start_time = m.date_planned,
                   place      = coalesce(venue, a.place)
             where a.id::text = appt_id
               and (a.title is distinct from m.opponent
                    or a."date" is distinct from m.date_planned
                    or a.start_time is distinct from m.date_planned
                    or a.place is distinct from coalesce(venue, a.place));
        end if;

        update league_matches set appointment_id = (select a.id from appointments a where a.id::text = appt_id)
         where id = m.id and appointment_id is distinct from (select a.id from appointments a where a.id::text = appt_id);
    end loop;

    return jsonb_build_object(
        'matches', (select count(*) from league_matches),
        'created', created,
        'linked',  linked,
        'pending', coalesce((select jsonb_agg(id order by date_planned) from league_matches
                              where status = 'FINISH' and report_synced_at is null), '[]'::jsonb)
    );
end $$;

-- league table
create or replace function public.threek_sync_table()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    cfg threek_config;
    js  jsonb;
    n   integer;
begin
    select * into cfg from threek_config where id = 1;
    js := threek_get('/event/' || cfg.event_id || '/phase/0/round/0/table');
    delete from league_table where true;
    insert into league_table (team_id, position, name, played, won, drawn, lost, points_for, points_against,
                              sets_for, sets_against, legs_for, legs_against)
    select (e->>'participantId')::bigint,
           nullif(regexp_replace(e->>'placement', '[^0-9]', '', 'g'), '')::integer,
           btrim(e->>'participantName'),
           (e->>'matchCount')::integer, (e->>'win')::integer, (e->>'tie')::integer, (e->>'lost')::integer,
           (e->>'points1')::numeric, (e->>'points2')::numeric,
           (e->>'sets1')::integer, (e->>'sets2')::integer, (e->>'legs1')::integer, (e->>'legs2')::integer
      from jsonb_array_elements(js->'tableEntries'->0->'tableEntries') e;
    get diagnostics n = row_count;
    return n;
end $$;

-- best performances (180, high finishes, short games) of our squad
create or replace function public.threek_sync_performances()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    cfg threek_config;
    js  jsonb;
    n   integer;
begin
    select * into cfg from threek_config where id = 1;
    js := threek_get('/event/' || cfg.event_id || '/performance');
    delete from league_performances where true;
    insert into league_performances (pass_nr, type, label, value, count)
    select (pl->'player'->>'passNr')::integer,
           c->>'performanceTypeCd',
           c->>'name',
           (pp->>'value')::integer,
           coalesce((pp->>'count')::integer, 1)
      from jsonb_array_elements(js->'performanceCatalog') c,
           jsonb_array_elements(coalesce(c->'playerPerformances', '[]'::jsonb)) pp,
           jsonb_array_elements(coalesce(pp->'performancePlayers', '[]'::jsonb)) pl
     where (pl->'player'->>'passNr')::integer in (select pass_nr from league_squad);
    get diagnostics n = row_count;
    return n;
end $$;

-- every game of one match day
create or replace function public.threek_sync_report(p_match_id bigint)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    cfg  threek_config;
    lm   league_matches;
    js   jsonb;
    n    integer;
    open integer;
begin
    select * into cfg from threek_config where id = 1;
    select * into lm from league_matches where id = p_match_id;
    if lm.id is null then
        raise exception 'Spieltag % ist nicht bekannt', p_match_id;
    end if;
    js := threek_get('/event/' || cfg.event_id || '/match/' || p_match_id || '/report');

    delete from league_games where match_id = p_match_id;
    insert into league_games (match_id, game_nr, block, kind, status, our_names, opp_names, our_pass_nrs,
                              legs_for, legs_against, darts_for, score_for, darts_against, score_against)
    select p_match_id,
           (g->>'gameNr')::integer,
           (g->'matchReportBlock'->>'blockIndex')::integer,
           g->>'matchTypeCd',
           g->>'statusCd',
           btrim(us->>'displayName'),
           btrim(them->>'displayName'),
           (select array_agg(s.pass_nr order by s.pass_nr)
              from unnest(string_to_array(us->>'displayName', ' & ')) nm
              join league_squad s on lower(s.name) = lower(btrim(nm))),
           (case when lm.is_home then g->>'legsHome' else g->>'legsAway' end)::integer,
           (case when lm.is_home then g->>'legsAway' else g->>'legsHome' end)::integer,
           (us->>'darts')::integer, (us->>'score')::integer,
           (them->>'darts')::integer, (them->>'score')::integer
      from jsonb_array_elements(js) g,
           lateral (select case when lm.is_home then g->'participantHome' else g->'participantGuest' end as us,
                           case when lm.is_home then g->'participantGuest' else g->'participantHome' end as them) s;
    get diagnostics n = row_count;

    -- done once every game is finished; until then the next sync fetches it again
    select count(*) into open from league_games where match_id = p_match_id and coalesce(status, '') <> 'FINISH';
    update league_matches set report_synced_at = case when n > 0 and open = 0 then now() end where id = p_match_id;
    return n;
end $$;

-- 6. Entry points
-- one step for the button: 'teams', 'matches', 'table', 'performances', or 'report' with a match id
create or replace function public.threek_sync_step(p_step text, p_match_id bigint default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    res jsonb;
begin
    -- the button is open to everybody with the app: at most one full run per 20 seconds
    if p_step = 'teams' and exists (select 1 from threek_config where id = 1 and last_sync > now() - interval '20 seconds') then
        return jsonb_build_object('skipped', true);
    end if;
    begin
        case p_step
            when 'teams'        then res := jsonb_build_object('teams', threek_sync_teams());
            when 'matches'      then res := threek_sync_matches();
            when 'table'        then res := jsonb_build_object('table', threek_sync_table());
            when 'performances' then res := jsonb_build_object('performances', threek_sync_performances());
            when 'report'       then res := jsonb_build_object('games', threek_sync_report(p_match_id));
            else raise exception 'Unbekannter Schritt %', p_step;
        end case;
        update threek_config set last_sync = now(), last_error = null where id = 1;
        return res;
    exception when others then
        update threek_config set last_error = left(p_step || ': ' || sqlerrm, 500) where id = 1;
        return jsonb_build_object('error', sqlerrm);
    end;
end $$;

-- everything at once, for pg_cron
create or replace function public.threek_sync_all()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    r   jsonb;
    mid bigint;
    out jsonb := '{}'::jsonb;
begin
    update threek_config set last_sync = null where id = 1;     -- never skipped
    out := out || threek_sync_step('teams');
    r := threek_sync_step('matches');
    out := out || jsonb_build_object('matches', r);
    out := out || threek_sync_step('table');
    out := out || threek_sync_step('performances');
    for mid in select id from league_matches where status = 'FINISH' and report_synced_at is null order by date_planned
    loop
        perform threek_sync_step('report', mid);
    end loop;
    return out;
end $$;

-- link a member to his NWDV player number (null removes the link)
create or replace function public.league_set_pass_nr(p_player_id text, p_pass_nr integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if p_pass_nr is not null then
        update players set nwdv_pass_nr = null where nwdv_pass_nr = p_pass_nr and id::text <> p_player_id;
    end if;
    update players set nwdv_pass_nr = p_pass_nr where id::text = p_player_id;
end $$;

revoke all on function public.threek_get(text) from public, anon, authenticated;
grant execute on function public.threek_sync_step(text, bigint)   to anon, authenticated;
grant execute on function public.league_set_pass_nr(text, integer) to anon, authenticated;

-- 7. Schedule: every night at 05:15 and on Saturday evenings at 23:45 (UTC times)
select cron.unschedule(jobid) from cron.job where jobname in ('threek-sync-nightly', 'threek-sync-saturday');
select cron.schedule('threek-sync-nightly',  '15 4 * * *',  $$select public.threek_sync_all()$$);
select cron.schedule('threek-sync-saturday', '45 22 * * 6', $$select public.threek_sync_all()$$);

-- 8. First run right now
select public.threek_sync_all();

-- Check:
--   select * from threek_config;
--   select round_name, date_planned, opponent, sets_for, sets_against, appointment_id from league_matches order by date_planned;
--
-- Rollback:
--   select cron.unschedule(jobid) from cron.job where jobname in ('threek-sync-nightly', 'threek-sync-saturday');
--   drop function if exists public.threek_sync_all(), public.threek_sync_step(text, bigint),
--       public.threek_sync_report(bigint), public.threek_sync_performances(), public.threek_sync_table(),
--       public.threek_sync_matches(), public.threek_sync_teams(), public.threek_clean(text),
--       public.threek_get(text), public.league_set_pass_nr(text, integer);
--   drop table if exists public.league_games, public.league_matches, public.league_table,
--       public.league_performances, public.league_teams, public.league_squad, public.threek_config;
--   drop index if exists players_nwdv_pass_nr_key;
--   alter table public.players drop column if exists nwdv_pass_nr;
--   (appointments created by the sync have created_by = '3K Darts')
