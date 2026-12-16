-- Rollen: aktive und passive Mitglieder, Gäste mit Login, Admin als Zusatzrecht
--
-- app_users.membership  'active' | 'passive' | 'guest' (null for the club iPad)
--   active   pays the monthly fee, gets the average fine, should answer
--            appointments, counts for match days
--   passive  same rights in the app, none of those duties
--   guest    may log in, plays, sees appointments open to guests (and answers
--            them as a guest), sees only the own fines account
-- app_users.role stays the right in the app: 'admin' | 'member' | 'guest' | 'ipad'.
--   An admin is an active or passive member with role 'admin'; guests are
--   never admins.
--
-- appointments.guest_visible  true: guests with a login see the appointment
--
-- The monthly fee job ('monatsbeitrag') and the average fine now only book
-- active members. The old job command is kept in public.cron_backup.
--
-- Run once in the Supabase SQL editor. Safe to run again.

-- 1. Membership of every login
alter table public.app_users add column if not exists membership text;

update public.app_users
   set membership = case when role = 'guest' then 'guest' else 'active' end
 where membership is null
   and role in ('admin', 'member', 'guest');

do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'app_users_membership_check') then
        alter table public.app_users
            add constraint app_users_membership_check
            check (membership is null or membership in ('active', 'passive', 'guest'));
    end if;
    -- guests are never admins, the iPad has no membership
    if not exists (select 1 from pg_constraint where conname = 'app_users_membership_role_check') then
        alter table public.app_users
            add constraint app_users_membership_role_check
            check (
                (role = 'ipad' and membership is null)
                or (role = 'guest' and membership = 'guest')
                or (role in ('admin', 'member') and membership in ('active', 'passive'))
            );
    end if;
end $$;

-- 2. Who may see an appointment: members only, or guests too
-- (on the first run trainings become open to guests, as in the form, where
-- Training starts on "Auch für Gäste"; later runs change nothing)
do $$
begin
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'appointments' and column_name = 'guest_visible') then
        alter table public.appointments add column guest_visible boolean not null default false;
        update public.appointments set guest_visible = true where type = 'Training';
    end if;
end $$;

-- 3. Average fine: only active members count as present and as absent
create or replace function public.process_average_fines()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    a              record;
    win_start      timestamptz;
    win_end        timestamptz;
    next_start     timestamptz;
    total          numeric;
    present_cnt    integer;
    avg_amt        numeric;
    reason_name    text;
    note_txt       text;
    inserted       integer;
    inserted_total integer := 0;
begin
    for a in
        select *
          from appointments
         where type = 'Training'
           and end_time is not null
           and fines_processed_at is null
           and end_time + interval '60 minutes' <= now()
         order by end_time
           for update skip locked
    loop
        win_start := coalesce(a.start_time, a."date");

        -- 60 min grace period after the end, but never into the next appointment
        select min(coalesce(o.start_time, o."date"))
          into next_start
          from appointments o
         where o.id <> a.id
           and coalesce(o.start_time, o."date") > win_start;

        win_end := greatest(
            a.end_time,
            least(a.end_time + interval '60 minutes', coalesce(next_start, 'infinity'::timestamptz))
        );

        reason_name := 'Durchschnitt ' || a.title;
        note_txt    := 'appt:' || a.id::text;

        -- present = members (active or passive) with a 'yes' vote; guests don't count.
        -- Only active members who were absent get the average fine (below).
        select count(distinct u.player_id)
          into present_cnt
          from app_users u
          join appointment_votes v
            on v.user_id::text = u.id::text
           and v.appointment_id = a.id
           and v.vote = 'yes'
         where u.membership in ('active', 'passive')
           and u.player_id is not null;

        select coalesce(sum(f.amount), 0)
          into total
          from fines_ledger f
         where f.type = 'fine'
           and f.created_at >= win_start
           and f.created_at <= win_end
           and coalesce(f.reason, '') not like 'Bountyeinsatz%'
           and (f.note is null or f.note not like 'appt:%');

        if present_cnt > 0 then
            avg_amt := round(total / present_cnt, 2);

            if avg_amt > 0 then
                insert into fines_ledger (player_id, amount, type, reason, note, created_by)
                select distinct u.player_id, avg_amt, 'fine', reason_name, note_txt, 'system'
                  from app_users u
                 where u.membership = 'active'
                   and u.player_id is not null
                   and not exists (
                       select 1
                         from appointment_votes v
                        where v.appointment_id = a.id
                          and v.vote = 'yes'
                          and v.user_id::text = u.id::text
                   )
                   and not exists (
                       select 1
                         from fines_ledger x
                        where x.reason = reason_name
                          and x.note = note_txt
                          and x.player_id = u.player_id
                   );

                get diagnostics inserted = row_count;
                inserted_total := inserted_total + inserted;
            end if;
        end if;

        update appointments set fines_processed_at = now() where id = a.id;
    end loop;

    return inserted_total;
end;
$$;

-- 4. Monthly fee (10 €) on the 1st at 06:00 UTC, only for active members.
--    Keep the old job command first, so it can be compared or restored.
create table if not exists public.cron_backup (
    jobname   text,
    schedule  text,
    command   text,
    saved_at  timestamptz not null default now()
);
insert into public.cron_backup (jobname, schedule, command)
select jobname, schedule, command from cron.job
 where jobname = 'monatsbeitrag'
   and command not like '%book_monthly_fee%';

create or replace function public.book_monthly_fee()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    n integer;
begin
    insert into fines_ledger (player_id, amount, type, reason, note, created_by)
    select distinct u.player_id, 10, 'contribution', 'Monatsbeitrag', null, 'system'
      from app_users u
     where u.membership = 'active'
       and u.player_id is not null
       -- never twice in one month
       and not exists (
           select 1 from fines_ledger f
            where f.player_id = u.player_id
              and f.type = 'contribution'
              and f.reason = 'Monatsbeitrag'
              and f.created_by = 'system'
              and date_trunc('month', f.created_at at time zone 'Europe/Berlin')
                = date_trunc('month', now() at time zone 'Europe/Berlin')
       );
    get diagnostics n = row_count;
    return n;
end;
$$;
revoke all on function public.book_monthly_fee() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'monatsbeitrag';
select cron.schedule('monatsbeitrag', '0 6 1 * *', $$select public.book_monthly_fee()$$);

-- Check:
--   select username, role, membership from app_users order by membership, username;
--   select jobname, schedule, command from cron.job where jobname = 'monatsbeitrag';
--   select * from cron_backup;      -- the old monthly fee command
--
-- Rollback of the monthly fee job (restores the old command):
--   select cron.unschedule(jobid) from cron.job where jobname = 'monatsbeitrag';
--   select cron.schedule(jobname, schedule, command) from cron_backup where jobname = 'monatsbeitrag' order by saved_at limit 1;
