// Starts a Stripe Checkout for Core or Premium, or opens the billing portal if the
// person already has a subscription. Called from the site with the person's sign-in token.
import Stripe from "npm:stripe@17.7.0";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!);
const PRICES: Record<string, string | undefined> = {
  mid: Deno.env.get("STRIPE_PRICE_CORE"),
  premium: Deno.env.get("STRIPE_PRICE_PREMIUM"),
};
const ALLOWED_ORIGINS = ["https://therapydecks.com", "https://www.therapydecks.com", "https://notcraven.github.io", "http://localhost:8766"];

function adminKey(): string {
  try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")!)["default"]; }
  catch { return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!; }
}
const admin = createClient(Deno.env.get("SUPABASE_URL")!, adminKey(), { auth: { persistSession: false } });

function cors(origin: string | null) {
  const allow = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
const json = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  const h = cors(origin);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: { user }, error } = await admin.auth.getUser(token);
    if (error || !user) return json({ error: "Please sign in first." }, 401, h);

    const { plan, action } = await req.json().catch(() => ({}));
    const site = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
    const base = site.includes("github.io") ? site + "/therapydecks/" : site + "/";

    const { data: profile } = await admin.from("profiles")
      .select("stripe_customer_id, subscription_status, trial_used").eq("id", user.id).maybeSingle();

    // Billing portal: manage, cancel, add a card, switch plans.
    const hasSub = profile?.subscription_status && ["trialing", "active", "past_due", "unpaid"].includes(profile.subscription_status);
    if (action === "portal" || hasSub) {
      if (!profile?.stripe_customer_id) return json({ error: "No billing account yet." }, 400, h);
      const portal = await stripe.billingPortal.sessions.create({ customer: profile.stripe_customer_id, return_url: base + "#/account" });
      return json({ url: portal.url }, 200, h);
    }

    const price = PRICES[plan];
    if (!price) return json({ error: "Unknown plan." }, 400, h);

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price, quantity: 1 }],
      client_reference_id: user.id,
      ...(profile?.stripe_customer_id ? { customer: profile.stripe_customer_id } : { customer_email: user.email }),
      payment_method_collection: profile?.trial_used ? "always" : "if_required",
      subscription_data: {
        metadata: { user_id: user.id },
        ...(profile?.trial_used ? {} : {
          trial_period_days: 7,
          trial_settings: { end_behavior: { missing_payment_method: "cancel" } },
        }),
      },
      metadata: { user_id: user.id },
      allow_promotion_codes: true,
      success_url: base + "?checkout=success#/account",
      cancel_url: base + "#/pricing",
    });
    return json({ url: session.url }, 200, h);
  } catch (e) {
    console.error(e);
    return json({ error: "Something went wrong starting checkout." }, 500, h);
  }
});
