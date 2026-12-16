-- Hauptadmin: one login that always stays admin
--
-- app_users.is_owner marks the main admin. The database itself refuses, for
-- every request that comes from the app:
--   * taking the admin right away from the main admin (role must stay 'admin')
--   * deleting the main admin's login
--   * setting or removing the mark is_owner
-- Only the SQL editor (role postgres) can change the mark.
--
-- BEFORE RUNNING: put your own login name in line 17 (instead of DEIN-LOGIN).
-- Run once in the Supabase SQL editor. Safe to run again.

alter table public.app_users add column if not exists is_owner boolean not null default false;

do $$
declare
    login text := 'DEIN-LOGIN';   -- ← your login name, exactly as you type it when logging in
    n integer;
begin
    update public.app_users set is_owner = true, role = 'admin'
     where username = login;
    get diagnostics n = row_count;
    if n = 0 then
        raise exception 'Kein Login mit dem Namen "%" gefunden. Bitte in Zeile 17 den eigenen Login eintragen.', login;
    end if;
end $$;

create or replace function public.protect_owner()
returns trigger
language plpgsql
as $$
begin
    -- the SQL editor and other server-side roles may do anything
    if current_user not in ('anon', 'authenticated') then
        return coalesce(new, old);
    end if;

    if tg_op = 'DELETE' then
        if old.is_owner then
            raise exception 'Der Hauptadmin kann nicht gelöscht werden.';
        end if;
        return old;
    end if;

    if tg_op = 'INSERT' then
        if new.is_owner then
            raise exception 'Der Hauptadmin wird nur im SQL-Editor festgelegt.';
        end if;
        return new;
    end if;

    -- UPDATE
    if new.is_owner is distinct from old.is_owner then
        raise exception 'Der Hauptadmin wird nur im SQL-Editor festgelegt.';
    end if;
    if old.is_owner and new.role is distinct from 'admin' then
        raise exception 'Der Hauptadmin bleibt immer Admin.';
    end if;
    return new;
end;
$$;

drop trigger if exists app_users_protect_owner on public.app_users;
create trigger app_users_protect_owner
    before insert or update or delete on public.app_users
    for each row execute function public.protect_owner();

-- Check:
--   select username, role, membership, is_owner from app_users where is_owner;
