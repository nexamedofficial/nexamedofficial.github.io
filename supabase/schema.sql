-- NEXAMED accounts. Run once against the project (SQL editor, or the Management API).
-- One row per student, one row per answered question. A student can only ever
-- read and write their own rows; the policies below are what enforce that.

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  name        text,
  created_at  timestamptz not null default now(),
  last_seen   timestamptz not null default now()
);

create table if not exists public.answers (
  user_id      uuid not null references auth.users(id) on delete cascade,
  question_id  text not null,
  selected     text,
  correct      boolean not null default false,
  at           timestamptz not null default now(),
  primary key (user_id, question_id)
);

create index if not exists answers_user_at on public.answers (user_id, at desc);

alter table public.profiles enable row level security;
alter table public.answers  enable row level security;

drop policy if exists profiles_own on public.profiles;
create policy profiles_own on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists answers_own on public.answers;
create policy answers_own on public.answers
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- a profile is created the moment an account is, so the name step always has a row
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name) values (new.id, null) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- last_seen is stamped by the site when a student opens it, never by hand
create or replace function public.touch_last_seen()
returns void language sql security definer set search_path = public as $$
  update public.profiles set last_seen = now() where id = auth.uid();
$$;

revoke all on function public.touch_last_seen() from anon;
grant execute on function public.touch_last_seen() to authenticated;

-- table privileges: the policies above decide which rows, these decide whether the
-- role may touch the table at all. Without them a signed-in student gets 403.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.answers to authenticated;
grant select, insert, update on public.profiles to authenticated;
revoke all on public.answers from anon;
revoke all on public.profiles from anon;
