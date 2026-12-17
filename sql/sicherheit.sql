-- Sicherheit: Passwörter verschlüsselt, Anmeldung mit Sitzungsschlüssel,
-- Benutzerverwaltung nur noch für angemeldete Admins.
--
-- Bisher stand jedes Passwort im Klartext in app_users und war mit dem
-- öffentlichen App-Schlüssel lesbar und änderbar. Danach:
--   * Passwörter liegen nur noch als bcrypt-Hash vor und sind nicht lesbar.
--   * Anmelden geht über app_login(); dabei entsteht ein Sitzungsschlüssel.
--   * Logins anlegen, ändern, löschen und Passwörter setzen gehen nur noch über
--     Funktionen, die den Sitzungsschlüssel eines Admins prüfen.
--   * Dieselben Prüfungen nutzt später die Pflege der öffentlichen Website.
--
-- In ZWEI Schritten ausführen:
--   TEIL A jetzt (ändert nichts am Verhalten der App),
--   dann die neue App-Version veröffentlichen,
--   danach TEIL B (sperrt die Tabelle und löscht die Klartext-Passwörter).

-- ════════════════════════════ TEIL A ════════════════════════════
create extension if not exists pgcrypto with schema extensions;

alter table public.app_users add column if not exists password_hash text;
update public.app_users
   set password_hash = extensions.crypt(password, extensions.gen_salt('bf', 10))
 where password is not null and password_hash is null;

create table if not exists public.app_sessions (
    token_hash text primary key,
    user_id    text not null,
    created_at timestamptz not null default now(),
    last_used  timestamptz not null default now()
);
alter table public.app_sessions enable row level security;   -- keine Policy: über die API unsichtbar
revoke all on public.app_sessions from anon, authenticated;

-- interner Helfer: Benutzer zum Sitzungsschlüssel (180 Tage gültig seit letzter Nutzung)
create or replace function public.fc_session_user(p_token text)
returns public.app_users
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
    h text := encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
    u public.app_users;
begin
    select a.* into u
      from app_sessions s join app_users a on a.id::text = s.user_id
     where s.token_hash = h and s.last_used > now() - interval '180 days';
    if u.id is null then
        raise exception 'Sitzung abgelaufen, bitte neu anmelden' using errcode = '28000';
    end if;
    update app_sessions set last_used = now() where token_hash = h and last_used < now() - interval '1 hour';
    return u;
end $$;

create or replace function public.fc_require_admin(p_token text)
returns public.app_users
language plpgsql
security definer
set search_path = public
as $$
declare u public.app_users := fc_session_user(p_token);
begin
    if u.role <> 'admin' then
        raise exception 'Nur für Admins' using errcode = '42501';
    end if;
    return u;
end $$;

-- Anmelden: liefert die Benutzerdaten plus Sitzungsschlüssel, sonst null
create or replace function public.app_login(p_username text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
    u     public.app_users;
    token text;
begin
    select * into u from app_users where username = p_username;
    if u.id is null or u.password_hash is null
       or u.password_hash <> extensions.crypt(coalesce(p_password, ''), u.password_hash) then
        perform pg_sleep(0.6);           -- bremst Durchprobieren
        return null;
    end if;
    token := encode(extensions.gen_random_bytes(32), 'hex');
    insert into app_sessions (token_hash, user_id) values (encode(extensions.digest(token, 'sha256'), 'hex'), u.id::text);
    delete from app_sessions where last_used < now() - interval '180 days';
    return jsonb_build_object('id', u.id, 'username', u.username, 'role', u.role, 'player_id', u.player_id,
                              'membership', u.membership, 'is_owner', u.is_owner, 'token', token);
end $$;

create or replace function public.app_logout(p_token text)
returns void
language sql
security definer
set search_path = public, extensions
as $$
    delete from app_sessions where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
$$;

-- eigenes Passwort ändern
create or replace function public.app_change_password(p_token text, p_old text, p_new text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare u public.app_users := fc_session_user(p_token);
begin
    if u.password_hash <> extensions.crypt(coalesce(p_old, ''), u.password_hash) then
        perform pg_sleep(0.6);
        raise exception 'Aktuelles Passwort ist falsch' using errcode = '28000';
    end if;
    if length(coalesce(p_new, '')) < 4 then
        raise exception 'Das neue Passwort braucht mindestens 4 Zeichen';
    end if;
    update app_users set password_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10)) where id = u.id;
end $$;

