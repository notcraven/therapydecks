-- TherapyDecks database setup, Phase 3: who agreed to which Terms, and when.
-- Run once in Supabase: SQL Editor > New query > paste all of this > Run.
-- Safe to run again. Adds one table and changes nothing that already exists.

create table if not exists public.terms_agreements (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  version text not null check (char_length(version) between 1 and 40),
  agreed_at timestamptz not null default now(),
  primary key (user_id, version)
);
alter table public.terms_agreements enable row level security;

drop policy if exists "read own agreements" on public.terms_agreements;
create policy "read own agreements" on public.terms_agreements
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "add own agreement" on public.terms_agreements;
create policy "add own agreement" on public.terms_agreements
  for insert to authenticated with check ((select auth.uid()) = user_id);
-- No update or delete policy: a record can't be changed once it is made.

-- People may send only the version. The database fills in who and when, so neither can be made up.
revoke all on public.terms_agreements from anon, authenticated;
grant select on public.terms_agreements to authenticated;
grant insert (version) on public.terms_agreements to authenticated;
grant select on public.terms_agreements to service_role;
