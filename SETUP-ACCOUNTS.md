# Setting up accounts (Supabase)

Sign-in uses a one-time email link. Until steps 1 to 5 are done, the site works as before and saves everything in the browser.

## 1. Create the project

1. Go to supabase.com and sign up (GitHub sign-in works).
2. Click **New project**. Name it `therapydecks`, set a strong database password and save it in your password manager, and pick the region closest to Michigan (East US).
3. Wait a minute or two while it starts.

## 2. Create the tables

1. In the left sidebar, open **SQL Editor** and click **New query**.
2. Open `supabase/schema.sql` from this project, copy all of it, paste it in, and click **Run**. Then do the same with `supabase/terms.sql`, which records who agreed to the Terms.
3. You should see "Success. No rows returned." Open **Table Editor** and confirm three tables: `profiles`, `saved_sessions`, `session_history`.

## 3. Tell Supabase where the site lives

1. Open **Authentication > URL Configuration**.
2. Set **Site URL** to `https://therapydecks.com`.
3. Under **Redirect URLs**, add:
   - `https://therapydecks.com/`
   - `https://www.therapydecks.com/`
   - `https://YOUR-GITHUB-USERNAME.github.io/therapydecks/` (only if you test on the GitHub address before the domain switch)

A sign-in link only works if it sends people back to one of these addresses.

## 4. Turn off passwords

1. Open **Authentication > Sign In / Providers**, then **Email**.
2. Leave **Enable Email provider** on.
3. Turn **Confirm email** on. With magic links, the link itself confirms the address.

## 5. Connect the site

1. Open **Project Settings > API Keys** (some dashboards show this under the **Connect** button).
2. Copy the **Project URL** and the **publishable** key. Older projects label it the **anon public** key.
3. Paste both into `js/config.js`:

   ```js
   supabaseUrl: "https://abcdefgh.supabase.co",
   supabaseKey: "sb_publishable_...",
   ```

4. Commit the change. The publishable key is designed to be public; the database rules in `schema.sql` are what protect each person's data.

Never put the **secret** or **service_role** key in `config.js`, in GitHub, or in a chat.

## 6. Test it

Supabase's built-in email sender only delivers to people on your Supabase team and is capped at a couple of emails per hour, so test with the email you signed up to Supabase with.

1. Open the site, go to **Account**, choose **Create an account**, enter your email, open the Terms and the Privacy Policy, tick the box, and click **Create my account**.
2. Open the link in the same browser. You should land on the Account page, signed in, with Plan: Free.
3. Save a session in the planner, then open the site in another browser and sign in there. The saved session should appear.

If the link opens a page saying it's invalid or expired, request a new one. Links work once.

## 7. Before other people sign up: custom email

Real users need a proper email sender. Any SMTP service works; Resend and Brevo both have free tiers that cover a small site.

1. Sign up with the email service and verify therapydecks.com there (it gives you DNS records to add at your registrar).
2. In Supabase, open **Authentication > Emails > SMTP Settings**, turn on **Custom SMTP**, and enter the host, port, username and password from the email service. Use a sender like `signin@therapydecks.com` with the name `TherapyDecks`.
3. Open **Authentication > Rate Limits** and raise the email limit to fit your expected sign-ups.
4. Optional: in **Authentication > Emails > Templates > Magic Link**, change the subject to "Your TherapyDecks sign-in link" and edit the wording.
5. Turn off click or link tracking in the email service. Tracking rewrites links and can break sign-in.

## 8. Before launch: upgrade

Free Supabase projects pause after a week with no activity, which would stop sign-in. Switch to the Pro plan when subscriptions go live.

## How it behaves

- First sign-in on a device moves any sessions and history already saved in that browser into the account.
- Signed in: saved sessions and history sync across devices. The planner in progress and display settings stay per browser.
- Signed out: people can browse and see sample cards, but need an account to open a deck.
- Each person's plan lives in `profiles.tier` (`free`, `mid`, `premium`). People can read their own plan but can't change it. Stripe will set it in the next phase; until then you can change it by hand in **Table Editor > profiles**.

## Subscriptions (Stripe)

Run these in the Supabase SQL editor, in order: `supabase/billing.sql`, `supabase/seed-prompts.sql`, `supabase/grants.sql`.
`grants.sql` matters: this project does not grant table access automatically, so without it the
Stripe webhook cannot write plans to `profiles` (it fails with error 42501).

Paid prompts live only in the `deck_prompts` table. `data/prompts.json` holds the free decks only.

### Stripe IDs (not secret)

| | Live | Test (sandbox) |
|---|---|---|
| Core price ($6.99/mo) | price_1UmhQnALiNbr7KqSyvJpXQCg | price_1Uma4gALiNbr7KqSdQO6C0lJ |
| Premium price ($14.99/mo) | price_1UmhRDALiNbr7KqSRHBAUNRN | price_1Uma52ALiNbr7KqSZCcrg7Me |
| Webhook destination | we_1UmhU2ALiNbr7KqS34DtyjAT | we_1UmaIkALiNbr7KqSWvOwp8Au |

Supabase Edge Function secrets decide which mode the site runs in. To switch modes, replace all four together:
STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_CORE, STRIPE_PRICE_PREMIUM.
The old Base44 webhook (therapydecks.base44.app) is disabled in live mode.
