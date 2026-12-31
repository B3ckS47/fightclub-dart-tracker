-- ════════════════════════════════════════════════════════════════════════════
-- Doppel-Statistik: eine Zeile je Spieler und offiziellem Doppel-Match.
-- Bewusst getrennt von game_history, damit Einzel-Averages, Ranglisten und
-- Vereinspunkte unverändert bleiben.
--
-- Einmal im Supabase SQL-Editor ausführen (beliebig oft wiederholbar).
-- Voraussetzung: sql/sicherheit.sql (Funktion fc_session_user).
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.doubles_history (
    id                  bigint generated always as identity primary key,
    created_at          timestamptz not null default now(),
    match_id            uuid not null,          -- die vier Zeilen eines Matches
    player_id           text,                   -- leer bei Spielern ohne Profil
    player_name         text not null,
    partner_name        text not null,
    opponent_names      text not null,
    is_win              boolean not null,
    legs_won            integer not null default 0,
    legs_lost           integer not null default 0,
    darts               integer not null default 0,   -- nur die eigenen Darts
    points              integer not null default 0,
    avg_game            numeric,
    first9_avg          numeric,
    one_eighties        integer not null default 0,
    twenty_sixes        integer not null default 0,
    scores_60           integer not null default 0,
    scores_100          integer not null default 0,
    scores_140          integer not null default 0,
    high_finishes       integer not null default 0,
    highest_finish      integer not null default 0,
    checkout_chances    integer not null default 0,
    checkouts           integer not null default 0,   -- selbst ausgemachte Legs
    tournament_match_id text
);

create index if not exists doubles_history_player_idx on public.doubles_history (player_id, created_at desc);

-- Lesen darf die App direkt, schreiben nur über die Funktionen unten
alter table public.doubles_history enable row level security;
drop policy if exists "Lesen" on public.doubles_history;
create policy "Lesen" on public.doubles_history for select using (true);
revoke insert, update, delete on public.doubles_history from anon, authenticated;
grant select on public.doubles_history to anon, authenticated;

-- Speichert die vier Zeilen eines Matches, liefert ihre IDs (für „Rückgängig“)
create or replace function public.doubles_history_save(p_token text, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    u   public.app_users := fc_session_user(p_token);
    ids jsonb;
begin
    if u.id is null then
        raise exception 'Nicht angemeldet' using errcode = '42501';
    end if;
    if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) <> 4 then
        raise exception 'Ein Doppel hat genau vier Spieler';
    end if;

    with neu as (
        insert into doubles_history (match_id, player_id, player_name, partner_name, opponent_names, is_win,
            legs_won, legs_lost, darts, points, avg_game, first9_avg, one_eighties, twenty_sixes,
            scores_60, scores_100, scores_140, high_finishes, highest_finish, checkout_chances, checkouts,
            tournament_match_id)
        select r.match_id, r.player_id, r.player_name, r.partner_name, r.opponent_names, r.is_win,
            coalesce(r.legs_won, 0), coalesce(r.legs_lost, 0), coalesce(r.darts, 0), coalesce(r.points, 0),
            r.avg_game, r.first9_avg, coalesce(r.one_eighties, 0), coalesce(r.twenty_sixes, 0),
            coalesce(r.scores_60, 0), coalesce(r.scores_100, 0), coalesce(r.scores_140, 0),
            coalesce(r.high_finishes, 0), coalesce(r.highest_finish, 0),
            coalesce(r.checkout_chances, 0), coalesce(r.checkouts, 0), r.tournament_match_id
          from jsonb_to_recordset(p_rows) as r(match_id uuid, player_id text, player_name text,
            partner_name text, opponent_names text, is_win boolean, legs_won integer, legs_lost integer,
            darts integer, points integer, avg_game numeric, first9_avg numeric, one_eighties integer,
            twenty_sixes integer, scores_60 integer, scores_100 integer, scores_140 integer,
            high_finishes integer, highest_finish integer, checkout_chances integer, checkouts integer,
            tournament_match_id text)
        returning id
    )
    select coalesce(jsonb_agg(id), '[]'::jsonb) into ids from neu;
    return ids;
end $$;

-- Löschen: Admins jederzeit, sonst nur innerhalb einer Stunde (Rückgängig)
create or replace function public.doubles_history_delete(p_token text, p_ids bigint[])
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    u public.app_users := fc_session_user(p_token);
    n integer;
begin
    if u.id is null then
        raise exception 'Nicht angemeldet' using errcode = '42501';
    end if;
    if u.role = 'admin' then
        delete from doubles_history where id = any(p_ids);
    else
        delete from doubles_history where id = any(p_ids) and created_at > now() - interval '1 hour';
    end if;
    get diagnostics n = row_count;
    return n;
end $$;

grant execute on function public.doubles_history_save(text, jsonb) to anon, authenticated;
grant execute on function public.doubles_history_delete(text, bigint[]) to anon, authenticated;
