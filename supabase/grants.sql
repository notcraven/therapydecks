-- Server-side access for the Edge Functions (the project does not grant table access automatically).
grant usage on schema public to service_role;
grant select, insert, update, delete on public.profiles, public.saved_sessions, public.session_history, public.deck_prompts to service_role;
