# TherapyDecks

Static rebuild of therapydecks.com. Plain HTML, CSS and JavaScript, with no build step, framework or server. Everything runs in the browser.

## What's here

- `index.html`: page shell and navigation
- `css/app.css`: all styling, including light mode and larger text
- `js/config.js`: settings you edit (plans, prices, contact email, Stripe links, tier enforcement)
- `js/app.js`: the app
- `js/cautions.js`: which decks are marked Caution, with the wording of each caution (add new sensitive decks here)
- `data/catalog.json`: deck and guided arc details (names, tiers, audience, style, intensity, content notes)
- `data/prompts.json`: every prompt, keyed by deck
- `cleanup-report.csv`: what changed from the Base44 export
- `clean_export.py`: rebuilds the data files from a CSV export
- `CNAME`: tells GitHub Pages to serve the site at therapydecks.com

## Publish on GitHub Pages

1. Create a new GitHub repository, for example `therapydecks`.
2. Upload every file and folder in this project to the repository root, including the hidden `.nojekyll` file.
3. In the repository, open Settings > Pages. Under "Build and deployment," set Source to "Deploy from a branch," choose `main` and `/ (root)`, and save.
4. In Settings > Pages > Custom domain, enter `therapydecks.com` and save.
5. At your domain registrar, replace the records that point to Base44 with these:
   - Four `A` records for `@`: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - One `CNAME` record for `www` pointing to `YOUR-GITHUB-USERNAME.github.io`
6. Once the DNS check passes in Settings > Pages, tick "Enforce HTTPS." DNS changes can take up to a day to spread.

Keep the Base44 app running until the new site loads at therapydecks.com.

## Editing content

To change prompts, edit the source spreadsheet and regenerate the two JSON files with `python3 clean_export.py your-export.csv data`, or edit `data/prompts.json` directly. Each deck in `catalog.json` has an `id` that matches a key in `prompts.json`.

To change which plan a deck belongs to, edit its `tier` value in `catalog.json`. Use `free`, `mid` (shown as Core) or `premium`. A guided arc's tier is set on the arc entry.

## Accounts

Sign-in with a one-time email link is built in and switches on when you add your Supabase details to `js/config.js`. Full setup steps are in `SETUP-ACCOUNTS.md`, and the database setup is `supabase/schema.sql`. The Supabase browser library is bundled in `js/vendor/` (version 2.119.2, MIT license) so the site doesn't depend on an outside CDN.

## Plans and access

Payments are not connected yet. While `enforceTiers` in `js/config.js` is `false`, every deck opens, and the Account page has a "Preview as" control so you can see the site the way Free, Core and Premium users will.

Every deck needs an account, free ones included, so that everyone who opens the cards has agreed to the Terms. Signed-out visitors can browse, use the Deck Finder and see three sample cards from each free deck. The prompts of free decks stay in the public file `data/prompts.json`, so this is a step in the site, not a lock on the file. Signed-in visitors' saved sessions and history sync to their account.

## Next phase: payments

Stripe Checkout for subscriptions, with a Supabase function that receives Stripe's payment events and sets each user's plan in `profiles.tier`. When that is in place:

1. Set `enforceTiers` to `true`. The site already reads the signed-in user's plan.
2. Add the Stripe links to `checkoutLinks` in `js/config.js`.

Prompt files are public on a static host. Once paid tiers go live, Core and Premium prompts should be served from the database to signed-in subscribers only.

## Publishing changes

index.html loads the stylesheet and scripts with a `?v=` version tag. When you change `css/app.css`, `js/app.js` or `js/config.js`, update the tag on all three to any new number (the date and time works) so visitors' browsers fetch the new files instead of a cached copy.
