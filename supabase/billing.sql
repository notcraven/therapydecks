-- TherapyDecks database setup, Phase 2: subscriptions and locked prompts.
-- Run once in Supabase: SQL Editor > New query > paste all of this > Run.
-- Safe to run again.

-- 1. Billing details on each profile (written only by the Stripe webhook).
alter table public.profiles
  add column if not exists subscription_status text,
  add column if not exists trial_ends_at timestamptz,
  add column if not exists current_period_end timestamptz,
  add column if not exists needs_card boolean not null default false,
  add column if not exists trial_used boolean not null default false,
  add column if not exists comp boolean not null default false;  -- complimentary access (never downgraded by Stripe)

create index if not exists profiles_stripe_customer_idx on public.profiles (stripe_customer_id);

-- 2. Plan helpers.
create or replace function public.tier_rank(t text)
returns integer
language sql immutable
set search_path = ''
as $$ select case t when 'free' then 0 when 'mid' then 1 when 'premium' then 2 else 99 end $$;

create or replace function public.my_tier()
returns text
language sql stable security definer
set search_path = ''
as $$ select coalesce((select p.tier from public.profiles p where p.id = auth.uid()), 'free') $$;

-- 3. Paid prompts live here. Each signed-in person can read only decks on their plan or below.
create table if not exists public.deck_prompts (
  deck_id text primary key,
  tier text not null check (tier in ('free', 'mid', 'premium')),
  prompts jsonb not null
);
alter table public.deck_prompts enable row level security;

drop policy if exists "read decks on my plan" on public.deck_prompts;
create policy "read decks on my plan" on public.deck_prompts
  for select to authenticated
  using (public.tier_rank(tier) <= public.tier_rank(public.my_tier()));

revoke all on public.deck_prompts from anon;
grant select on public.deck_prompts to authenticated;
