-- Training plan: one plan per member and week (training-plan.html).
--
-- items:    [{ id, day: 0–6 (Mon–Sun), game, focus, reason, kind: 'weak' | 'strong' | 'mix' | 'own' }]
-- settings: { days: [0, 2, 4], perDay: 2 }
--
-- Like the other FlightClub tables it is read and written with the app's
-- own login (app_users), not Supabase Auth, so the policies are open; the
-- app only ever loads and saves the plan of the logged-in member.
--
-- Rollback: drop table if exists public.training_plans;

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
        create table if not exists public.training_plans (
            id          bigint generated always as identity primary key,
            player_id   %s not null references public.players(id) on delete cascade,
            week_start  date not null,                 -- Monday of the week
            items       jsonb not null default '[]'::jsonb,
            settings    jsonb not null default '{}'::jsonb,
            updated_at  timestamptz not null default now(),
            unique (player_id, week_start)
        )$f$, id_type);
end $$;

alter table public.training_plans enable row level security;

drop policy if exists training_plans_all on public.training_plans;
create policy training_plans_all on public.training_plans
    for all using (true) with check (true);
