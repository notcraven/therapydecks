// Receives Stripe events and keeps each person's plan in public.profiles up to date.
// Deploy with JWT verification turned OFF: Stripe signs its own requests.
import Stripe from "npm:stripe@17.7.0";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!);
const WEBHOOK_SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET")!;
const PRICE_TIER: Record<string, string> = {
  [Deno.env.get("STRIPE_PRICE_CORE") || "core"]: "mid",
  [Deno.env.get("STRIPE_PRICE_PREMIUM") || "premium"]: "premium",
};
const LIVE_STATUSES = ["trialing", "active", "past_due"];

function adminKey(): string {
  try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")!)["default"]; }
  catch { return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!; }
}
const admin = createClient(Deno.env.get("SUPABASE_URL")!, adminKey(), { auth: { persistSession: false } });
const crypto = Stripe.createSubtleCryptoProvider();
const ts = (s?: number | null) => (s ? new Date(s * 1000).toISOString() : null);

async function userIdFor(customerId: string, hint?: string | null) {
  if (hint) return hint;
  const { data } = await admin.from("profiles").select("id").eq("stripe_customer_id", customerId).maybeSingle();
  return data?.id ?? null;
}

// Event payloads can arrive late or out of order (Stripe retries), so always read the current state.
async function syncSubscription(subOrId: Stripe.Subscription | string) {
  const sub = await stripe.subscriptions.retrieve(typeof subOrId === "string" ? subOrId : subOrId.id);
  const deleted = sub.status === "canceled";
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const userId = await userIdFor(customerId, sub.metadata?.user_id);
  if (!userId) { console.warn("No profile for customer", customerId); return; }

  const item = sub.items.data[0];
  const live = !deleted && LIVE_STATUSES.includes(sub.status);
  const tier = live ? (PRICE_TIER[item?.price.id] ?? "free") : "free";

  let hasCard = !!sub.default_payment_method;
  if (!hasCard) {
    const customer = await stripe.customers.retrieve(customerId);
    hasCard = !("deleted" in customer) && !!customer.invoice_settings?.default_payment_method;
  }

  const { data: profile } = await admin.from("profiles").select("comp").eq("id", userId).maybeSingle();
  const update: Record<string, unknown> = {
    stripe_customer_id: customerId,
    subscription_status: deleted ? "canceled" : sub.status,
    trial_ends_at: sub.status === "trialing" ? ts(sub.trial_end) : null,
    current_period_end: ts((item as unknown as { current_period_end?: number })?.current_period_end ?? (sub as unknown as { current_period_end?: number }).current_period_end),
    needs_card: sub.status === "trialing" && !hasCard,
  };
  if (sub.trial_start) update.trial_used = true;
  if (!profile?.comp) update.tier = tier;
  const { error } = await admin.from("profiles").update(update).eq("id", userId);
  if (error) throw error;
}

Deno.serve(async (req) => {
  const signature = req.headers.get("Stripe-Signature");
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, signature!, WEBHOOK_SECRET, undefined, crypto);
  } catch (e) {
    console.error("Bad signature", e);
    return new Response("Invalid signature", { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object as Stripe.Checkout.Session;
        const userId = s.client_reference_id || s.metadata?.user_id;
        if (userId && s.customer) {
          await admin.from("profiles").update({ stripe_customer_id: s.customer as string }).eq("id", userId);
        }
        if (s.subscription) await syncSubscription(s.subscription as string);
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.paused":
      case "customer.subscription.resumed":
        await syncSubscription(event.data.object as Stripe.Subscription);
        break;
      case "customer.subscription.deleted":
        await syncSubscription(event.data.object as Stripe.Subscription);
        break;
      case "customer.updated": {
        // A card added in the billing portal shows up here.
        const c = event.data.object as Stripe.Customer;
        if (c.invoice_settings?.default_payment_method) {
          await admin.from("profiles").update({ needs_card: false }).eq("stripe_customer_id", c.id);
        }
        break;
      }
    }
  } catch (e) {
    console.error("Handler error", event.type, e);
    return new Response("Handler error", { status: 500 }); // Stripe retries
  }
  return new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });
});
