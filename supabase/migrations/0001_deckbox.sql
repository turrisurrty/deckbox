-- DeckBox schema. Run once in the Supabase SQL editor (or `supabase db push`).
create schema if not exists private;

-- ---------- tables ----------
create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  email        text not null,
  role         text not null default 'user' check (role in ('user','admin')),
  blocked      boolean not null default false,
  block_reason text,
  created_at   timestamptz not null default now()
);
create table public.app_sessions (
  session_id uuid primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  device     text,
  started_at timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  revoked    boolean not null default false
);

create table public.snippets (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title      text not null check (length(title) between 1 and 120),
  code       text not null check (length(code) <= 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.activity_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid,              -- no FK: history survives user removal
  actor_email text,
  action      text not null,
  detail      text,
  code        text,
  created_at  timestamptz not null default now()
);

-- ---------- helper functions ----------
create function private.sid() returns uuid language sql stable as
$$ select nullif(auth.jwt() ->> 'session_id', '')::uuid $$;

-- Signed in, not blocked, session still exists and was not removed by a moderator.
create function private.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and not p.blocked)
     and exists (select 1 from auth.sessions s where s.id = private.sid() and s.user_id = auth.uid())
     and not exists (select 1 from public.app_sessions a where a.session_id = private.sid() and a.revoked)
$$;

create function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active()
     and exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

-- Admins may moderate plain users only.
create function private.can_moderate(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_staff() and exists (
    select 1 from public.profiles t where t.id = target and t.role = 'user')
$$;

create function private.log(p_action text, p_detail text default null, p_code text default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.activity_log (actor_id, actor_email, action, detail, code)
  values (auth.uid(), (select email from public.profiles where id = auth.uid()), p_action, p_detail, p_code)
$$;

-- ---------- triggers ----------
create function private.on_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email) values (new.id, coalesce(new.email, new.id::text));
  insert into public.activity_log (actor_id, actor_email, action) values (new.id, new.email, 'account.created');
  return new;
end $$;
create trigger deckbox_new_user after insert on auth.users
  for each row execute function private.on_new_user();

create function private.on_snippet() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.snippets;
begin
  if tg_op = 'DELETE' then r := old; else r := new; new.updated_at := now(); end if;
  if auth.uid() is not null then
    perform private.log('snippet.' || lower(tg_op), r.title, r.code);
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger deckbox_snippet before insert or update or delete on public.snippets
  for each row execute function private.on_snippet();

-- ---------- row level security ----------
alter table public.profiles     enable row level security;
alter table public.app_sessions enable row level security;
alter table public.snippets     enable row level security;
alter table public.activity_log enable row level security;

revoke all on public.profiles, public.app_sessions, public.snippets, public.activity_log from anon, authenticated;
grant select on public.profiles, public.app_sessions to authenticated;
grant select, delete on public.snippets to authenticated;
grant insert (title, code), update (title, code) on public.snippets to authenticated;

create policy profiles_read on public.profiles for select to authenticated
  using ((id = auth.uid()) or private.is_staff());
create policy sessions_read on public.app_sessions for select to authenticated
  using ((user_id = auth.uid() and private.is_active()) or private.is_staff());
create policy snippets_read on public.snippets for select to authenticated
  using ((user_id = auth.uid() and private.is_active()) or private.is_staff());
create policy snippets_insert on public.snippets for insert to authenticated
  with check (user_id = auth.uid() and private.is_active());
create policy snippets_update on public.snippets for update to authenticated
  using (user_id = auth.uid() and private.is_active())
  with check (user_id = auth.uid());
create policy snippets_delete on public.snippets for delete to authenticated
  using ((user_id = auth.uid() and private.is_active()) or private.is_staff());
-- activity_log has no policy or grant: read it in the Supabase dashboard only.

-- ---------- RPC (the only way the app changes roles, blocks or sessions) ----------
create function public.heartbeat(p_device text) returns json
language plpgsql security definer set search_path = '' as $$
declare p public.profiles; s uuid := private.sid(); st text := 'ok';
begin
  select * into p from public.profiles where id = auth.uid();
  if p.id is null then return json_build_object('status','removed'); end if;
  if p.blocked then
    st := 'blocked';
  elsif not exists (select 1 from auth.sessions where id = s and user_id = p.id)
     or exists (select 1 from public.app_sessions where session_id = s and revoked) then
    st := 'revoked';
  end if;
  if st = 'ok' then
    if not exists (select 1 from public.app_sessions where session_id = s) then
      perform private.log('session.start', left(p_device, 200));
    end if;
    insert into public.app_sessions (session_id, user_id, device) values (s, p.id, left(p_device, 200))
    on conflict (session_id) do update set last_seen = now();
  end if;
  return json_build_object('status', st, 'role', p.role, 'reason', p.block_reason);
end $$;

create function public.log_run(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_active() then raise exception 'Not allowed'; end if;
  perform private.log('code.run', null, left(p_code, 100000));
end $$;

create function public.set_blocked(target uuid, p_blocked boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_moderate(target) then raise exception 'Not allowed'; end if;
  update public.profiles set blocked = p_blocked,
    block_reason = case when p_blocked then left(p_reason, 500) end where id = target;
  perform private.log(case when p_blocked then 'user.block' else 'user.unblock' end,
    (select email from public.profiles where id = target));
end $$;

create function public.remove_session(target_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  select user_id into uid from public.app_sessions where session_id = target_session;
  if uid is null or not private.can_moderate(uid) then raise exception 'Not allowed'; end if;
  update public.app_sessions set revoked = true where session_id = target_session;
  delete from auth.sessions where id = target_session;
  perform private.log('session.remove', (select email from public.profiles where id = uid));
end $$;

create function public.remove_user(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_moderate(target) then raise exception 'Not allowed'; end if;
  perform private.log('user.remove', (select email from public.profiles where id = target));
  delete from auth.users where id = target;
end $$;

revoke execute on all functions in schema private from public;
grant usage on schema private to authenticated;
grant execute on function private.sid(), private.is_active(), private.is_staff() to authenticated;
revoke execute on function public.heartbeat(text), public.log_run(text), public.set_blocked(uuid,boolean,text),
  public.remove_session(uuid), public.remove_user(uuid) from public, anon;
grant execute on function public.heartbeat(text), public.log_run(text), public.set_blocked(uuid,boolean,text),
  public.remove_session(uuid), public.remove_user(uuid) to authenticated;

-- Accounts that already existed before this migration.
insert into public.profiles (id, email)
  select id, coalesce(email, id::text) from auth.users on conflict do nothing;
