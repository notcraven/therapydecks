/* TherapyDecks: static single-page app. No build step. */
(function () {
  "use strict";
  const CFG = window.TD_CONFIG;
  const $ = (s, el = document) => el.querySelector(s);
  const main = $("#main");

  /* ---------- Labels ---------- */
  const LABELS = {
    audience: { all: "All audiences", adults: "Adults", teens: "Teens", kids: "Kids", couples: "Couples", family: "Families", young_adults: "Young adults", seniors: "Older adults", therapists: "Therapists" },
    style: { reflective: "Reflective", sensitive_topics: "Sensitive topics", open_ended: "Open-ended", support: "Support", values: "Values", absurd: "Playful and absurd", resilience: "Resilience", imaginative: "Imaginative", foundation: "Foundations", small_talk: "Small talk and warm-ups" },
    intensity: { light: "Light", moderate: "Moderate", deep: "Deep" },
    tier: { free: "Free", mid: "Core", premium: "Premium" },
    collection: { client: "Client decks", therapist: "Therapist practice" }
  };
  const STYLE_BLURB = {
    reflective: "Prompts that slow things down and invite noticing.",
    sensitive_topics: "Focused decks for specific clinical themes. Review before use.",
    open_ended: "Broad conversation starters for any stage of work.",
    support: "Gentle prompts for hard seasons and steady support.",
    values: "Clarifying what matters and acting on it.",
    absurd: "Silly, low-stakes questions that build rapport fast.",
    resilience: "Strengths, coping, and what has helped before.",
    imaginative: "What-ifs and creative framing to loosen stuck thinking.",
    foundation: "Core skills and starting points.",
    small_talk: "Easy warm-ups for first sessions and groups."
  };
  const label = (kind, v) => (LABELS[kind] && LABELS[kind][v]) || v || "";
  const TIER_RANK = { free: 0, mid: 1, premium: 2 };

  /* ---------- Storage (fails quietly) ---------- */
  const store = {
    get(k, d) { try { const v = localStorage.getItem("td." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("td." + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }
  };

  /* ---------- Utilities ---------- */
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = n => n.toLocaleString("en-US");
  const uid = () => Math.random().toString(36).slice(2, 10);
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2200); }
  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
  function plural(n, one, many) { return fmt(n) + " " + (n === 1 ? one : (many || one + "s")); }
  function ask(message, okLabel) {
    return new Promise(resolve => {
      const d = document.createElement("dialog");
      d.className = "ask";
      d.innerHTML = `<p>${esc(message)}</p><div class="actions"><button class="btn btn-secondary" value="no">Cancel</button><button class="btn btn-primary" value="yes">${esc(okLabel || "Yes")}</button></div>`;
      document.body.appendChild(d);
      d.addEventListener("click", e => { const b = e.target.closest("button"); if (b) d.close(b.value); });
      d.addEventListener("close", () => { resolve(d.returnValue === "yes"); d.remove(); });
      d.showModal(); d.querySelector('[value="no"]').focus();
    });
  }

  /* Data files share the site version tag, so a new deploy never shows stale counts or prompts. */
  const ASSET_V = ((document.currentScript && document.currentScript.src.match(/[?&]v=(\d+)/)) || [])[1] || String(Date.now());
  /* ---------- Data ---------- */
  let CATALOG = null, DECKS = {}, ARCS = {}, PROMPTS = null, promptsLoading = null, SEARCH_INDEX = null;
  async function loadCatalog() {
    const r = await fetch("data/catalog.json?v=" + ASSET_V);
    CATALOG = await r.json();
    CATALOG.decks.forEach(d => { DECKS[d.id] = d; });
    CATALOG.arcs.forEach(a => { ARCS[a.id] = a; a.decks.forEach(id => { DECKS[id].arcId = a.id; }); });
  }
  function loadPrompts() {
    if (PROMPTS) return Promise.resolve(PROMPTS);
    if (!promptsLoading) promptsLoading = (async () => {
      const pub = await fetch("data/prompts.json?v=" + ASSET_V).then(r => r.json());
      if (Auth.enabled && Auth.user) {
        for (let from = 0; ; from += 1000) {
          const { data, error } = await Auth.client.from("deck_prompts").select("deck_id, prompts").range(from, from + 999);
          if (error) { console.error(error); break; }
          data.forEach(r => { pub[r.deck_id] = r.prompts; });
          if (data.length < 1000) break;
        }
      }
      return (PROMPTS = pub);
    })().catch(e => { promptsLoading = null; throw e; });
    return promptsLoading;
  }
  function resetPrompts() { PROMPTS = null; promptsLoading = null; SEARCH_INDEX = null; }
  const standalone = () => CATALOG.decks.filter(d => !d.arc);

  /* ---------- Access ---------- */
  function currentTier() {
    if (CFG.enforceTiers) return (Auth.profile && Auth.profile.tier) || "free";
    return store.get("previewTier", "premium");
  }

  /* ---------- Accounts (Supabase, one-time email link) ---------- */
  const Auth = {
    client: null, user: null, profile: null, ready: false,
    get enabled() { return !!this.client; },
    async init() {
      if (!CFG.supabaseUrl || !CFG.supabaseKey || !window.supabase) { this.ready = true; return; }
      try {
        this.client = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
          auth: { flowType: "pkce", detectSessionInUrl: true, persistSession: true, autoRefreshToken: true }
        });
        const { data } = await this.client.auth.getSession();
        this.user = data.session ? data.session.user : null;
        // The sign-in link returns with ?code=… in the address. Remove it and go back where the person started.
        const url = new URL(location.href);
        if (url.searchParams.has("code") || url.searchParams.has("error_description")) {
          const err = url.searchParams.get("error_description");
          url.search = "";
          const back = store.get("returnTo", "#/account");
          history.replaceState(null, "", url.pathname + (location.hash && location.hash !== "#" ? location.hash : back));
          store.set("returnTo", null);
          if (err) setTimeout(() => toast("Sign-in link didn't work: " + err), 300);
        }
        if (this.user) await this.afterSignIn();
        this.client.auth.onAuthStateChange((event, session) => {
          const was = this.user ? this.user.id : null;
          this.user = session ? session.user : null;
          // Supabase asks that no other calls run inside this callback, so defer the work.
          setTimeout(async () => {
            if (this.user && this.user.id !== was) { await this.afterSignIn(); route(); }
            if (!this.user && was) { this.profile = null; renderAuthStatus(); route(); }
          }, 0);
        });
      } catch (e) {
        console.error("Account service unavailable", e);
        this.client = null;
      }
      this.ready = true;
      renderAuthStatus();
    },
    async afterSignIn() {
      await this.loadProfile();
      await Terms.afterSignIn();
      store.set("joinFrom", null);
      await Data.migrateLocal();
      renderAuthStatus();
    },
    async loadProfile() {
      const before = this.profile && this.profile.tier;
      const { data, error } = await this.client.from("profiles")
        .select("tier, email, subscription_status, trial_ends_at, current_period_end, needs_card, trial_used, stripe_customer_id, comp")
        .eq("id", this.user.id).maybeSingle();
      if (!error) this.profile = data || { tier: "free" };
      if (!before || before !== this.profile.tier) resetPrompts();
      renderTrialBanner();
      return this.profile;
    },
    async billing(body) {
      const { data, error } = await this.client.functions.invoke("create-checkout", { body });
      if (error || !data || !data.url) {
        let msg = "Couldn't open billing. Try again in a moment.";
        try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch (e) { /* keep default */ }
        toast(msg); return;
      }
      location.href = data.url;
    },
    async sendLink(email, create) {
      const from = store.get("joinFrom", null);
      store.set("returnTo", from && from.hash && !from.hash.startsWith("#/account") ? from.hash : "#/account");
      return this.client.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: !!create } });
    },
    async signOut() { await this.client.auth.signOut(); this.user = null; this.profile = null; resetPrompts(); renderAuthStatus(); renderTrialBanner(); }
  };

  /* ---------- Agreement to the Terms (version: legal.js, table: supabase/terms.sql) ---------- */
  const Terms = {
    // Opening a legal page, in any tab, is noted here. The sign-up box stays locked until both current versions were opened.
    current: k => k === "terms" ? window.TERMS.version : window.LEGAL[k].updated || window.LEGAL_UPDATED,
    markOpened(k) { if (k !== "terms" && k !== "privacy") return; const o = store.get("opened", {}); o[k] = this.current(k); store.set("opened", o); },
    opened(k) { return store.get("opened", {})[k] === this.current(k); },
    // Remembers a ticked box until the emailed link is opened and there is an account to record it on.
    ticked(email) { store.set("agreed", { email: email.toLowerCase(), version: window.TERMS.version }); },
    async record(version) {
      const { error } = await Auth.client.from("terms_agreements").insert({ version });
      return !error || error.code === "23505"; // already recorded
    },
    async afterSignIn() {
      const a = store.get("agreed", null);
      if (a && a.email === String(Auth.user.email).toLowerCase()) {
        // If saving fails, the note stays in this browser and is tried again on the next visit.
        if (await this.record(a.version)) store.set("agreed", null);
      }
    }
  };
  function daysLeft(iso) { return Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86400000)); }
  function renderTrialBanner() {
    let el = $("#trial-banner");
    const p = Auth.profile;
    const show = p && p.subscription_status === "trialing" && p.needs_card && p.trial_ends_at && daysLeft(p.trial_ends_at) <= 3;
    if (!show) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.id = "trial-banner"; el.className = "trial-banner"; el.setAttribute("role", "status"); $(".site-header").after(el); }
    const n = daysLeft(p.trial_ends_at);
    el.innerHTML = `<p>Your ${esc(label("tier", p.tier))} trial ends ${n === 0 ? "today" : n === 1 ? "tomorrow" : "in " + n + " days"}. Add a card to keep your decks.</p><button class="btn btn-small btn-primary" type="button">Add a card</button>`;
    el.querySelector("button").onclick = () => Auth.billing({ action: "portal" });
  }
  function renderAuthStatus() {
    const el = $("#auth-status"); if (!el) return;
    if (!Auth.enabled) { el.hidden = true; return; }
    el.hidden = false;
    el.textContent = Auth.user ? "Signed in" : "Sign in";
    el.setAttribute("aria-label", Auth.user ? "Account: signed in as " + Auth.user.email : "Sign in");
  }

  /* Saved sessions and history: the account when signed in, this browser otherwise. */
  const Data = {
    get remote() { return Auth.enabled && !!Auth.user; },
    fail(err) { console.error(err); toast("Couldn't reach your account. Check your connection and try again."); throw err; },
    async listSaved() {
      if (!this.remote) return store.get("saved", []);
      const { data, error } = await Auth.client.from("saved_sessions").select("id, name, items, mode, created_at").order("created_at", { ascending: false });
      if (error) this.fail(error);
      return data.map(r => ({ id: r.id, name: r.name, items: r.items, mode: r.mode, created: Date.parse(r.created_at) }));
    },
    async addSaved(s) {
      if (!this.remote) { const all = store.get("saved", []); all.unshift({ id: uid(), created: Date.now(), ...s }); store.set("saved", all); return; }
      const { error } = await Auth.client.from("saved_sessions").insert({ name: s.name.slice(0, 120), items: s.items, mode: s.mode });
      if (error) this.fail(error);
    },
    async updateSavedItems(id, items) {
      if (!this.remote) { store.set("saved", store.get("saved", []).map(s => s.id === id ? { ...s, items } : s)); return; }
      const { error } = await Auth.client.from("saved_sessions").update({ items }).eq("id", id);
      if (error) throw error;
    },
    async deleteSaved(id) {
      if (!this.remote) { store.set("saved", store.get("saved", []).filter(s => s.id !== id)); return; }
      const { error } = await Auth.client.from("saved_sessions").delete().eq("id", id);
      if (error) this.fail(error);
    },
    async listHistory() {
      if (!this.remote) return store.get("history", []);
      const { data, error } = await Auth.client.from("session_history").select("id, ran_at, title, decks, items, seen, total").order("ran_at", { ascending: false }).limit(200);
      if (error) this.fail(error);
      return data.map(r => ({ id: r.id, at: Date.parse(r.ran_at), title: r.title, decks: r.decks, items: r.items, seen: r.seen, total: r.total }));
    },
    async addHistory(h) {
      if (!this.remote) { const all = store.get("history", []); all.unshift(h); store.set("history", all.slice(0, 200)); return; }
      const { error } = await Auth.client.from("session_history").insert({ ran_at: new Date(h.at).toISOString(), title: h.title.slice(0, 120), decks: h.decks, items: h.items, seen: h.seen, total: h.total });
      if (error) this.fail(error);
    },
    async clearHistory() {
      if (!this.remote) { store.set("history", []); return; }
      const { error } = await Auth.client.from("session_history").delete().eq("user_id", Auth.user.id);
      if (error) this.fail(error);
    },
    /* Bookmarks in guided decks (table: supabase/places.sql). Without an arc id, lists every bookmark. */
    async listPlaces(arcId) {
      if (!this.remote) return store.get("places", []).filter(p => !arcId || p.arcId === arcId).sort((a, b) => b.at - a.at);
      let q = Auth.client.from("deck_places").select("id, arc_id, mark, deck_id, reached, per, left_in_phase, done, used_at");
      if (arcId) q = q.eq("arc_id", arcId);
      const { data, error } = await q.order("used_at", { ascending: false });
      if (error) throw error;
      return data.map(r => ({ id: r.id, arcId: r.arc_id, mark: r.mark, deckId: r.deck_id, reached: r.reached || {}, per: r.per, left: r.left_in_phase, done: r.done, at: Date.parse(r.used_at) }));
    },
    // Adds the bookmark the first time and gives it an id, then updates that same one.
    async savePlace(p) {
      if (!this.remote) {
        if (!p.id) p.id = uid();
        store.set("places", [{ ...p }, ...store.get("places", []).filter(x => x.id !== p.id)]);
        return;
      }
      const row = { deck_id: p.deckId, reached: p.reached, per: p.per, left_in_phase: p.left, done: p.done, used_at: new Date(p.at).toISOString() };
      if (p.id) { const { error } = await Auth.client.from("deck_places").update(row).eq("id", p.id); if (error) throw error; return; }
      const add = () => Auth.client.from("deck_places").insert({ ...row, arc_id: p.arcId, mark: p.mark }).select("id").single();
      let { data, error } = await add();
      if (error && error.code === "23505") { // another device just took this bookmark, so use the next free one
        const used = (await this.listPlaces(p.arcId)).map(x => x.mark);
        const free = MARKS.findIndex((x, i) => !used.includes(i + 1)) + 1;
        if (free) { p.mark = free; ({ data, error } = await add()); }
      }
      if (error) throw error;
      p.id = data.id;
    },
    async deletePlace(id) {
      if (!this.remote) { store.set("places", store.get("places", []).filter(p => p.id !== id)); return; }
      const { error } = await Auth.client.from("deck_places").delete().eq("id", id);
      if (error) this.fail(error);
    },
    // First sign-in on a device: move anything saved in this browser into the account.
    async migrateLocal() {
      const saved = store.get("saved", []), hist = store.get("history", []);
      if (!saved.length && !hist.length) return;
      try {
        if (saved.length) {
          const { error } = await Auth.client.from("saved_sessions").insert(saved.map(s => ({ name: String(s.name).slice(0, 120), items: s.items, mode: s.mode === "ordered" ? "ordered" : "mixed", created_at: new Date(s.created || Date.now()).toISOString() })));
          if (error) throw error;
          store.set("saved", []);
        }
        if (hist.length) {
          const { error } = await Auth.client.from("session_history").insert(hist.map(h => ({ ran_at: new Date(h.at).toISOString(), title: String(h.title).slice(0, 120), decks: h.decks, items: h.items, seen: h.seen, total: h.total })));
          if (error) throw error;
          store.set("history", []);
        }
        toast("Moved your saved sessions and history from this browser into your account");
      } catch (e) { console.error("Migration failed", e); }
    }
  };
  // Every deck needs an account, free ones included, so that everyone who uses the cards has agreed to the Terms.
  const needsAccount = () => CFG.enforceTiers && Auth.enabled && !Auth.user;
  const onPlan = item => TIER_RANK[currentTier()] >= TIER_RANK[item.tier];
  const canOpen = item => onPlan(item) && !needsAccount();
  const whyLocked = d => needsAccount() ? (d.tier === "free" ? "Create a free account to use this deck" : "Create an account to use this deck") : d.name + " is on " + label("tier", d.tier);
  function tierBadge(item) {
    const locked = !onPlan(item);
    return `<span class="badge tier-${esc(item.tier)}${locked ? " locked" : ""}">${esc(label("tier", item.tier))}${locked ? '<span class="visually-hidden"> (locked on your plan)</span>' : ""}</span>`;
  }
  const SAMPLES = 3;
  function lockNote(item) {
    if (needsAccount() && item.tier === "free") {
      return `<div class="lock-note"><p><strong>This ${item.decks ? "guided arc" : "deck"} is free with an account.</strong> Create one to see every card and run it in session. No password or payment needed.</p><div class="actions"><a class="btn btn-primary" href="#/account" data-join="new">Create a free account</a><a class="btn btn-secondary" href="#/account" data-join="in">Sign in</a></div></div>
        <div id="samples"></div>`;
    }
    return `<div class="lock-note"><p><strong>This ${item.decks ? "guided arc" : "deck"} is part of ${esc(label("tier", item.tier))}.</strong> You can browse its details. ${Auth.profile && Auth.profile.trial_used ? "Upgrade" : "Start a free 7-day trial, no card needed,"} to open the prompts and run it in session.</p><a class="btn btn-primary" href="#/pricing">See plans</a></div>`;
  }

  /* ---------- Cautions for sensitive decks (wording and deck list: cautions.js) ---------- */
  const CAUTION_FOR = {};
  window.CAUTIONS.groups.forEach(g => g.ids.forEach(id => { CAUTION_FOR[id] = g; }));
  const HELP_ALL = `In the US, call or text <a href="tel:988">988</a> any time. If danger is immediate, call 911. Outside the US, contact your local emergency number.`;
  // A phase shares the caution of the guided deck it belongs to, so people read it once for the whole series.
  function cautionOf(item) {
    const x = item && item.arcId ? ARCS[item.arcId] : item, g = x && CAUTION_FOR[x.id];
    if (!g) return null;
    const own = x.decks ? DECKS[x.decks[0]].contentNote : x.contentNote;
    return { id: x.id, name: x.name, topic: g.topic, text: own || (g.own && g.own[x.id]) || g.text || "", help: g.help || "" };
  }
  const sensitiveBadge = item => cautionOf(item) ? `<span class="badge sensitive">Caution</span>` : "";
  const cautionRead = c => store.get("cautions", {})[c.id] === window.CAUTIONS.version;
  function markCautionsRead(list) {
    const seen = store.get("cautions", {});
    list.forEach(c => { seen[c.id] = window.CAUTIONS.version; });
    store.set("cautions", seen);
  }
  function cautionBanner(c) {
    return `<section class="caution-box" aria-label="Caution">
      <p class="caution-flag">Caution: sensitive topic</p>
      <p>${esc(c.text)}</p>
      <p>${c.help ? c.help + " " : ""}${HELP_ALL}</p>
      <p>These cards are not treatment and are not made for a crisis. <a href="#/about?at=care">How to use sensitive decks</a></p>
    </section>`;
  }
  let cautionDialog = null;
  function closeCaution() { if (cautionDialog) cautionDialog.close("gone"); }
  /* Resolves true once every caution in the list has been read, false if the person chose not to go on or left the page. */
  function showCautions(list) {
    const todo = list.filter((c, i) => c && !cautionRead(c) && list.findIndex(x => x && x.id === c.id) === i);
    if (!todo.length) return Promise.resolve(true);
    closeCaution();
    return new Promise(resolve => {
      const one = todo.length === 1, helps = [...new Set(todo.map(c => c.help).filter(Boolean))];
      const d = cautionDialog = document.createElement("dialog");
      d.className = "ask caution";
      d.setAttribute("aria-labelledby", "caution-title");
      d.innerHTML = `<div class="caution-scroll" tabindex="0" role="group" aria-labelledby="caution-title">
          <p class="caution-flag">Caution: sensitive topic</p>
          <h2 id="caution-title">${one ? esc(todo[0].name) : `${todo.length} decks in this session need care`}</h2>
          ${todo.map(c => `${one ? "" : `<h3>${esc(c.name)}</h3>`}<p>${esc(c.text)}</p>`).join("")}
          <ul>
            <li>Read the cards first and leave out any that don't fit.</li>
            <li>Anyone can skip a card or stop at any point.</li>
            <li>Know who to turn to if this brings up more than expected.</li>
          </ul>
          <div class="caution-help"><p><strong>These cards are not treatment and are not made for a crisis.</strong> ${HELP_ALL}</p>${helps.map(h => `<p>${h}</p>`).join("")}</div>
          <p class="caution-small"><a href="#/about?at=care">How to use sensitive decks</a>. You'll see this once per deck on this device. The caution stays on the deck's page.</p>
        </div>
        <div class="actions"><button class="btn btn-secondary" value="no">Not now</button><button class="btn btn-primary" value="yes">I understand, continue</button></div>`;
      document.body.appendChild(d);
      d.addEventListener("click", e => { const b = e.target.closest("button"); if (b) d.close(b.value); });
      d.addEventListener("close", () => {
        const yes = d.returnValue === "yes";
        if (yes) markCautionsRead(todo);
        if (cautionDialog === d) cautionDialog = null;
        d.remove(); resolve(yes);
      });
      d.showModal(); d.querySelector(".caution-scroll").focus();
    });
  }
  window.addEventListener("hashchange", closeCaution);

  /* Shows visitors a few cards from a free deck before they decide whether to sign up. */
  async function showSamples(deckId) {
    const P = await loadPrompts(), el = $("#samples"), qs = (P[deckId] || []).slice(0, SAMPLES);
    if (!el || !qs.length) return;
    el.innerHTML = `<h2>Sample cards</h2><ol class="prompts">${qs.map(q => `<li>${esc(q)}</li>`).join("")}</ol>`;
  }
  document.addEventListener("click", e => {
    const a = e.target.closest("[data-join]"); if (!a) return;
    // The emailed link brings the person back to the page they came from.
    store.set("joinFrom", { hash: location.hash, create: a.dataset.join === "new" }); store.set("wantPlan", null);
  });

  /* ---------- Preferences ---------- */
  function applyPrefs() {
    const p = store.get("prefs", { light: false, large: false });
    document.documentElement.classList.toggle("light", !!p.light);
    document.documentElement.classList.toggle("large", !!p.large);
    $("#pref-theme").setAttribute("aria-pressed", String(!!p.light));
    $("#pref-text").setAttribute("aria-pressed", String(!!p.large));
  }
  function togglePref(k) { const p = store.get("prefs", {}); p[k] = !p[k]; store.set("prefs", p); applyPrefs(); }

  /* ---------- Planner state ---------- */
  const getPlan = () => store.get("plan", []);
  function setPlan(p) { store.set("plan", p); updatePlannerCount(); }
  function addToPlan(deckId, count) {
    const p = getPlan();
    if (p.some(x => x.deckId === deckId)) { toast("Already in your planner"); return; }
    p.push({ deckId, count: count || 5 }); setPlan(p); toast("Added to Session Planner");
  }
  function updatePlannerCount() {
    const n = getPlan().length, el = $("#planner-count");
    el.hidden = !n; el.textContent = n; el.setAttribute("aria-label", n + " decks in planner");
  }

  /* ---------- Router ---------- */
  function parseHash() {
    const h = location.hash.replace(/^#/, "") || "/";
    const [path, qs] = h.split("?");
    const params = new URLSearchParams(qs || "");
    const parts = path.split("/").filter(Boolean);
    return { path, parts, params };
  }
  function setQuery(params) {
    const { path } = parseHash();
    const q = params.toString();
    history.replaceState(null, "", "#" + path + (q ? "?" + q : ""));
  }
  const Finder = window.DeckFinder({ $, main, esc, plural, label, setTitle, toast, debounce, canOpen, onPlan, needsAccount, tierBadge, sensitiveBadge, DECKS, getCatalog: () => CATALOG });
  const ROUTES = {
    "": renderHome, find: Finder.render, library: renderLibrary, deck: renderDeck, search: renderSearch, categories: renderCategories,
    guided: renderGuided, arc: renderArc, therapist: renderTherapist, planner: renderPlanner, saved: renderSaved,
    history: renderHistory, pricing: renderPricing, account: renderAccount, about: renderAbout, contact: renderContact,
    terms: renderLegal, privacy: renderLegal, refunds: renderLegal
  };
  let lastPath = null;
  function route() {
    const r = parseHash();
    const fn = ROUTES[r.parts[0] || ""] || renderNotFound;
    const first = "/" + (r.parts[0] || "");
    document.querySelectorAll("#site-nav a").forEach(a => {
      const target = a.getAttribute("href").slice(1);
      const match = target === first || (first === "/deck" && target === "/library") || (first === "/arc" && target === "/guided");
      if (match) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    document.querySelectorAll(".menu").forEach(m => { const b = m.querySelector(".menu-btn"); if (b) b.classList.toggle("has-current", !!m.querySelector('a[aria-current="page"]')); });
    closeMenus();
    $("#site-nav").classList.remove("open"); $(".nav-toggle").setAttribute("aria-expanded", "false");
    const changedPage = r.path !== lastPath; lastPath = r.path;
    fn(r);
    if (changedPage) {
      window.scrollTo(0, 0);
      const h1 = $("h1", main); if (h1) { h1.setAttribute("tabindex", "-1"); h1.focus({ preventScroll: true }); }
    }
  }
  function setTitle(t) { document.title = t ? t + " · TherapyDecks" : "TherapyDecks"; }

  /* ---------- Shared renderers ---------- */
  function deckTile(d, opts = {}) {
    const arc = d.arcId ? ARCS[d.arcId] : null;
    return `<article class="tile">
      <h3><a class="stretch" href="#/deck/${esc(d.id)}">${esc(d.name)}</a></h3>
      <div class="badges">${tierBadge(d)}<span class="badge">${esc(label("audience", d.audience))}</span><span class="badge">${esc(label("intensity", d.intensity))}</span>${sensitiveBadge(d)}</div>
      <div class="meta">${plural(d.count, "prompt")} · ${esc(label("style", d.style))}${arc ? ` · Phase ${esc(d.phase)} of ${esc(arc.name)}` : ""}</div>
      ${opts.noActions ? "" : `<div class="tile-actions"><button class="btn btn-ghost btn-small" data-action="add-plan" data-deck="${esc(d.id)}">+ Planner</button></div>`}
    </article>`;
  }
  function arcTile(a) {
    const n = a.decks.reduce((s, id) => s + DECKS[id].count, 0);
    return `<article class="tile">
      <h3><a class="stretch" href="#/arc/${esc(a.id)}">${esc(a.name)}</a></h3>
      <div class="badges">${tierBadge(a)}<span class="badge">${esc(label("audience", a.audience))}</span>${sensitiveBadge(a)}</div>
      <div class="meta">${plural(a.decks.length, "phase")} · ${plural(n, "prompt")}</div>
    </article>`;
  }
  function selectField(id, lab, kind, values, current, allLabel) {
    return `<div class="field"><label for="${id}">${esc(lab)}</label><select id="${id}" data-param="${kind}">
      <option value="">${esc(allLabel || "Any")}</option>
      ${values.map(v => `<option value="${esc(v)}"${v === current ? " selected" : ""}>${esc(label(kind, v))}</option>`).join("")}
    </select></div>`;
  }
  const uniq = (arr, k) => [...new Set(arr.map(x => x[k]).filter(Boolean))];

  /* ---------- Home ---------- */
  function renderHome() {
    setTitle("");
    const st = standalone(), total = CATALOG.decks.reduce((s, d) => s + d.count, 0);
    main.innerHTML = `
      <section class="hero">
        <div>
          <span class="tag">Therapeutic question card decks</span>
          <h1 class="hero-title"><span class="strip strip-a">Better questions.</span> <span class="strip strip-b">Real talk.</span></h1>
          <p class="bubble">For clinicians, counselors, educators and facilitators.</p>
          <p class="lede">A digital library of reflective prompt decks you can draw from in the browser, on a laptop, tablet or phone.</p>
          <div class="actions"><a class="btn btn-primary" href="#/find">Help me choose a deck</a><a class="btn btn-secondary" href="#/library">Browse the library</a></div>
          <div class="stats">
            <div class="stat"><b>${fmt(st.length)}</b>decks</div>
            <div class="stat"><b>${fmt(CATALOG.arcs.length)}</b>guided arcs</div>
            <div class="stat"><b>${fmt(total)}</b>prompts</div>
          </div>
        </div>
        <div class="hero-cards" aria-hidden="true">
          <div class="pcard">What would it look like to let this feeling simply be here?</div>
          <div class="pcard">Which value do you want to lead with this week?</div>
          <div class="pcard">What has helped you get through a hard day before?</div>
        </div>
      </section>
      <h2>How it works</h2>
      <div class="grid">
        <div class="feature"><h3>Deck Finder</h3><p>Answer up to four quick questions and get a short list of <a href="#/find">decks that fit</a>.</p></div>
        <div class="feature"><h3>Deck Library</h3><p>Decks organized by audience, topic, and clinical style.</p></div>
        <div class="feature"><h3>Guided Decks</h3><p>Multi-phase arcs that move from opening up to carrying work forward.</p></div>
        <div class="feature"><h3>Session Planner</h3><p>Combine several decks, choose how many cards to draw from each, and get a random selection.</p></div>
        <div class="feature"><h3>In-room runner</h3><p>Full-screen, one card at a time, with the screen dimmed and nothing else on it.</p></div>
        <div class="feature"><h3>Search Prompts</h3><p>Find a specific question across every deck.</p></div>
        <div class="feature"><h3>Accessible by design</h3><p>Light mode, larger text, full keyboard control, and reduced motion support.</p></div>
      </div>
      <h2>Start free</h2>
      ${needsAccount() ? `<p>These decks are free with an account. <a href="#/account" data-join="new">Create one</a> to open them.</p>` : ""}
      <div class="grid">${st.filter(d => d.tier === "free").map(d => deckTile(d)).join("")}</div>`;
  }

  /* ---------- Library ---------- */
  const PAGE = 48;
  function renderLibrary({ params }) {
    setTitle("Deck Library");
    const all = CATALOG.decks;
    main.innerHTML = `
      <h1>Deck Library</h1>
      <p class="lede">Every deck, filterable by audience, clinical style, intensity, and plan. Not sure where to start? <a href="#/find">Let the finder help you choose</a>.</p>
      <form class="filters" role="search" onsubmit="return false">
        <div class="field grow"><label for="f-q">Deck name</label><input type="search" id="f-q" data-param="q" value="${esc(params.get("q") || "")}" placeholder="e.g. grief, ADHD, boundaries"></div>
        ${selectField("f-aud", "Audience", "audience", uniq(all, "audience"), params.get("audience"))}
        ${selectField("f-style", "Style", "style", uniq(all, "style"), params.get("style"))}
        ${selectField("f-int", "Intensity", "intensity", ["light", "moderate", "deep"], params.get("intensity"))}
        ${selectField("f-tier", "Plan", "tier", ["free", "mid", "premium"], params.get("tier"))}
        <div class="field"><label for="f-type">Show</label><select id="f-type" data-param="type">
          <option value="">Standalone decks</option>
          <option value="phases"${params.get("type") === "phases" ? " selected" : ""}>Guided arc phases</option>
          <option value="all"${params.get("type") === "all" ? " selected" : ""}>Everything</option>
        </select></div>
      </form>
      <p class="result-count" aria-live="polite" id="lib-count"></p>
      <div class="grid" id="lib-grid"></div>
      <div class="pager" id="lib-pager"></div>`;
    const draw = () => {
      const p = parseHash().params;
      const q = (p.get("q") || "").toLowerCase().trim(), type = p.get("type") || "";
      let list = all.filter(d => type === "all" ? true : type === "phases" ? !!d.arc : !d.arc);
      ["audience", "style", "intensity", "tier"].forEach(k => { const v = p.get(k); if (v) list = list.filter(d => d[k] === v); });
      if (q) list = list.filter(d => d.name.toLowerCase().includes(q) || (d.arc || "").toLowerCase().includes(q));
      const page = Math.max(1, +p.get("page") || 1), pages = Math.max(1, Math.ceil(list.length / PAGE));
      $("#lib-count").textContent = plural(list.length, "deck") + (pages > 1 ? ` · page ${page} of ${pages}` : "");
      $("#lib-grid").innerHTML = list.length ? list.slice((page - 1) * PAGE, page * PAGE).map(d => deckTile(d)).join("") : `<div class="empty">No decks match these filters.</div>`;
      $("#lib-pager").innerHTML = pages > 1 ? `
        <button class="btn btn-secondary btn-small" data-page="${page - 1}" ${page <= 1 ? "disabled" : ""}>Previous</button>
        <span class="muted">Page ${page} of ${pages}</span>
        <button class="btn btn-secondary btn-small" data-page="${page + 1}" ${page >= pages ? "disabled" : ""}>Next</button>` : "";
    };
    bindFilters(draw);
    $("#lib-pager").addEventListener("click", e => {
      const b = e.target.closest("[data-page]"); if (!b) return;
      const p = parseHash().params; p.set("page", b.dataset.page); setQuery(p); draw(); main.scrollIntoView();
    });
    draw();
  }
  function bindFilters(draw) {
    const update = el => { const p = parseHash().params; if (el.value) p.set(el.dataset.param, el.value); else p.delete(el.dataset.param); p.delete("page"); setQuery(p); draw(); };
    const deb = debounce(update, 200);
    main.querySelectorAll("[data-param]").forEach(el => {
      el.addEventListener(el.tagName === "SELECT" ? "change" : "input", () => (el.tagName === "SELECT" ? update(el) : deb(el)));
    });
  }

  /* ---------- Deck ---------- */
  async function renderDeck({ parts }) {
    const d = DECKS[parts[1]];
    if (!d) return renderNotFound();
    setTitle(d.name);
    const arc = d.arcId ? ARCS[d.arcId] : null;
    const open = canOpen(d), caution = cautionOf(d);
    main.innerHTML = `
      <p class="crumbs"><a href="#/library">Deck Library</a>${arc ? ` / <a href="#/arc/${esc(arc.id)}">${esc(arc.name)}</a>` : ""}</p>
      <div class="deck-head">
        <div>
          <h1>${esc(d.name)}</h1>
          <div class="badges">${tierBadge(d)}<span class="badge">${esc(label("audience", d.audience))}</span><span class="badge">${esc(d.ageRange)}</span><span class="badge">${esc(label("style", d.style))}</span><span class="badge">${esc(label("intensity", d.intensity))} intensity</span><span class="badge">${plural(d.count, "prompt")}</span></div>
          ${arc ? `<p class="muted">Phase ${esc(d.phase)} of the ${esc(arc.name)} guided arc.</p>` : ""}
        </div>
      </div>
      ${caution ? cautionBanner(caution) : d.contentNote ? `<div class="note"><strong>Content note.</strong> ${esc(d.contentNote)}</div>` : ""}
      ${open ? `${arc ? `<div id="places"></div>` : ""}
        <form class="filters" onsubmit="return false" aria-label="Start a session">
          <div class="field"><label for="d-n">Cards to draw</label><input type="number" id="d-n" min="1" max="${d.count}" value="${Math.min(10, d.count)}"></div>
          <div class="check"><input type="checkbox" id="d-shuf"${d.arc ? "" : " checked"}><label for="d-shuf">Shuffle${d.arc ? " (guided cards are written to run in order)" : ""}</label></div>
          <button class="btn btn-primary" id="d-run">Start session</button>
          <button class="btn btn-secondary" data-action="add-plan" data-deck="${esc(d.id)}">Add to planner</button>
        </form>
        <h2>All prompts</h2>
        <div id="d-prompts"><p class="loading">Loading prompts…</p></div>` : lockNote(d)}`;
    if (!open) { if ($("#samples")) showSamples(d.id); return; }
    if (arc) showPlaces(arc);
    const P = await loadPrompts();
    if (parseHash().parts[1] !== d.id) return;
    const qs = P[d.id] || [];
    const showPrompts = () => { const el = $("#d-prompts"); if (el) el.innerHTML = `<ol class="prompts">${qs.map(q => `<li>${esc(q)}</li>`).join("")}</ol>`; };
    if (!caution || cautionRead(caution)) showPrompts();
    else {
      $("#d-prompts").innerHTML = `<div class="empty"><p>The cards are hidden until you've read the caution for this deck.</p><button class="btn btn-primary" id="d-caution">Read the caution</button></div>`;
      const askFirst = async () => { if (await showCautions([caution]) && parseHash().parts[1] === d.id) showPrompts(); };
      $("#d-caution").onclick = askFirst;
      askFirst();
    }
    $("#d-run").addEventListener("click", async () => {
      const n = Math.max(1, Math.min(qs.length, +$("#d-n").value || 10));
      const items = [{ deckId: d.id, count: n }], all = cardsOf(d, qs), mix = $("#d-shuf").checked;
      const started = arc && !mix ? await Places.start(arc, items, d.name, { deckId: d.id })
        : await Runner.open((mix ? shuffle(all) : all).slice(0, n), d.name, items);
      if (started && $("#d-caution")) showPrompts();
    });
  }

  /* ---------- Search ---------- */
  async function renderSearch({ params }) {
    setTitle("Search Prompts");
    const all = CATALOG.decks;
    main.innerHTML = `
      <h1>Search Prompts</h1>
      <p class="lede">Find a specific question across every deck. All words must match.</p>
      <form class="filters" role="search" onsubmit="return false">
        <div class="field grow"><label for="s-q">Search</label><input type="search" id="s-q" data-param="q" value="${esc(params.get("q") || "")}" placeholder="e.g. body, younger self, boundary"></div>
        ${selectField("s-aud", "Audience", "audience", uniq(all, "audience"), params.get("audience"))}
        ${selectField("s-int", "Intensity", "intensity", ["light", "moderate", "deep"], params.get("intensity"))}
        ${selectField("s-tier", "Plan", "tier", ["free", "mid", "premium"], params.get("tier"))}
      </form>
      <p class="result-count" id="s-count" aria-live="polite">Loading prompts…</p>
      <ul class="hits" id="s-hits"></ul>
      <div class="pager" id="s-more"></div>`;
    const P = await loadPrompts();
    if (!SEARCH_INDEX) {
      SEARCH_INDEX = [];
      for (const d of all) (P[d.id] || []).forEach((q, i) => SEARCH_INDEX.push({ d, q, l: q.toLowerCase(), i }));
    }
    let shown = 50;
    const draw = () => {
      const p = parseHash().params;
      const terms = (p.get("q") || "").toLowerCase().split(/\s+/).filter(Boolean);
      if (!terms.length) { $("#s-count").textContent = `Search ${fmt(SEARCH_INDEX.length)} prompts.`; $("#s-hits").innerHTML = ""; $("#s-more").innerHTML = ""; return; }
      let hits = SEARCH_INDEX.filter(x => terms.every(t => x.l.includes(t)));
      ["audience", "intensity", "tier"].forEach(k => { const v = p.get(k); if (v) hits = hits.filter(x => x.d[k] === v); });
      $("#s-count").textContent = plural(hits.length, "matching prompt");
      const re = new RegExp("(" + terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "gi");
      $("#s-hits").innerHTML = hits.slice(0, shown).map(x => {
        const open = canOpen(x.d);
        return `<li><div>${open ? esc(x.q).replace(re, "<mark>$1</mark>") : `<span class="muted">${needsAccount() && x.d.tier === "free" ? "Prompt available with a free account" : `Prompt available on ${esc(label("tier", x.d.tier))}`}</span>`}</div>
          <div class="from">From <a href="#/deck/${esc(x.d.id)}">${esc(x.d.name)}</a> · ${tierBadge(x.d)}${sensitiveBadge(x.d)}</div></li>`;
      }).join("");
      $("#s-more").innerHTML = hits.length > shown ? `<button class="btn btn-secondary" id="s-more-btn">Show more</button>` : "";
      const mb = $("#s-more-btn"); if (mb) mb.onclick = () => { shown += 50; draw(); };
    };
    bindFilters(() => { shown = 50; draw(); });
    draw();
  }

  /* ---------- Categories ---------- */
  function renderCategories() {
    setTitle("Categories");
    const st = standalone();
    const group = k => { const m = {}; st.forEach(d => { m[d[k]] = (m[d[k]] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
    main.innerHTML = `
      <h1>Categories</h1>
      <p class="lede">Browse by clinical style or by who the deck is for.</p>
      <h2>Clinical style</h2>
      <div class="grid">${group("style").map(([k, n]) => `<article class="tile"><h3><a class="stretch" href="#/library?style=${esc(k)}">${esc(label("style", k))}</a></h3><p class="meta">${esc(STYLE_BLURB[k] || "")}</p><div class="meta">${plural(n, "deck")}</div></article>`).join("")}</div>
      <h2>Audience</h2>
      <div class="grid">${group("audience").map(([k, n]) => `<article class="tile"><h3><a class="stretch" href="#/library?audience=${esc(k)}">${esc(label("audience", k))}</a></h3><div class="meta">${plural(n, "deck")}</div></article>`).join("")}</div>
      <h2>Intensity</h2>
      <div class="grid">${["light", "moderate", "deep"].map(k => `<article class="tile"><h3><a class="stretch" href="#/library?intensity=${k}">${label("intensity", k)}</a></h3><div class="meta">${plural(st.filter(d => d.intensity === k).length, "deck")}</div></article>`).join("")}</div>`;
  }

  /* ---------- Guided ---------- */
  function renderGuided({ params }) {
    setTitle("Guided Decks");
    main.innerHTML = `
      <h1>Guided Decks</h1>
      <p class="lede">Each guided arc moves through phases in order, from opening up a theme to carrying the work forward. Cards within a phase build on each other and run in order. Run one phase per session, or take the opening cards of every phase. Your place is bookmarked, so the next session can carry on from there.</p>
      <form class="filters" role="search" onsubmit="return false">
        <div class="field grow"><label for="g-q">Arc name</label><input type="search" id="g-q" data-param="q" value="${esc(params.get("q") || "")}" placeholder="e.g. grief, anxiety, ACT"></div>
        ${selectField("g-aud", "Audience", "audience", uniq(CATALOG.arcs, "audience"), params.get("audience"))}
        ${selectField("g-tier", "Plan", "tier", ["free", "mid", "premium"], params.get("tier"))}
      </form>
      <p class="result-count" id="g-count" aria-live="polite"></p>
      <div class="grid" id="g-grid"></div>`;
    const draw = () => {
      const p = parseHash().params, q = (p.get("q") || "").toLowerCase().trim();
      let list = CATALOG.arcs;
      if (q) list = list.filter(a => a.name.toLowerCase().includes(q));
      ["audience", "tier"].forEach(k => { const v = p.get(k); if (v) list = list.filter(a => a[k] === v); });
      $("#g-count").textContent = plural(list.length, "guided arc");
      $("#g-grid").innerHTML = list.map(arcTile).join("") || `<div class="empty">No arcs match.</div>`;
    };
    bindFilters(draw); draw();
  }
  function renderArc({ parts }) {
    const a = ARCS[parts[1]];
    if (!a) return renderNotFound();
    setTitle(a.name);
    const decks = a.decks.map(id => DECKS[id]), open = canOpen(a), caution = cautionOf(a);
    const notes = [...new Set(decks.map(d => d.contentNote).filter(Boolean))];
    main.innerHTML = `
      <p class="crumbs"><a href="#/guided">Guided Decks</a></p>
      <h1>${esc(a.name)}</h1>
      <div class="badges">${tierBadge(a)}<span class="badge">${esc(label("audience", a.audience))}</span><span class="badge">${plural(decks.length, "phase")}</span></div>
      ${caution ? cautionBanner(caution) : notes.map(n => `<div class="note"><strong>Content note.</strong> ${esc(n)}</div>`).join("")}
      ${open ? `<div id="places"></div><form class="filters" onsubmit="return false" aria-label="Run the full arc">
          <div class="field"><label for="a-n">Cards per phase</label><input type="number" id="a-n" min="1" max="50" value="3"></div>
          <button class="btn btn-primary" id="a-run">Run full arc</button>
          <button class="btn btn-secondary" id="a-plan">Send all phases to planner</button>
        </form>` : lockNote(a)}
      <h2>Phases</h2>
      <ol class="phases">${decks.map(d => `<li><h3><a href="#/deck/${esc(d.id)}">${esc(d.name)}</a></h3>
        <div class="meta muted">${plural(d.count, "prompt")} · ${esc(label("intensity", d.intensity))} intensity</div>
        ${open ? `<div class="actions" style="margin:.5rem 0 0"><button class="btn btn-secondary btn-small" data-action="run-deck" data-deck="${esc(d.id)}">Run this phase</button></div>` : ""}</li>`).join("")}</ol>`;
    if (!open) { if ($("#samples")) showSamples(decks[0].id); return; }
    showPlaces(a);
    if (caution) showCautions([caution]);
    $("#a-run").onclick = () => {
      const n = Math.max(1, Math.min(50, Math.floor(+$("#a-n").value) || 3));
      Places.start(a, decks.map(d => ({ deckId: d.id, count: n })), a.name, { per: n });
    };
    $("#a-plan").onclick = () => {
      const n = Math.max(1, +$("#a-n").value || 3);
      store.set("planMode", "ordered");
      setPlan(decks.map(d => ({ deckId: d.id, count: n })));
      location.hash = "#/planner";
    };
  }

  /* ---------- Therapist practice ---------- */
  function renderTherapist() {
    setTitle("Therapist Practice");
    const list = CATALOG.decks.filter(d => d.collection === "therapist" && !d.arc);
    const arcs = CATALOG.arcs.filter(a => a.collection === "therapist");
    main.innerHTML = `
      <h1>Therapist Practice</h1>
      <p class="lede">Decks for clinicians: supervision, consultation groups, peer reflection, and your own practice. Use them to think through ethics, bias, rupture and repair, and sustainability.</p>
      <div class="grid">${arcs.map(arcTile).join("")}${list.map(d => deckTile(d)).join("")}</div>`;
  }

  /* ---------- Bookmarks: a saved place in a guided deck ---------- */
  // Bookmarks have fixed names, never typed ones, so no client details can end up in them.
  const MARKS = ["Star", "Moon", "Sun", "Cloud", "Leaf", "Wave", "Shell", "Kite", "Lantern", "Acorn", "Feather", "Pebble"];
  const markName = p => MARKS[p.mark - 1] + " bookmark";
  /* A place holds: deckId, the phase to start from; reached, how many cards are behind you in each phase;
     per, the cards per phase in a full-arc run (0 when reading straight through); left, how many of those
     are still to come in the current phase; done. size(id) gives the number of cards in a phase. */
  const Places = {
    size: id => PROMPTS && PROMPTS[id] ? PROMPTS[id].length : DECKS[id].count,
    from: (p, id) => p.reached[id] || 0,
    rest(p, id) { return Math.max(0, this.size(id) - this.from(p, id)); },
    fresh: (arc, deckId, per) => ({ arcId: arc.id, deckId: deckId || arc.decks[0], reached: {}, per: per || 0, left: per || 0, done: false }),
    // What to deal next, as session items: n cards onward, or the rest of the current pass through every phase.
    next(p, n) {
      const ids = ARCS[p.arcId].decks, items = [];
      ids.slice(Math.max(0, ids.indexOf(p.deckId))).forEach(id => {
        const count = Math.min(this.rest(p, id), p.per ? (id === p.deckId ? p.left : p.per) : n);
        if (count > 0) { items.push({ deckId: id, from: this.from(p, id), count }); n -= count; }
      });
      return items;
    },
    // Where the place stands with card m of the session on screen. passed holds cards already behind, swapped ones included.
    at(base, cards, m, passed) {
      const p = { ...base, reached: { ...base.reached }, at: Date.now() }, ids = ARCS[p.arcId].decks;
      const pass = (id, n) => { p.reached[id] = Math.max(p.reached[id] || 0, n); };
      Object.keys(passed).forEach(id => pass(id, passed[id]));
      cards.slice(0, m).forEach(c => pass(c.deckId, c.idx + 1));
      if (m < cards.length) {
        p.deckId = cards[m].deckId; pass(p.deckId, cards[m].idx);
        if (p.per) p.left = cards.slice(m).filter(c => c.deckId === p.deckId).length;
        return p;
      }
      // Session finished: a full-arc run starts its next pass, a straight read carries on from the last phase.
      const after = p.per ? ids : ids.slice(Math.max(0, ids.indexOf(cards.length ? cards[cards.length - 1].deckId : p.deckId)));
      const open = after.find(id => this.rest(p, id) > 0);
      if (open) { p.deckId = open; p.left = p.per; } else p.done = true;
      return p;
    },
    // Starts a guided session from the top of a phase or arc, with the first bookmark not in use.
    async start(arc, items, title, { deckId, per } = {}) {
      await loadPrompts();
      let place = null;
      try {
        const used = (await Data.listPlaces(arc.id)).map(p => p.mark), mark = MARKS.findIndex((x, i) => !used.includes(i + 1)) + 1;
        if (mark) place = { ...this.fresh(arc, deckId, per), mark };
        else toast("All 12 bookmarks for this deck are in use. Remove one to save your place.");
      } catch (e) { console.error(e); toast("Your place won't be saved this time. Your account couldn't be reached."); }
      return Runner.open(await buildCards(items, "ordered"), title, items, { place });
    },
    async resume(p, n) {
      await loadPrompts();
      const items = this.next(p, n);
      return Runner.open(await buildCards(items, "ordered"), ARCS[p.arcId].name, items, { place: p, onward: true });
    }
  };
  // Fills the "Pick up where you left off" box on a guided deck's page or on one of its phases.
  async function showPlaces(arc) {
    const box = $("#places"); if (!box) return;
    let list;
    try { list = (await Data.listPlaces(arc.id)).filter(p => MARKS[p.mark - 1] && DECKS[p.deckId]); }
    catch (e) { console.error(e); if (box.isConnected) box.innerHTML = `<p class="muted">Couldn't load your bookmarks. Reload the page to try again.</p>`; return; }
    if (!box.isConnected) return;
    if (!list.length) { box.innerHTML = `<p class="muted">Your place is bookmarked as you go, so you can pick up here next time.</p>`; return; }
    const straight = list.some(p => !p.per && !p.done);
    const where = p => {
      if (p.done) return "Every card done";
      const d = DECKS[p.deckId];
      return `Next: ${esc(d.name)}, card ${Math.min(Places.from(p, p.deckId) + 1, Places.size(p.deckId))} of ${Places.size(p.deckId)}${p.per ? `. Full arc, ${plural(p.per, "card")} per phase` : ""}`;
    };
    box.innerHTML = `<section class="places" aria-labelledby="places-h">
      <h2 id="places-h">Pick up where you left off</h2>
      ${straight ? `<div class="check"><label for="pl-n">Cards to draw</label><input type="number" id="pl-n" min="1" max="200" value="10"></div>` : ""}
      <ul class="plan-list">${list.map((p, i) => `<li><div class="name">${esc(markName(p))}<div class="muted">${where(p)}<br>Last used ${new Date(p.at).toLocaleDateString()}</div></div>
        ${p.done ? "" : `<button class="btn btn-primary btn-small" data-resume="${i}" aria-label="Continue from the ${esc(markName(p))}">Continue</button>`}
        <button class="btn btn-ghost btn-small" data-unmark="${i}" aria-label="Remove the ${esc(markName(p))}">Remove</button></li>`).join("")}</ul>
      <p class="muted">Every fresh start below gets its own bookmark, so you can use this deck with more than one client. Keep track of whose is whose in your own notes, not on this site.</p>
    </section>`;
    box.querySelectorAll("[data-resume]").forEach(b => b.onclick = () => {
      const n = $("#pl-n");
      Places.resume(list[+b.dataset.resume], Math.max(1, Math.min(200, Math.floor(n ? +n.value : 10) || 10)));
    });
    box.querySelectorAll("[data-unmark]").forEach(b => b.onclick = async () => {
      const p = list[+b.dataset.unmark];
      if (!(await ask(`Remove the ${markName(p)}? Its place in this deck will be lost.`, "Remove"))) return;
      try { await Data.deletePlace(p.id); await showPlaces(arc); } catch (e) { /* toast shown */ }
    });
  }

  /* ---------- Planner ---------- */
  // Session cards remember their deck and position. seq marks guided cards being read in order.
  const cardsOf = (d, qs) => qs.map((q, idx) => ({ q, deck: d.name, deckId: d.id, idx }));
  const inOrder = list => list.map(c => ({ ...c, seq: true }));
  async function buildCards(items, mode) {
    const P = await loadPrompts();
    const blocks = [];
    items.forEach(it => {
      const d = DECKS[it.deckId]; if (!d || !canOpen(d)) return;
      const qs = P[d.id] || [];
      // Guided arc phases are written to be read in order: take the first cards, unshuffled.
      const all = cardsOf(d, qs), from = it.from || 0;
      const cs = d.arc ? inOrder(all).slice(from, from + it.count) : shuffle(all).slice(0, it.count);
      if (d.arc) blocks.push(cs); else cs.forEach(c => blocks.push([c]));
    });
    // Mixed mode shuffles standalone cards but keeps each guided phase together and in order.
    return (mode === "mixed" ? shuffle(blocks) : blocks).flat();
  }
  /* Planned and saved sessions keep their own place in guided decks: each item's "from" is the number of cards
     already behind you in that phase. Regular decks are drawn at random, so they have no place to keep. */
  const isGuided = it => !!(DECKS[it.deckId] && DECKS[it.deckId].arc);
  const itemFrom = it => isGuided(it) ? Math.min(it.from || 0, Places.size(it.deckId)) : 0;
  const itemCount = it => isGuided(it) ? Math.min(+it.count || 0, Places.size(it.deckId) - itemFrom(it)) : +it.count || 0;
  const fromTop = items => items.map(({ from, ...it }) => it);
  // Moves the places in one list of items to match another, leaving the rest of the plan as it is.
  const withPlaces = (items, moved) => items.map(it => { const m = moved.find(x => x.deckId === it.deckId); return m && m.from != null ? { ...it, from: m.from } : it; });
  const itemPlace = it => itemFrom(it) >= Places.size(it.deckId) ? "every card done" : `next is card ${itemFrom(it) + 1} of ${Places.size(it.deckId)}`;
  // save(items) stores the new places; after() redraws the page once the session has ended.
  async function runItems(items, mode, title, save, after) {
    const cards = await buildCards(items, mode);
    if (!cards.length && items.some(it => itemFrom(it) > 0)) { toast("Every card here is done. Start over to run it again."); return; }
    Runner.open(cards, title, items, { track: items.some(isGuided) ? { items, save, after } : null });
  }
  function renderPlanner() {
    setTitle("Session Planner");
    const plan = getPlan(), mode = store.get("planMode", "mixed");
    const total = plan.reduce((s, x) => s + itemCount(x), 0);
    main.innerHTML = `
      <h1>Session Planner</h1>
      <p class="lede">Combine decks, choose how many cards to draw from each, then run the session or save it for later. Guided decks pick up where the last run stopped.</p>
      <div class="picker">
        <div class="field"><label for="p-find">Add a deck</label><input type="search" id="p-find" placeholder="Type a deck or arc name" autocomplete="off" aria-controls="p-results"></div>
        <ul class="picker-results" id="p-results" hidden></ul>
      </div>
      <h2>In this session</h2>
      ${plan.length ? `<ul class="plan-list">${plan.map((x, i) => {
        const d = DECKS[x.deckId]; if (!d) return "";
        return `<li><span class="name"><a href="#/deck/${esc(d.id)}">${esc(d.name)}</a> ${tierBadge(d)}${sensitiveBadge(d)}${itemFrom(x) ? `<span class="place-note">Your place: ${itemPlace(x)}. <button type="button" class="linkish" data-top="${i}" aria-label="Start ${esc(d.name)} over">Start over</button></span>` : ""}</span>
          <label class="check" for="pc-${i}">Cards <input type="number" id="pc-${i}" data-idx="${i}" min="1" max="${d.count}" value="${esc(x.count)}"></label>
          <button class="btn btn-ghost btn-small" data-move="${i}" data-dir="-1" ${i === 0 ? "disabled" : ""} aria-label="Move ${esc(d.name)} up">↑</button>
          <button class="btn btn-ghost btn-small" data-move="${i}" data-dir="1" ${i === plan.length - 1 ? "disabled" : ""} aria-label="Move ${esc(d.name)} down">↓</button>
          <button class="btn btn-ghost btn-small" data-remove="${i}" aria-label="Remove ${esc(d.name)}">Remove</button></li>`;
      }).join("")}</ul>
      <form class="filters" onsubmit="return false">
        <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="label">Card order</legend>
          <div class="check"><input type="radio" name="pm" id="pm-mixed" value="mixed" ${mode === "mixed" ? "checked" : ""}><label for="pm-mixed">Mix all decks together</label></div>
          <div class="check"><input type="radio" name="pm" id="pm-ord" value="ordered" ${mode === "ordered" ? "checked" : ""}><label for="pm-ord">Keep deck order</label></div>
        </fieldset>
        <p class="muted" style="margin:0 0 0 auto">${plural(total, "card")} total</p>
      </form>
      <div class="actions">
        <button class="btn btn-primary" id="p-run">Start session</button>
        <span class="field" style="flex-flow:row wrap;align-items:center;gap:.4rem"><label for="p-name" class="visually-hidden">Session name</label><input type="text" id="p-name" placeholder="Session name" maxlength="120" aria-describedby="p-name-note"><button class="btn btn-secondary" id="p-save">Save session</button></span>
        <button class="btn btn-ghost" id="p-clear">Clear planner</button>
      </div>
      <p class="muted" id="p-name-note">Name sessions by theme or date. Leave out client names and initials.</p>` : `<div class="empty">No decks yet. Add one above, or use “+ Planner” in the Deck Library.</div>`}`;

    const find = $("#p-find"), results = $("#p-results");
    const showResults = () => {
      const q = find.value.toLowerCase().trim();
      if (q.length < 2) { results.hidden = true; return; }
      const hits = CATALOG.decks.filter(d => d.name.toLowerCase().includes(q)).slice(0, 25);
      results.innerHTML = hits.length ? hits.map(d => `<li><button type="button" data-pick="${esc(d.id)}">${esc(d.name)} <span class="muted">· ${plural(d.count, "prompt")} · ${esc(label("tier", d.tier))}</span></button></li>`).join("") : `<li class="muted" style="padding:.5em">No matches</li>`;
      results.hidden = false;
    };
    find.addEventListener("input", debounce(showResults, 120));
    find.addEventListener("keydown", e => { if (e.key === "ArrowDown") { const b = $("button", results); if (b) { e.preventDefault(); b.focus(); } } });
    results.addEventListener("keydown", e => {
      const bs = [...results.querySelectorAll("button")], i = bs.indexOf(document.activeElement);
      if (e.key === "ArrowDown" && i < bs.length - 1) { e.preventDefault(); bs[i + 1].focus(); }
      if (e.key === "ArrowUp") { e.preventDefault(); (i > 0 ? bs[i - 1] : find).focus(); }
      if (e.key === "Escape") { results.hidden = true; find.focus(); }
    });
    results.addEventListener("click", e => {
      const b = e.target.closest("[data-pick]"); if (!b) return;
      const d = DECKS[b.dataset.pick];
      if (!canOpen(d)) { toast(whyLocked(d)); return; }
      addToPlan(d.id, Math.min(5, d.count)); renderPlanner(); $("#p-find").focus();
    });
    if (!plan.length) return;
    main.querySelectorAll("[data-idx]").forEach(inp => inp.addEventListener("change", () => {
      const p = getPlan(), d = DECKS[p[inp.dataset.idx].deckId];
      p[inp.dataset.idx].count = Math.max(1, Math.min(d.count, +inp.value || 1)); setPlan(p); renderPlanner();
    }));
    main.querySelectorAll("[data-remove]").forEach(b => b.onclick = () => { const p = getPlan(); p.splice(+b.dataset.remove, 1); setPlan(p); renderPlanner(); });
    main.querySelectorAll("[data-top]").forEach(b => b.onclick = () => { const p = getPlan(); delete p[+b.dataset.top].from; setPlan(p); renderPlanner(); $("#p-run").focus(); });
    main.querySelectorAll("[data-move]").forEach(b => b.onclick = () => {
      const p = getPlan(), i = +b.dataset.move, j = i + +b.dataset.dir; [p[i], p[j]] = [p[j], p[i]]; setPlan(p); renderPlanner();
    });
    main.querySelectorAll('input[name="pm"]').forEach(r => r.onchange = () => store.set("planMode", r.value));
    $("#p-run").onclick = () => runItems(getPlan(), store.get("planMode", "mixed"), "Planned session",
      async moved => setPlan(withPlaces(getPlan(), moved)),
      () => { if (parseHash().parts[0] !== "planner") return; const name = $("#p-name") ? $("#p-name").value : ""; renderPlanner(); if ($("#p-name")) { $("#p-name").value = name; $("#p-run").focus(); } });
    $("#p-save").onclick = async () => {
      const name = $("#p-name").value.trim() || "Session " + new Date().toLocaleDateString();
      const btn = $("#p-save"); btn.disabled = true;
      try { await Data.addSaved({ name, items: getPlan(), mode: store.get("planMode", "mixed") }); $("#p-name").value = ""; toast("Saved “" + name + "”"); }
      catch (e) { /* toast already shown */ }
      btn.disabled = false;
    };
    $("#p-clear").onclick = async () => { if (await ask("Clear every deck from the planner?", "Clear")) { setPlan([]); renderPlanner(); } };
  }

  /* ---------- Saved ---------- */
  function whereNote() {
    if (Data.remote) return `<p class="muted">Saved to your account and available on any device you sign in on.</p>`;
    if (Auth.enabled) return `<p class="muted">Saved in this browser only. <a href="#/account">Sign in</a> to keep it with your account.</p>`;
    return `<p class="muted">Saved in this browser only.</p>`;
  }
  async function renderSaved() {
    setTitle("Saved Sessions");
    main.innerHTML = `<h1>Saved Sessions</h1><p class="lede">Session plans you saved from the planner. Each run draws a fresh random set from regular decks and picks up where you left off in guided ones. If you use a plan with more than one client, save a copy for each so their places stay separate. Name copies by theme or number and leave out client names and initials.</p>${whereNote()}<div id="sv"><p class="loading">Loading…</p></div>`;
    let saved;
    try { saved = await Data.listSaved(); } catch (e) { $("#sv").innerHTML = `<div class="empty">Couldn't load saved sessions.</div>`; return; }
    if (parseHash().parts[0] !== "saved") return;
    $("#sv").innerHTML = saved.length ? `<table class="simple stack"><thead><tr><th scope="col">Session</th><th scope="col">Decks</th><th scope="col">Cards</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead><tbody>
        ${saved.map(s => `<tr><td><strong>${esc(s.name)}</strong><br><span class="muted">${new Date(s.created).toLocaleDateString()}</span></td>
          <td>${s.items.map(it => DECKS[it.deckId] ? esc(DECKS[it.deckId].name) + (itemFrom(it) ? ` <span class="muted">(${itemPlace(it)})</span>` : "") : "").filter(Boolean).join(", ")}</td>
          <td data-label="Cards">${s.items.reduce((a, b) => a + itemCount(b), 0)}</td>
          <td><div class="actions" style="margin:0"><button class="btn btn-primary btn-small" data-run="${esc(s.id)}">${s.items.some(itemFrom) ? "Continue" : "Run"}</button>${s.items.some(itemFrom) ? `<button class="btn btn-secondary btn-small" data-over="${esc(s.id)}">Start over</button>` : ""}<button class="btn btn-secondary btn-small" data-edit="${esc(s.id)}">Edit in planner</button><button class="btn btn-ghost btn-small" data-del="${esc(s.id)}">Delete</button></div></td></tr>`).join("")}
      </tbody></table>` : `<div class="empty">Nothing saved yet. Build a session in the <a href="#/planner">Session Planner</a> and choose “Save session.”</div>`;
    const find = id => saved.find(s => s.id === id);
    const run = (s, items) => runItems(items, s.mode, s.name, moved => Data.updateSavedItems(s.id, withPlaces(items, moved)),
      async () => { if (parseHash().parts[0] !== "saved") return; await renderSaved(); const b = [...main.querySelectorAll("[data-run]")].find(x => x.dataset.run === s.id); if (b) b.focus(); });
    main.querySelectorAll("[data-run]").forEach(b => b.onclick = () => { const s = find(b.dataset.run); run(s, s.items); });
    main.querySelectorAll("[data-over]").forEach(b => b.onclick = async () => {
      const s = find(b.dataset.over);
      if (!(await ask(`Start “${s.name}” over? Its place in the guided decks goes back to the first card.`, "Start over"))) return;
      const items = fromTop(s.items);
      try { await Data.updateSavedItems(s.id, items); } catch (e) { console.error(e); toast("Couldn't reach your account. Try again in a moment."); return; }
      s.items = items; run(s, items);
    });
    main.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => { const s = find(b.dataset.edit); setPlan(s.items.slice()); store.set("planMode", s.mode); location.hash = "#/planner"; });
    main.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => {
      if (!(await ask("Delete this saved session?", "Delete"))) return;
      try { await Data.deleteSaved(b.dataset.del); renderSaved(); } catch (e) { /* toast shown */ }
    });
  }

  /* ---------- History ---------- */
  async function renderHistory() {
    setTitle("Session History");
    main.innerHTML = `<h1>Session History</h1><p class="lede">A log of sessions you ran: when, which decks, and how many cards you went through. No prompts or notes are stored.</p>${whereNote()}<div id="hv"><p class="loading">Loading…</p></div>`;
    let h;
    try { h = await Data.listHistory(); } catch (e) { $("#hv").innerHTML = `<div class="empty">Couldn't load history.</div>`; return; }
    if (parseHash().parts[0] !== "history") return;
    $("#hv").innerHTML = h.length ? `<table class="simple"><thead><tr><th scope="col">When</th><th scope="col">Session</th><th scope="col">Cards seen</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead><tbody>
        ${h.map((x, i) => `<tr><td>${new Date(x.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</td><td><strong>${esc(x.title)}</strong><br><span class="muted">${esc((x.decks || []).join(", "))}</span></td><td>${x.seen} of ${x.total}</td>
          <td><button class="btn btn-secondary btn-small" data-again="${i}">Run again</button></td></tr>`).join("")}
      </tbody></table>
      <div class="actions"><button class="btn btn-ghost" id="h-clear">Clear history</button></div>` : `<div class="empty">No sessions yet.</div>`;
    main.querySelectorAll("[data-again]").forEach(b => b.onclick = async () => { const x = h[+b.dataset.again]; Runner.open(await buildCards(x.items, "mixed"), x.title, x.items); });
    const c = $("#h-clear"); if (c) c.onclick = async () => {
      if (!(await ask("Clear all session history?", "Clear"))) return;
      try { await Data.clearHistory(); renderHistory(); } catch (e) { /* toast shown */ }
    };
  }

  /* ---------- Pricing ---------- */
  function renderPricing() {
    setTitle("Pricing");
    const counts = t => ({ decks: standalone().filter(d => TIER_RANK[d.tier] <= TIER_RANK[t]).length, arcs: CATALOG.arcs.filter(a => TIER_RANK[a.tier] <= TIER_RANK[t]).length });
    const p = Auth.profile, mine = currentTier(), subscribed = p && ["trialing", "active", "past_due"].includes(p.subscription_status);
    const trialText = !p || !p.trial_used;
    const button = plan => {
      if (plan.id === "free" && needsAccount()) return `<a class="btn btn-secondary" href="#/account" data-join="new">Create a free account</a>`;
      if (plan.id === "free") return `<a class="btn btn-secondary" href="#/library">${mine === "free" ? "Browse the library" : "Included"}</a>`;
      if (!CFG.enforceTiers || !Auth.enabled) return `<button class="btn btn-primary" disabled>Coming soon</button>`;
      if (!Auth.user) return `<a class="btn btn-primary" href="#/account" data-plan="${plan.id}">${trialText ? "Start free trial" : "Subscribe"}</a>`;
      if (mine === plan.id && (subscribed || (p && p.comp))) return `<button class="btn btn-secondary" disabled>Your plan</button>`;
      if (p && p.comp) return `<button class="btn btn-secondary" disabled>${TIER_RANK[plan.id] < TIER_RANK[mine] ? "Included" : "Complimentary"}</button>`;
      if (subscribed) return `<button class="btn btn-primary" data-manage>Switch to ${esc(plan.name)}</button>`;
      return `<button class="btn btn-primary" data-checkout="${plan.id}">${trialText ? "Start 7-day free trial" : "Subscribe"}</button>`;
    };
    main.innerHTML = `
      <h1>Pricing</h1>
      <p class="lede">Browse the full library on any plan. Your plan sets which decks you can open and run, and every plan needs an account. Paid plans start with a free 7-day trial, no card needed. Cancel anytime.</p>
      <div class="plans">${CFG.plans.map(plan => {
        const c = counts(plan.id);
        return `<section class="plan${plan.id === "premium" ? " featured" : ""}" aria-labelledby="plan-${plan.id}">
          <h2 id="plan-${plan.id}" style="margin:0">${esc(plan.name)}</h2>
          <div class="price">${esc(plan.price)}<small>${esc(plan.period)}</small></div>
          <p class="muted">${esc(plan.blurb)}</p>
          <ul><li>${plan.id === "premium" ? "Every deck" : plural(c.decks, "deck")}</li><li>${plan.id === "premium" ? "Every guided arc" : plural(c.arcs, "guided arc")}</li><li>Session Planner and in-room runner</li>${plan.trial ? "<li>7-day free trial, no card needed</li>" : ""}</ul>
          ${button(plan)}
        </section>`;
      }).join("")}</div>
      ${subscribed ? `<p class="muted" style="margin-top:1.5rem">Change plans, update your card, or cancel from <a href="#/account">your account</a>.</p>` : ""}
      <p class="muted" style="margin-top:1rem">Subscriptions renew monthly until canceled. See the <a href="#/terms">Terms</a> and <a href="#/refunds">Refund Policy</a>.</p>`;
    main.querySelectorAll("[data-plan]").forEach(a => a.addEventListener("click", () => { store.set("wantPlan", a.dataset.plan); store.set("joinFrom", null); toast("Create an account or sign in first, then you'll go straight to checkout."); }));
    main.querySelectorAll("[data-checkout]").forEach(b => b.onclick = () => { b.disabled = true; b.textContent = "Opening checkout…"; Auth.billing({ plan: b.dataset.checkout }).finally(() => { b.disabled = false; }); });
    main.querySelectorAll("[data-manage]").forEach(b => b.onclick = () => Auth.billing({ action: "portal" }));
  }

  /* ---------- Account ---------- */
  // Unlocks the agreement box once both pages were opened. Runs again when the person comes back from the other tab.
  function syncAgree() {
    const box = $("#acc-agree"), lock = $("#acc-lock"); if (!box) return;
    const left = [["terms", "Terms of Service"], ["privacy", "Privacy Policy"]].filter(x => !Terms.opened(x[0])).map(x => x[1]);
    box.disabled = left.length > 0;
    if (left.length) box.checked = false;
    const text = left.length ? `Open the ${left.join(" and the ")} to unlock this box.` : "You've opened both. You can tick the box now.";
    if (lock.textContent !== text) lock.textContent = text;
  }
  window.addEventListener("storage", syncAgree);
  window.addEventListener("focus", syncAgree);
  document.addEventListener("visibilitychange", syncAgree);

  function renderAccount() {
    setTitle("Account");
    const t = currentTier();
    const planName = id => (CFG.plans.find(p => p.id === id) || {}).name || id;
    const from = store.get("joinFrom", null), creating = !!store.get("wantPlan", null) || !!(from && from.create); // came from a plan or a free deck
    let top;
    if (!Auth.enabled) {
      top = `<p class="lede">Accounts aren't connected yet. Everything you save stays in this browser.</p>`;
    } else if (!Auth.user) {
      top = `<p class="lede">You need an account to open decks, including the free ones. It also keeps your saved sessions and history with you on any device. No password needed: we email you a one-time link.</p>
        <form class="filters" id="acc-form" novalidate>
          <fieldset class="acc-mode"><legend class="visually-hidden">Do you have an account?</legend>
            <div class="check"><input type="radio" name="acc-mode" id="acc-in" value="in"${creating ? "" : " checked"}><label for="acc-in">Sign in</label></div>
            <div class="check"><input type="radio" name="acc-mode" id="acc-new" value="new"${creating ? " checked" : ""}><label for="acc-new">Create an account</label></div>
          </fieldset>
          <div class="field grow"><label for="acc-email">Email</label><input type="email" id="acc-email" autocomplete="email" required inputmode="email" aria-describedby="acc-msg"></div>
          <div class="check acc-agree" id="acc-agree-row"${creating ? "" : " hidden"}><input type="checkbox" id="acc-agree" disabled aria-describedby="acc-lock acc-msg"><label for="acc-agree">I am at least 18, I agree to the <a href="#/terms" target="_blank">Terms of Service</a>, and I have read the <a href="#/privacy" target="_blank">Privacy Policy</a>.</label></div>
          <p class="acc-lock" id="acc-lock" role="status"${creating ? "" : " hidden"}></p>
          <button class="btn btn-primary" id="acc-send" type="submit">${creating ? "Create my account" : "Email me a sign-in link"}</button>
        </form>
        <p id="acc-msg" role="status" aria-live="polite"></p>
        <p class="muted">Open the link in this same browser. Links expire after a short time; if one doesn't work, request a new one.</p>`;
    } else {
      const p = Auth.profile || { tier: "free" };
      const date = iso => new Date(iso).toLocaleDateString([], { month: "long", day: "numeric", year: "numeric" });
      let status = "";
      if (p.comp) status = "Complimentary access";
      else if (p.subscription_status === "trialing" && p.trial_ends_at) status = `Free trial ends ${date(p.trial_ends_at)}${p.needs_card ? ". Add a card to keep your plan after that." : ", then billing starts."}`;
      else if (p.subscription_status === "active" && p.current_period_end) status = `Renews ${date(p.current_period_end)}`;
      else if (p.subscription_status === "past_due") status = "Your last payment didn't go through. Update your card to keep your plan.";
      top = `<p class="lede">Signed in as <strong>${esc(Auth.user.email)}</strong>.</p>
        <div class="filters" style="flex-direction:column;align-items:flex-start;gap:.4rem">
          <div><span class="field"><span class="label">Your plan</span></span> <strong style="font-size:1.3em">${esc(planName(p.tier))}</strong></div>
          ${status ? `<p style="margin:0">${esc(status)}</p>` : ""}
          <div class="actions" style="margin:.4rem 0 0">
            ${p.comp ? "" : p.stripe_customer_id ? (p.needs_card ? `<button class="btn btn-primary acc-billing">Add a card</button> <button class="btn btn-secondary acc-billing">Change or cancel plan</button>` : `<button class="btn btn-primary acc-billing">Manage subscription</button>`) : `<a class="btn btn-primary" href="#/pricing">${p.trial_used ? "See plans" : "Start a free trial"}</a>`}
            <button class="btn btn-ghost" id="acc-out">Sign out</button>
          </div>
        </div>`;
    }
    main.innerHTML = `
      <h1>Account</h1>
      ${top}
      ${CFG.enforceTiers ? "" : `
      <h2>Plan preview</h2>
      <p>Subscriptions aren't connected yet, so every deck is open. Preview the site the way each plan will see it.</p>
      <form class="filters" onsubmit="return false">
        <div class="field"><label for="acc-tier">Preview as</label><select id="acc-tier">
          ${CFG.plans.map(p => `<option value="${p.id}"${p.id === t ? " selected" : ""}>${esc(p.name)}</option>`).join("")}
        </select></div>
      </form>`}
      <h2>Your data</h2>
      <p>${Data.remote ? "Saved sessions, history and bookmarks are stored in your account. Display settings and the current planner stay in this browser." : "Saved sessions, history, bookmarks, and display settings are stored in this browser only."}</p>
      <div class="actions"><button class="btn btn-secondary" id="acc-export">Download my data</button>${Data.remote ? "" : `<button class="btn btn-ghost" id="acc-wipe">Erase data on this device</button>`}</div>
      ${Data.remote ? `<p class="muted">To delete your account and everything in it, email <a href="mailto:${esc(CFG.contactEmail)}">${esc(CFG.contactEmail)}</a>.</p>` : ""}`;
    const s = $("#acc-tier"); if (s) s.onchange = () => { store.set("previewTier", s.value); toast("Previewing as " + label("tier", s.value)); };
    const form = $("#acc-form");
    const isNew = () => $("#acc-new").checked;
    const setMode = () => {
      $("#acc-agree-row").hidden = $("#acc-lock").hidden = !isNew();
      $("#acc-send").textContent = isNew() ? "Create my account" : "Email me a sign-in link";
      $("#acc-msg").textContent = "";
    };
    if (form) syncAgree();
    if (form) form.querySelectorAll('[name="acc-mode"]').forEach(r => r.addEventListener("change", setMode));
    if (form) form.addEventListener("submit", async e => {
      e.preventDefault();
      const create = isNew();
      const email = $("#acc-email").value.trim(), msg = $("#acc-msg"), btn = $("#acc-send");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = "Enter a valid email address."; $("#acc-email").focus(); return; }
      if (create && $("#acc-agree").disabled) { msg.textContent = "Open the Terms of Service and the Privacy Policy first. Then you can tick the box."; $("#acc-agree-row a").focus(); return; }
      if (create && !$("#acc-agree").checked) { msg.textContent = "To create an account, tick the box to agree to the Terms."; $("#acc-agree").focus(); return; }
      btn.disabled = true; msg.textContent = "Sending…";
      const { error } = await Auth.sendLink(email, create);
      btn.disabled = false;
      if (create && !error) Terms.ticked(email);
      // Supabase's answer when someone signs in with an email that has no account.
      if (!create && error && (error.code === "otp_disabled" || /signups not allowed/i.test(error.message))) {
        $("#acc-new").checked = true; setMode();
        msg.textContent = "There's no account for that email yet. Agree to the Terms to create one, or check the spelling.";
        ($("#acc-agree").disabled ? $("#acc-agree-row a") : $("#acc-agree")).focus(); return;
      }
      msg.textContent = error ? "Couldn't send the link: " + error.message : "Check your email for a sign-in link from TherapyDecks. It may take a minute, and it can land in spam.";
    });
    main.querySelectorAll(".acc-billing").forEach(b => b.onclick = () => Auth.billing({ action: "portal" }));
    const want = store.get("wantPlan", null);
    if (want && Auth.user && CFG.enforceTiers) { store.set("wantPlan", null); Auth.billing({ plan: want }); }
    const out = $("#acc-out"); if (out) out.onclick = async () => { await Auth.signOut(); toast("Signed out"); renderAccount(); };
    $("#acc-export").onclick = async () => {
      let saved = [], history = [], bookmarks = [];
      try { saved = await Data.listSaved(); history = await Data.listHistory(); bookmarks = await Data.listPlaces(); } catch (e) { return; }
      const data = { account: Auth.user ? Auth.user.email : null, plan: getPlan(), saved, history, bookmarks, prefs: store.get("prefs", {}) };
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      a.download = "therapydecks-my-data.json"; a.click(); URL.revokeObjectURL(a.href);
    };
    const wipe = $("#acc-wipe"); if (wipe) wipe.onclick = async () => {
      if (!(await ask("Erase saved sessions, history, bookmarks, planner, and settings on this device?", "Erase"))) return;
      ["plan", "saved", "history", "places", "prefs", "previewTier", "planMode", "cautions", "agreed", "opened", "joinFrom"].forEach(k => { try { localStorage.removeItem("td." + k); } catch (e) { /* ignore */ } });
      applyPrefs(); updatePlannerCount(); renderAccount(); toast("Erased");
    };
  }

  /* ---------- About / Contact / 404 ---------- */
  // Links such as #/about?at=care go straight to one section. Wait for the router's scroll to top.
  function scrollToSection(params) {
    const at = params.get("at"), h = at && document.getElementById("at-" + at);
    if (h) setTimeout(() => { h.setAttribute("tabindex", "-1"); h.scrollIntoView(); h.focus({ preventScroll: true }); }, 0);
  }
  function renderAbout({ params }) {
    setTitle("About");
    main.innerHTML = `
      <h1>About TherapyDecks</h1>
      <p class="lede">TherapyDecks is a digital library of therapeutic question card decks for clinicians, counselors, educators, and facilitators.</p>
      <p>Each deck is a bank of reflective prompts written to stand on its own: every card makes sense without the one before it, so you can shuffle, mix decks, or pull a single question mid-session. Guided arcs work differently: they move through a theme in phases, and the cards within each phase build on each other, so they run in order.</p>
      <p>TherapyDecks was built by Cort Craven and is part of <a href="https://creativemodecounseling.com/">Creative Mode Counseling</a>. The site is designed to work with a keyboard, a screen reader, larger text, and reduced motion.</p>
      <h2 id="at-care">Using prompts responsibly</h2>
      <p>Prompts are for general reflection. They are not assessment, diagnosis, or treatment, and they do not replace clinical judgment. Review a deck before using it with a client, especially decks marked Caution, with a content note or with deep intensity, and offer choice about which questions to answer.</p>
      <p>A deck marked Caution covers a topic that can cause strong distress. Read its caution and its cards first, leave out any that don't fit, and stay within your training. Tell people what the topic is before you begin, let anyone skip a card or stop, and have a plan for what you'll do if someone is distressed or at risk.</p>
      <p>TherapyDecks is not a crisis service. ${HELP_ALL}</p>`;
    scrollToSection(params);
  }
  function renderContact() {
    setTitle("Contact");
    main.innerHTML = `
      <h1>Contact</h1>
      <p class="lede">Questions, deck requests, or feedback on a prompt?</p>
      <p>Email <a href="mailto:${esc(CFG.contactEmail)}">${esc(CFG.contactEmail)}</a>.</p>
      <p class="muted">TherapyDecks is not a crisis service. If you are in crisis in the US, call or text 988.</p>`;
  }
  function renderLegal(r) {
    const page = (window.LEGAL || {})[r.parts[0]];
    if (!page) return renderNotFound();
    Terms.markOpened(r.parts[0]);
    setTitle(page.title);
    const other = [["terms", "Terms of Service"], ["privacy", "Privacy Policy"], ["refunds", "Refund Policy"]].filter(x => x[0] !== r.parts[0]);
    main.innerHTML = `<article class="legal"><h1>${esc(page.title)}</h1><p class="muted">Last updated ${esc(page.updated || window.LEGAL_UPDATED)}</p>${page.html}
      <p class="muted legal-more">Also see ${other.map(x => `<a href="#/${x[0]}">${x[1]}</a>`).join(" and ")}.</p></article>`;
  }
  /* ---------- Copy attribution ---------- */
  // Copying stays fully available (accessibility tools rely on selection); copied site text gets a source line.
  document.addEventListener("copy", e => {
    const t = e.target, tag = t && t.closest ? t.closest("input, textarea, [contenteditable]") : null;
    if (tag || !e.clipboardData) return;
    const sel = window.getSelection(); const text = sel ? sel.toString().trim() : "";
    if (text.length < 15) return;
    const node = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
    if (!node || !node.closest("#main, #runner")) return;
    const line = "From TherapyDecks \u00A9 Cort Craven. therapydecks.com";
    e.clipboardData.setData("text/plain", text + "\n\n" + line);
    e.preventDefault();
  });
  function renderNotFound() {
    setTitle("Not found");
    main.innerHTML = `<h1>Page not found</h1><p><a href="#/">Go to the home page</a> or <a href="#/library">browse the library</a>.</p>`;
  }

  /* ---------- Runner ---------- */
  const Runner = (() => {
    const el = $("#runner");
    let cards = [], i = 0, title = "", items = [], hidden = false, returnFocus = null, maxSeen = 0;
    let place = null, base = null, track = null, moved = null, onward = false, passed = {}, gone = [], undo = null, saving = Promise.resolve(), saveTimer = 0, saveFailed = false;
    // Resolves true once the session is on screen, false if there was nothing to draw or a caution was declined.
    async function open(list, t, its, opts = {}) {
      if (!list.length) { toast(needsAccount() ? "Create a free account or sign in to run a session" : "No cards to draw. Check your plan or deck access."); return false; }
      if (!(await showCautions((its || []).map(x => cautionOf(DECKS[x.deckId]))))) return false;
      cards = list; i = 0; title = t; items = its || []; hidden = false; maxSeen = 1;
      place = opts.place || null; base = null; track = opts.track || null; moved = null; onward = !!opts.onward; passed = {}; gone = []; undo = null; saveFailed = false; far = 0;
      if (place) { base = { ...place, reached: { ...place.reached } }; if (place.id) keepPlace(); }
      returnFocus = document.activeElement;
      el.hidden = false; document.body.style.overflow = "hidden";
      render(true);
      document.addEventListener("keydown", onKey);
      return true;
    }
    function close() {
      const left = place, t = track; // the bookmark, or the planned or saved session, this run was using
      if (t) { const changed = !!moved; flushPlace(); saving.then(() => { if (changed && !saveFailed) toast("Place saved for next time"); t.after(); }); }
      if (left) { flushPlace(); saving.then(() => { if (saveFailed) return; if (left.id) toast("Place saved: " + markName(left)); showPlaces(ARCS[left.arcId]); }); }
      logHistory();
      el.hidden = true; document.body.style.overflow = "";
      document.removeEventListener("keydown", onKey);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      if (returnFocus && returnFocus.focus) returnFocus.focus();
    }
    function logHistory() {
      if (!cards.length) return;
      const decks = [...new Set(cards.map(c => c.deck))];
      Data.addHistory({ at: Date.now(), title, decks, items, seen: Math.min(maxSeen, cards.length), total: cards.length }).catch(() => {});
      cards = [];
    }
    /* The bookmark follows the furthest card reached. A fresh start gets one only after its first card, so a quick look leaves nothing behind. */
    let far = 0;
    function keepPlace() {
      if (track) {
        const at = { ...passed };
        cards.slice(0, far + 1).forEach((c, k) => { if (c.seq) at[c.deckId] = Math.max(at[c.deckId] || 0, k < far ? c.idx + 1 : c.idx); });
        const now = track.items.map(it => isGuided(it) ? { ...it, from: Math.max(it.from || 0, at[it.deckId] || 0) } : it);
        if (!moved && !now.some((it, k) => (it.from || 0) !== (track.items[k].from || 0))) return;
        moved = now; clearTimeout(saveTimer); saveTimer = setTimeout(flushPlace, 700);
        return;
      }
      if (!place || !(place.id || far > 0 || Object.keys(passed).length)) return;
      Object.assign(place, Places.at(base, cards, far, passed), { id: place.id, mark: place.mark });
      clearTimeout(saveTimer); saveTimer = setTimeout(flushPlace, 700);
    }
    function flushPlace() {
      if (!saveTimer) return;
      clearTimeout(saveTimer); saveTimer = 0;
      const p = place, t = track, m = moved;
      // One save at a time, so the first one's id is known before the next.
      saving = saving.then(() => t ? t.save(m) : Data.savePlace(p)).then(() => { saveFailed = false; }, e => {
        console.error(e); if (!saveFailed) toast("Couldn't save your place. Check your connection."); saveFailed = true;
      });
    }
    document.addEventListener("visibilitychange", () => { if (document.hidden) flushPlace(); });
    /* Swap: a shuffled card is traded for a random one from the same deck. A guided card is left out and the
       cards after it move up, with the next unread card added at the end, so the order still holds. */
    function swap() {
      const c = cards[i]; if (!c || hidden) return;
      const before = { cards: cards.slice(), i, far, maxSeen, passed: { ...passed }, gone: gone.slice() };
      const used = x => cards.concat(gone).some(y => y.deckId === x.deckId && y.idx === x.idx);
      const pool = id => cardsOf(DECKS[id], PROMPTS[id] || []);
      let short = false;
      if (!c.seq) {
        const x = shuffle(pool(c.deckId).filter(y => !used(y)))[0];
        if (!x) { toast("No other cards left in this deck"); return; }
        cards[i] = x;
      } else {
        const last = onward && !place.per ? cards[cards.length - 1] : cards.filter(y => y.deckId === c.deckId).pop();
        let x = pool(last.deckId)[last.idx + 1];
        if (!x && onward && !place.per) {
          const ids = ARCS[place.arcId].decks, id = ids.slice(ids.indexOf(last.deckId) + 1).find(d => Places.rest(base, d) > 0);
          if (id) x = pool(id)[Places.from(base, id)];
        }
        if (!x && cards.length === 1) { toast("No other cards left in this phase"); return; }
        if (x) cards.splice(cards.indexOf(last) + 1, 0, { ...x, seq: true }); else short = true;
        cards.splice(i, 1);
        passed[c.deckId] = Math.max(passed[c.deckId] || 0, c.idx + 1);
        if (i < far) far--;
        maxSeen = Math.min(maxSeen, cards.length);
      }
      gone.push(c); undo = before;
      if (short) toast("No more cards in this phase to add, so the session is one card shorter");
      keepPlace(); render(true);
    }
    function undoSwap() {
      if (!undo) return;
      ({ cards, i, far, maxSeen, passed, gone } = undo); undo = null;
      keepPlace(); render(true);
    }
    function go(n) {
      i = Math.max(0, Math.min(cards.length, n)); hidden = false; undo = null;
      maxSeen = Math.max(maxSeen, Math.min(i + 1, cards.length));
      if (i > far) { far = i; keepPlace(); }
      render(true);
    }
    function render(enter) {
      const done = i >= cards.length, c = cards[i];
      el.innerHTML = `
        <div class="runner-top">
          <strong>${esc(title)}</strong><span class="spacer"></span>
          <span aria-live="polite">${done ? "Finished" : `Card ${i + 1} of ${cards.length}`}</span>
          ${el.requestFullscreen ? `<button class="rbtn" data-r="fs">${document.fullscreenElement ? "Exit full screen" : "Full screen"}</button>` : ""}
          <button class="rbtn" data-r="close">End session</button>
        </div>
        <div class="runner-stage">
          ${done ? `<div class="runner-done"><h2>That's the last card.</h2>${place ? `<p>${place.done ? "You've reached the end of this guided deck." : `Next time, continue from the ${esc(markName(place))}.`}</p>` : moved ? "<p>Your place in the guided cards is saved for next time.</p>" : ""}<div class="runner-controls"><button class="rbtn" data-r="prev">Back to last card</button><button class="rbtn primary" data-r="close">End session</button></div></div>`
          : `<div class="rcard${enter ? " enter" : ""}${hidden ? " dim" : ""}" aria-live="polite">
              <p class="q">${hidden ? "Card hidden" : esc(c.q)}</p>
              <div class="src">${esc(c.deck)}</div>${undo ? `<button class="undo" data-r="undo">Card swapped. Undo</button>` : ""}</div>`}
        </div>
        ${done ? "" : `<div class="runner-controls">
          <button class="rbtn" data-r="prev" ${i === 0 ? "disabled" : ""}>Previous</button>
          <button class="rbtn" data-r="hide" aria-pressed="${hidden}">${hidden ? "Show card" : "Hide card"}</button>
          <button class="rbtn" data-r="swap" ${hidden ? "disabled" : ""}>Swap card</button>
          <button class="rbtn primary" data-r="next">${i === cards.length - 1 ? "Finish" : "Next card"}</button>
        </div>
        <p class="hint">Keyboard: → or Space for next, ← for previous, H to hide, S to swap, Esc to end.${place ? ` Your place: ${esc(markName(place))}.` : ""}</p>`}`;
      const f = el.querySelector('[data-r="next"]') || el.querySelector('[data-r="close"]:last-of-type');
      if (f) f.focus({ preventScroll: true });
    }
    function onKey(e) {
      if (el.hidden) return;
      // Space presses the button in focus, except on "Next card", where it moves on either way.
      const btn = e.key === " " && document.activeElement && document.activeElement.closest("#runner [data-r]");
      if (btn && btn.dataset.r !== "next") return;
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if ((e.key === "ArrowRight" || e.key === " ") && i < cards.length) { e.preventDefault(); go(i + 1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); go(i - 1); }
      else if (e.key.toLowerCase() === "h" && i < cards.length) { hidden = !hidden; render(false); }
      else if (e.key.toLowerCase() === "s" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) swap();
      else if (e.key === "Tab") { // keep focus inside the dialog
        const f = [...el.querySelectorAll("button:not([disabled])")]; if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-r]"); if (!b) return;
      const a = b.dataset.r;
      if (a === "next") go(i + 1);
      else if (a === "prev") go(i - 1);
      else if (a === "hide") { hidden = !hidden; render(false); }
      else if (a === "swap") swap();
      else if (a === "undo") undoSwap();
      else if (a === "close") close();
      else if (a === "fs") {
        const p = document.fullscreenElement ? document.exitFullscreen() : (el.requestFullscreen ? el.requestFullscreen() : null);
        if (p && p.then) p.then(() => render(false)).catch(() => toast("Full screen isn't available here"));
      }
    });
    // The browser's Back button changes the page underneath, so end the session instead of leaving it on top.
    window.addEventListener("hashchange", () => { if (!el.hidden) close(); });
    return { open };
  })();

  /* ---------- Global events ---------- */
  main.addEventListener("click", async e => {
    const b = e.target.closest("[data-action]"); if (!b) return;
    const d = DECKS[b.dataset.deck];
    if (b.dataset.action === "add-plan") {
      if (!canOpen(d)) { toast(whyLocked(d)); return; }
      addToPlan(d.id, Math.min(5, d.count));
    }
    if (b.dataset.action === "run-deck") {
      Places.start(ARCS[d.arcId], [{ deckId: d.id, count: d.count }], d.name, { deckId: d.id });
    }
  });
  $("#pref-theme").onclick = () => togglePref("light");
  $("#pref-text").onclick = () => togglePref("large");
  // Dropdown menus (More, Display): click to open, Escape or outside click to close.
  function closeMenus(except) {
    document.querySelectorAll(".menu-btn[aria-expanded='true']").forEach(b => { if (b !== except) b.setAttribute("aria-expanded", "false"); });
  }
  document.querySelectorAll(".menu-btn").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation();
    const open = b.getAttribute("aria-expanded") !== "true";
    closeMenus(b); b.setAttribute("aria-expanded", String(open));
    if (open) { const first = b.nextElementSibling.querySelector("a, button"); if (first) first.focus(); }
  }));
  document.addEventListener("click", e => { if (!e.target.closest(".menu")) closeMenus(); });
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    const open = document.querySelector(".menu-btn[aria-expanded='true']");
    if (open) { e.preventDefault(); closeMenus(); open.focus(); }
  });
  document.addEventListener("focusin", e => { if (!e.target.closest(".menu")) closeMenus(); });
  $(".nav-toggle").onclick = e => { const n = $("#site-nav"), o = !n.classList.contains("open"); n.classList.toggle("open", o); e.currentTarget.setAttribute("aria-expanded", String(o)); };
  window.addEventListener("hashchange", route);

  applyPrefs();
  updatePlannerCount();
  async function afterCheckout() {
    const url = new URL(location.href);
    if (url.searchParams.get("checkout") !== "success") return;
    url.searchParams.delete("checkout");
    history.replaceState(null, "", url.pathname + url.search + location.hash);
    if (!Auth.user) return;
    toast("Setting up your plan…");
    for (let i = 0; i < 15; i++) {
      const p = await Auth.loadProfile();
      if (p && p.subscription_status) break;
      await new Promise(r => setTimeout(r, 2000));
    }
    route();
    toast(Auth.profile && Auth.profile.tier !== "free" ? "You're on " + label("tier", Auth.profile.tier) + ". Enjoy!" : "Payment received. Your plan will update in a moment; refresh if it doesn't.");
  }
  Promise.all([loadCatalog(), Auth.init()]).then(route).then(afterCheckout).catch(() => { main.innerHTML = `<h1>Something went wrong</h1><p>The deck catalog didn't load. Refresh the page to try again.</p>`; });
})();
