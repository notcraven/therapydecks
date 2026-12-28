-- TherapyDecks database setup, Phase 4: bookmarks that keep a place in a guided deck.
-- Run once in Supabase: SQL Editor > New query > paste all of this > Run.
-- Safe to run again. Adds one table and changes nothing that already exists.

-- A bookmark is a number from 1 to 12 (the site shows it as "Star", "Moon" and so on).
-- There is no name or note column on purpose, so there is nowhere to type client details.
create table if not exists public.deck_places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  arc_id text not null check (char_length(arc_id) between 1 and 120),
  mark smallint not null check (mark between 1 and 12),
  deck_id text not null check (char_length(deck_id) between 1 and 120), -- phase to start from next time
  reached jsonb not null default '{}'::jsonb check (jsonb_typeof(reached) = 'object' and pg_column_size(reached) < 4000), -- cards passed in each phase
  per smallint not null default 0 check (per between 0 and 50), -- cards per phase in a full-arc run, 0 when read straight through
  left_in_phase smallint not null default 0 check (left_in_phase between 0 and 50),
  done boolean not null default false,
  used_at timestamptz not null default now(),
  unique (user_id, arc_id, mark)
);
alter table public.deck_places enable row level security;

drop policy if exists "own deck places" on public.deck_places;
create policy "own deck places" on public.deck_places
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.deck_places from anon, authenticated;
grant select, insert, update, delete on public.deck_places to authenticated;
grant select on public.deck_places to service_role;
