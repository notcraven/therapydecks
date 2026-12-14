-- One-time load of every deck's prompts into public.deck_prompts,
-- read from the files currently published on therapydecks.com.
-- Run after billing.sql, while data/prompts.json on the live site still holds every deck.

create extension if not exists http with schema extensions;

insert into public.deck_prompts (deck_id, tier, prompts)
select d ->> 'id', d ->> 'tier', p.value
from jsonb_array_elements(
       (select content::jsonb from extensions.http_get('https://therapydecks.com/data/catalog.json?seed=1')) -> 'decks'
     ) as d
join jsonb_each(
       (select content::jsonb from extensions.http_get('https://therapydecks.com/data/prompts.json?seed=1'))
     ) as p on p.key = d ->> 'id'
on conflict (deck_id) do update set tier = excluded.tier, prompts = excluded.prompts;

drop extension if exists http;

select tier, count(*) as decks, sum(jsonb_array_length(prompts)) as prompts
from public.deck_prompts group by tier order by tier;
