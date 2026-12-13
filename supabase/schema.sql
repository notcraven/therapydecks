-- TherapyDecks database setup, Phase 1: accounts, saved sessions, session history.
-- Run once in Supabase: SQL Editor > New query > paste all of this > Run.

-- Profiles: one row per user. Plan (tier) is set by the server, never by the browser.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  tier text not null default 'free' check (tier in ('free', 'mid', 'premium')),
  stripe_customer_id text,
  created_at timestamptz not null default now()
);

-- Saved session plans from the Session Planner.
create table if not exists public.saved_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  items jsonb not null default '[]'::jsonb,
  mode text not null default 'mixed' check (mode in ('mixed', 'ordered')),
  created_at timestamptz not null default now()
);
create index if not exists saved_sessions_user_idx on public.saved_sessions (user_id, created_at desc);

-- Log of sessions run. Stores deck names and counts only, never prompts or notes.
create table if not exists public.session_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ran_at timestamptz not null default now(),
  title text not null check (char_length(title) <= 120),
  decks jsonb not null default '[]'::jsonb,
  items jsonb not null default '[]'::jsonb,
  seen integer not null default 0 check (seen >= 0),
  total integer not null default 0 check (total >= 0)
);
create index if not exists session_history_user_idx on public.session_history (user_id, ran_at desc);

-- Create a profile automatically when someone signs in for the first time.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Row level security: each person can reach only their own rows.
alter table public.profiles enable row level security;
alter table public.saved_sessions enable row level security;
alter table public.session_history enable row level security;

drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
-- No insert/update/delete policy on profiles: users cannot change their own plan.

drop policy if exists "own saved sessions" on public.saved_sessions;
create policy "own saved sessions" on public.saved_sessions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "read own history" on public.session_history;
create policy "read own history" on public.session_history
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "add own history" on public.session_history;
create policy "add own history" on public.session_history
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "delete own history" on public.session_history;
create policy "delete own history" on public.session_history
  for delete to authenticated using ((select auth.uid()) = user_id);

grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.saved_sessions to authenticated;
grant select, insert, delete on public.session_history to authenticated;
