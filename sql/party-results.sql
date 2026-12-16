-- Party games: one row per member and game (party-vault.html, later mini golf
-- and battleships). Guests are not stored.
--
-- game:    'vault' (Panzerknacker), later 'golf', 'ships'
-- mode:    vault: 'solo' | 'team' | 'battle'
-- level:   'easy' | 'medium' | 'hard'
-- score:   vault: codes cracked (0–5)
-- time_ms: vault: time until the vault was open, null when it stayed shut
-- won:     vault: the vault was opened (team) / all codes cracked (battle)
-- meta:    details of the game, e.g. { minutes, crew, darts, busts, rank }
--
-- Like the other FlightClub tables it is read and written with the app's
-- own login (app_users), not Supabase Auth, so the policies are open.
--
-- Rollback: drop table if exists public.party_results;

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
        create table if not exists public.party_results (
            id          bigint generated always as identity primary key,
            player_id   %s not null references public.players(id) on delete cascade,
            game        text not null,
            mode        text,
            level       text,
            score       integer,
            time_ms     integer,
            won         boolean not null default false,
            meta        jsonb not null default '{}'::jsonb,
            created_at  timestamptz not null default now()
        )$f$, id_type);
end $$;

create index if not exists party_results_game_idx on public.party_results (game, created_at desc);

alter table public.party_results enable row level security;

drop policy if exists party_results_all on public.party_results;
create policy party_results_all on public.party_results
    for all using (true) with check (true);