-- Admin: Login anlegen
create or replace function public.app_admin_create_user(p_token text, p_username text, p_password text,
                                                        p_role text, p_membership text, p_player_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
    nu public.app_users;
begin
    perform fc_require_admin(p_token);
    if coalesce(trim(p_username), '') = '' or length(coalesce(p_password, '')) < 4 then
        raise exception 'Name und ein Passwort mit mindestens 4 Zeichen nötig';
    end if;
    if p_role not in ('admin', 'member', 'guest') then raise exception 'Unbekannte Rolle'; end if;
    execute format('insert into app_users (username, password_hash, role, membership, player_id)
                    values ($1, $2, $3, $4, $5::%s) returning *',
                   (select format_type(atttypid, atttypmod) from pg_attribute
                     where attrelid = 'public.app_users'::regclass and attname = 'player_id'))
       into nu
      using trim(p_username), extensions.crypt(p_password, extensions.gen_salt('bf', 10)), p_role, p_membership, p_player_id;
    return jsonb_build_object('id', nu.id, 'username', nu.username, 'role', nu.role, 'player_id', nu.player_id, 'membership', nu.membership);
end $$;

-- Admin: Rolle und Mitgliedschaft ändern
create or replace function public.app_admin_update_user(p_token text, p_user_id text, p_role text, p_membership text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    me public.app_users := fc_require_admin(p_token);
    t  public.app_users;
begin
    select * into t from app_users where id::text = p_user_id;
    if t.id is null then raise exception 'Login nicht gefunden'; end if;
    if p_role is not null and p_role not in ('admin', 'member', 'guest') then raise exception 'Unbekannte Rolle'; end if;
    if (t.is_owner or t.id = me.id) and t.role = 'admin' and coalesce(p_role, t.role) <> 'admin' then
        raise exception 'Der Hauptadmin und die eigenen Admin-Rechte bleiben erhalten' using errcode = '42501';
    end if;
    update app_users
       set role = coalesce(p_role, role),
           membership = coalesce(p_membership, membership)
     where id = t.id;
end $$;

-- Admin: Login löschen (Spieler, Spiele und Strafen bleiben)
create or replace function public.app_admin_delete_user(p_token text, p_user_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    me public.app_users := fc_require_admin(p_token);
    t  public.app_users;
begin
    select * into t from app_users where id::text = p_user_id;
    if t.id is null then return; end if;
    if t.is_owner or t.id = me.id then
        raise exception 'Dieser Login kann nicht gelöscht werden' using errcode = '42501';
    end if;
    delete from app_sessions where user_id = t.id::text;
    delete from app_users where id = t.id;
end $$;

-- Admin: Passwort eines Logins neu setzen (den Hauptadmin nur er selbst)
create or replace function public.app_admin_set_password(p_token text, p_user_id text, p_new text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
    me public.app_users := fc_require_admin(p_token);
    t  public.app_users;
begin
    select * into t from app_users where id::text = p_user_id;
    if t.id is null then raise exception 'Login nicht gefunden'; end if;
    if t.is_owner and t.id <> me.id then raise exception 'Das Passwort des Hauptadmins ändert nur er selbst' using errcode = '42501'; end if;
    if length(coalesce(p_new, '')) < 4 then raise exception 'Mindestens 4 Zeichen'; end if;
    update app_users set password_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10)) where id = t.id;
    delete from app_sessions where user_id = t.id::text;
end $$;

revoke all on function public.fc_session_user(text)  from public, anon, authenticated;
revoke all on function public.fc_require_admin(text) from public, anon, authenticated;
grant execute on function public.app_login(text, text)                                       to anon, authenticated;
grant execute on function public.app_logout(text)                                            to anon, authenticated;
grant execute on function public.app_change_password(text, text, text)                       to anon, authenticated;
grant execute on function public.app_admin_create_user(text, text, text, text, text, text)   to anon, authenticated;
grant execute on function public.app_admin_update_user(text, text, text, text)               to anon, authenticated;
grant execute on function public.app_admin_delete_user(text, text)                           to anon, authenticated;
grant execute on function public.app_admin_set_password(text, text, text)                    to anon, authenticated;


-- ════════════════════════════ TEIL B ════════════════════════════
-- Erst ausführen, wenn die neue App-Version online ist und du dich damit
-- einmal erfolgreich angemeldet hast.
/*
revoke select, insert, update, delete on public.app_users from anon, authenticated;
grant select (id, username, role, player_id, created_at, last_seen, membership, is_owner) on public.app_users to anon, authenticated;
grant update (last_seen) on public.app_users to anon, authenticated;
alter table public.app_users drop column if exists password;
*/
