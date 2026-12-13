// Site settings. Edit these, then commit.
window.TD_CONFIG = {
  // Supabase: Project Settings > API (or Connect). Paste the Project URL and the
  // publishable key (older projects call it the "anon public" key).
  // Never paste the secret or service_role key here.
  // Leave both empty to run without accounts (everything saves in the browser).
  supabaseUrl: "https://ffdukxnfpjaxaevbnxfu.supabase.co",
  supabaseKey: "sb_publishable_RHIxSAz2xDIoJUOI_spTyg_7mlwS02a",

  // Turn on once Stripe is connected. While false, every deck opens and the
  // Account page lets you preview the site as each plan.
  enforceTiers: false,

  contactEmail: "hello@therapydecks.com", // replace with your real address

  plans: [
    { id: "free",    name: "Free",    price: "$0",     period: "",    blurb: "Try the format with a starter set of decks and guided arcs.", trial: false },
    { id: "mid",     name: "Core",    price: "$6.99",  period: "/mo", blurb: "A generalist set of core decks for everyday sessions.",        trial: true },
    { id: "premium", name: "Premium", price: "$14.99", period: "/mo", blurb: "Every deck and every guided arc.",                             trial: true }
  ],

  // Stripe Payment Links go here later (one per paid plan).
  checkoutLinks: { mid: "", premium: "" }
};
