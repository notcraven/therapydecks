/* Deck Finder: four short questions that point to a few well-matched decks.
   Topic tags and descriptions live in finder-data.js. Answers stay in memory only: nothing is stored or sent. */
window.DeckFinder = function (ctx) {
  "use strict";
  const { $, main, esc, plural, label, setTitle, canOpen, onPlan, needsAccount, tierBadge, sensitiveBadge, DECKS, getCatalog } = ctx;
  const F = window.FINDER;
  const TOPIC = Object.fromEntries(F.topics.map(t => [t.id, t]));
  const MAX_TOPICS = 3, FIRST_SHOWN = 6, MOST_SHOWN = 12;

  const WHO = [
    { id: "me", label: "Just me", hint: "Questions to reflect on or write about", fits: ["adults"], and: ["all"], phrase: "you" },
    { id: "adult", label: "An adult client", hint: "One-to-one work", fits: ["adults"], and: ["all"], phrase: "an adult client" },
    { id: "young", label: "A young adult", hint: "Ages 18 to 24", fits: ["young_adults"], and: ["all", "adults"], phrase: "a young adult" },
    { id: "senior", label: "An older adult", hint: "Ages 65 and up", fits: ["seniors"], and: ["all", "adults"], phrase: "an older adult" },
    { id: "teen", label: "A teen", hint: "Ages 13 to 17", fits: ["teens"], and: ["all", "young_adults"], phrase: "a teen" },
    { id: "kid", label: "A child", hint: "Ages 6 to 12", fits: ["kids"], and: [], phrase: "a child" },
    { id: "couple", label: "A couple", hint: "Partners answering together", fits: ["couples"], and: ["all", "adults"], phrase: "a couple" },
    { id: "family", label: "A family", hint: "Parents, children or siblings", fits: ["family"], and: ["all"], phrase: "a family" },
    { id: "group", label: "A group", hint: "Workshops, classes and groups", fits: [], and: ["all", "adults"], phrase: "a group" },
    { id: "clinician", label: "My clinical practice", hint: "For therapists reflecting on their own work", fits: ["therapists"], and: [], phrase: "your clinical practice" }
  ];
  const DEPTH = [
    { id: "light", label: "Keep it light", hint: "Easy to answer, good for warming up", at: 0 },
    { id: "moderate", label: "Some depth", hint: "Thoughtful, with room to stay near the surface", at: 1 },
    { id: "deep", label: "Go deep", hint: "For when there's trust, time and support", at: 2 },
    { id: "any", label: "No preference", hint: "Show the best match at any depth" }
  ];
  const FORMAT = [
    { id: "deck", label: "Pick-and-mix cards", hint: "Shuffle, pull one question or fill a single session" },
    { id: "arc", label: "A guided series", hint: "Phases in order, over several sessions" },
    { id: "any", label: "Either one", hint: "Show both kinds" }
  ];
  const by = (list, id) => list.find(x => x.id === id);

  let S = {};
  const reset = () => { S = { who: null, topics: [], depth: null, format: null, openOnly: false, more: false }; };
  reset();

  /* ---------- Matching ---------- */
  let items = null;
  function allItems() {
    if (items) return items;
    const AT = { light: 0, moderate: 1, deep: 2 };
    const make = (x, kind, parts) => {
      const [desc, main_, also] = F.decks[x.id] || ["", "", ""];
      return {
        id: x.id, x, kind, desc, main: main_.split(" ").filter(Boolean), also: also.split(" ").filter(Boolean),
        audience: x.audience, style: parts[0].style,
        ages: parts.map(d => d.ageRange),
        depth: parts.reduce((s, d) => s + AT[d.intensity], 0) / parts.length,
        note: parts.some(d => d.contentNote)
      };
    };
    const c = getCatalog();
    items = c.decks.filter(d => !d.arc).map(d => make(d, "deck", [d]))
      .concat(c.arcs.map(a => make(a, "arc", a.decks.map(id => DECKS[id]))));
    return items;
  }
  function suits(it, whoId) {
    const w = by(WHO, whoId);
    if (whoId === "kid") return it.audience === "kids" || F.kidsOk.includes(it.id);
    if (!w.fits.includes(it.audience) && !w.and.includes(it.audience)) return whoId === "teen" && it.id === "feelings-in-literal";
    // Decks tagged for every audience can still be written for adults, so check the age range too.
    if (whoId === "teen" && it.audience !== "teens") return !it.ages.includes("Adults 18+") && !F.notTeens.includes(it.id);
    if (whoId === "family" && it.audience === "all") return !it.ages.includes("Adults 18+");
    if (whoId === "young") return !it.main.includes("age") && it.id !== "the-settling-years";
    return true;
  }
  function topicScore(it, t) {
    const i = it.main.indexOf(t);
    return i === 0 ? 10 : i > 0 ? 8 : it.also.includes(t) ? 4 : 0;
  }
  function rank(s) {
    const w = by(WHO, s.who), depth = by(DEPTH, s.depth || "any").at, out = [];
    for (const it of allItems()) {
      if (!suits(it, s.who)) continue;
      const hits = s.topics.filter(t => topicScore(it, t) > 0);
      if (!hits.length) continue;
      let n = hits.reduce((sum, t) => sum + topicScore(it, t), 0);
      if (w.fits.includes(it.audience)) n += s.who === "me" || s.who === "adult" ? 1 : 7;
      if (s.who === "group" && ["small_talk", "absurd"].includes(it.style)) n += 3;
      if (depth != null) n += 3 - 4 * Math.abs(it.depth - depth);
      if (s.format && s.format !== "any") n += it.kind === s.format ? 5 : -5;
      out.push({ it, n, hits });
    }
    out.sort((a, b) => b.n - a.n || onPlan(b.it.x) - onPlan(a.it.x) || a.it.x.name.localeCompare(b.it.x.name));
    // Every topic picked gets at least one deck that is mainly about it on the first screen.
    s.topics.forEach(t => {
      const covers = r => r.it.main.includes(t);
      const i = out.findIndex(covers);
      if (i >= FIRST_SHOWN) out.splice(FIRST_SHOWN - 2, 0, out.splice(i, 1)[0]);
    });
    // With no format preference, make sure the first screen shows both kinds when both exist.
    if (!s.format || s.format === "any") {
      const first = out.slice(0, FIRST_SHOWN), kind = first[0] && first[0].it.kind;
      if (first.length === FIRST_SHOWN && first.every(r => r.it.kind === kind)) {
        const i = out.findIndex(r => r.it.kind !== kind);
        if (i > 0) out.splice(FIRST_SHOWN - 1, 0, out.splice(i, 1)[0]);
      }
    }
    return out;
  }
  const available = whoId => {
    const set = new Set();
    // Offer a topic only when some deck is mainly about it. Children have few decks, so related ones count too.
    allItems().forEach(it => { if (suits(it, whoId)) (whoId === "kid" ? it.main.concat(it.also) : it.main).forEach(t => set.add(t)); });
    // Working on abuse with both people in the room can raise the risk, so it isn't offered here.
    if (whoId === "couple" || whoId === "family") set.delete("harm");
    return set;
  };

  /* ---------- Reading typed words ---------- */
  const STOP = new Set("a an and any are as at be been being but by can cannot client clients do does dont don't feel feeling feels felt for from get gets getting had has have he help her him his how i i'm im in is it it's its just like lot me more my need of on or our out really she since so some someone something that the their them they this to too very want wants was we what when who why with would you your".split(" "));
  const CRISIS = /suicid|kill(ing)? (my|him|her|them)sel|end(ing)? (my|his|her|their) (own )?life|self[\s-]?harm|cutting (my|him|her|them)sel|hurt(ing)? (my|him|her|them)sel|want(s|ed)? to die|overdos/i;
  const HARM = /abus(e|ed|ive|er|ing)\b|domestic violence|hits? me|hitting me|hurts me|afraid of (my|him|her)/i;
  function readWords(text) {
    const low = text.toLowerCase().replace(/[’]/g, "'");
    const words = low.split(/[^a-z']+/).filter(w => w.length > 1 && !STOP.has(w));
    const found = F.topics.map(t => {
      const terms = (t.label + " " + t.words).toLowerCase().split(/[^a-z']+/).filter(Boolean);
      const n = words.filter(w => terms.some(k => k === w || (w.length > 2 && k.startsWith(w)))).length;
      return { id: t.id, n };
    }).filter(x => x.n);
    const flat = " " + low.replace(/[^a-z']+/g, " ").trim() + " ";
    const gap = F.gaps.find(g => g.words.some(w => flat.includes(" " + w + " ")));
    if (gap) gap.topics.forEach(id => { if (!found.some(f => f.id === id)) found.push({ id, n: 1 }); });
    return { any: words.length > 0, topics: found.map(f => f.id), gap, crisis: CRISIS.test(low), harm: HARM.test(low) };
  }

  /* ---------- Notes ---------- */
  const CRISIS_NOTE = `<div class="note"><strong>If someone may be in danger, please get live support first.</strong> In the US, call or text <a href="tel:988">988</a> any time. If danger is immediate, call 911. Outside the US, contact your local emergency number. These decks aren't made for a crisis.</div>`;
  const HARM_NOTE = `<div class="note"><strong>If someone is hurting or controlling you:</strong> in the US, the National Domestic Violence Hotline is free and confidential at <a href="tel:18007997233">1-800-799-7233</a>. If your device may be watched, use a safer one.</div>`;

  /* ---------- Screens ---------- */
  const lastStep = () => (S.who === "clinician" ? 2 : 4);
  const go = step => { location.hash = "#/find" + (step === 1 ? "" : "/" + step); };
  function head(step, title, lede) {
    const total = lastStep();
    return `<p class="crumbs">Find a deck · Step ${step} of ${total}</p>
      <div class="find-bar" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<span${i < step ? ' class="on"' : ""}></span>`).join("")}</div>
      <h1>${esc(title)}</h1>${lede ? `<p class="lede">${lede}</p>` : ""}`;
  }
  const backButton = step => (step > 1 ? `<button class="btn btn-ghost" data-back="${step - 1}">Back</button>` : "");
  function choices(list, current) {
    return `<div class="find-choices">${list.map(o => `<button type="button" class="find-choice" data-pick="${o.id}" aria-pressed="${o.id === current}"><b>${esc(o.label)}</b><span>${esc(o.hint)}</span></button>`).join("")}</div>`;
  }
  function onPick(fn) {
    main.querySelectorAll("[data-pick]").forEach(b => { b.onclick = () => fn(b.dataset.pick); });
    main.querySelectorAll("[data-back]").forEach(b => { b.onclick = () => go(+b.dataset.back); });
  }

  function stepWho() {
    main.innerHTML = head(1, "Who is this for?", "Answer a few quick questions and get a short list of decks that fit. Your answers stay on this page and aren't saved.") + choices(WHO, S.who);
    onPick(id => {
      if (S.who !== id) { const ok = available(id); S.topics = S.topics.filter(t => ok.has(t)); S.more = false; }
      S.who = id; if (id === "clinician") { S.depth = null; S.format = null; }
      go(2);
    });
  }

  function stepTopics() {
    const ok = available(S.who), clin = S.who === "clinician", w = by(WHO, S.who);
    const groups = F.groups.map((name, i) => ({ name, list: F.topics.filter(t => t.g === i && ok.has(t.id)) })).filter(g => g.list.length);
    main.innerHTML = head(2, clin ? "What do you want to think through?" : "What do you want to focus on?", `Pick up to ${MAX_TOPICS}. ${clin ? "" : "Type a few words if you'd like to narrow the list."}`) + `
      ${clin ? "" : `<div class="field find-search"><label for="find-q">In your own words</label><input type="search" id="find-q" autocomplete="off" maxlength="200" placeholder="${S.who === "kid" ? "e.g. new school, scared at night" : "e.g. can't sleep, new job, my dad"}" aria-describedby="find-q-note"><small id="find-q-note" class="muted">Leave out names. What you type isn't stored or sent anywhere.</small></div>
      <button class="btn btn-ghost btn-small find-unsure" id="find-unsure">Not sure yet? Get easy starters</button>`}
      <div id="find-notes" aria-live="polite"></div>
      ${groups.map(g => `<fieldset class="find-group"><legend>${esc(g.name)}</legend><div class="find-chips">${g.list.map(t => `<button type="button" class="find-chip" data-topic="${t.id}" aria-pressed="false">${esc(t.label)}</button>`).join("")}</div></fieldset>`).join("")}
      <div class="find-foot"><p id="find-count" class="muted" aria-live="polite"></p><div class="actions">${backButton(2)}<button class="btn btn-primary" id="find-next">${clin ? "Show my decks" : "Continue"}</button></div></div>`;
    const chips = [...main.querySelectorAll("[data-topic]")];
    const sync = () => {
      const full = S.topics.length >= MAX_TOPICS;
      chips.forEach(c => { const on = S.topics.includes(c.dataset.topic); c.setAttribute("aria-pressed", String(on)); c.setAttribute("aria-disabled", String(full && !on)); });
      $("#find-count").textContent = S.topics.length ? `${S.topics.length} of ${MAX_TOPICS} picked: ${S.topics.map(t => TOPIC[t].label).join(", ")}` : "Nothing picked yet";
      $("#find-next").disabled = !S.topics.length;
    };
    chips.forEach(c => { c.onclick = () => {
      const t = c.dataset.topic;
      if (S.topics.includes(t)) S.topics = S.topics.filter(x => x !== t);
      else if (S.topics.length < MAX_TOPICS) S.topics.push(t);
      else { ctx.toast(`Up to ${MAX_TOPICS}. Tap a picked topic to remove it.`); return; }
      S.more = false; sync();
    }; });
    const q = $("#find-q");
    if (q) q.addEventListener("input", ctx.debounce(() => {
      if (!q.isConnected) return;
      const r = readWords(q.value), show = r.topics.filter(t => ok.has(t)), missing = r.topics.filter(t => !ok.has(t) && TOPIC[t].g !== 7);
      const narrowing = r.any && show.length > 0;
      chips.forEach(c => { c.hidden = narrowing && !show.includes(c.dataset.topic) && !S.topics.includes(c.dataset.topic); });
      main.querySelectorAll(".find-group").forEach(g => { g.hidden = ![...g.querySelectorAll("[data-topic]")].some(c => !c.hidden); });
      const notes = [];
      if (r.crisis) notes.push(CRISIS_NOTE);
      if (r.harm) notes.push(HARM_NOTE);
      if (r.gap && show.length) notes.push(`<p class="find-msg">There's no deck made for ${esc(r.gap.name)} yet. These topics come closest.</p>`);
      else if (narrowing) notes.push(`<p class="find-msg">Showing topics that match your words. Clear the box to see them all.</p>`);
      else if (missing.length) notes.push(`<p class="find-msg">There's no deck about ${esc(TOPIC[missing[0]].label.toLowerCase().replace("adhd", "ADHD").replace("ocd", "OCD").replace("lgbtq", "LGBTQ"))} for ${esc(w.phrase)} yet. Here's everything else.</p>`);
      else if (r.any && q.value.trim().length > 3) notes.push(`<p class="find-msg">No topic matches those words. Try a different word, or pick from the list.</p>`);
      $("#find-notes").innerHTML = notes.join("");
    }, 200));
    $("#find-next").onclick = () => go(clin ? "results" : 3);
    const u = $("#find-unsure"); if (u) u.onclick = () => { S.topics = ["start"]; S.more = false; go(3); };
    onPick(() => {}); sync();
  }

  function stepDepth() {
    main.innerHTML = head(3, "How deep do you want to go?", "") + choices(DEPTH, S.depth) + `<div class="actions">${backButton(3)}</div>`;
    onPick(id => { S.depth = id; S.more = false; go(4); });
  }
  function stepFormat() {
    main.innerHTML = head(4, "How will you use it?", "") + choices(FORMAT, S.format) + `<div class="actions">${backButton(4)}</div>`;
    onPick(id => { S.format = id; S.more = false; go("results"); });
  }

  function card(r, top) {
    const { it, hits } = r, x = it.x, arc = it.kind === "arc", href = (arc ? "#/arc/" : "#/deck/") + x.id;
    const facts = arc ? `Guided series · ${plural(x.decks.length, "phase")}, in order` : `Pick-and-mix cards · ${plural(x.count, "prompt")}`;
    const depth = label("intensity", it.depth < .5 ? "light" : it.depth < 1.5 ? "moderate" : "deep");
    return `<article class="tile find-result${top ? " find-top" : ""}">
      ${top ? `<span class="find-flag">Best match</span>` : ""}
      <h3><a class="stretch" href="${esc(href)}">${esc(x.name)}</a></h3>
      <div class="badges">${tierBadge(x)}<span class="badge">${esc(label("audience", x.audience))}</span><span class="badge">${esc(depth)}</span>${sensitiveBadge(x)}</div>
      <p class="find-desc">${esc(it.desc)}</p>
      <div class="meta">${facts}</div>
      <div class="meta">Fits: ${hits.map(t => esc(TOPIC[t].label)).join(", ")}${it.note && !sensitiveBadge(x) ? " · Has a content note" : ""}</div>
      ${!arc && canOpen(x) ? `<div class="tile-actions"><button class="btn btn-ghost btn-small" data-action="add-plan" data-deck="${esc(x.id)}">+ Planner</button></div>` : ""}
    </article>`;
  }
  function results() {
    const all = rank(S), locked = all.some(r => !onPlan(r.it.x)), pool = S.openOnly ? all.filter(r => onPlan(r.it.x)) : all;
    const shown = pool.slice(0, S.more ? MOST_SHOWN : FIRST_SHOWN), w = by(WHO, S.who), clin = S.who === "clinician";
    const notes = [], depth = by(DEPTH, S.depth || "any"), fmt = S.format && S.format !== "any" ? S.format : null;
    if (S.topics.includes("harm")) notes.push(HARM_NOTE);
    if (shown.length && depth.at === 0 && shown[0].it.depth > 1.5) notes.push(`<p class="find-msg">Decks on this topic run deeper than you asked for. Read through one first and choose a few gentler cards.</p>`);
    if (shown.length && fmt && !shown.some(r => r.it.kind === fmt)) notes.push(`<p class="find-msg">${fmt === "arc" ? "There's no guided series on this yet, so here are pick-and-mix cards." : "There are no pick-and-mix cards on this yet, so here's a guided series."}</p>`);
    // Someone on a plan that opens none of the matches still gets something to use today.
    let free = "";
    if (shown.length && !shown.some(r => onPlan(r.it.x))) {
      const open = all.find(r => onPlan(r.it.x)) || rank({ who: S.who, topics: ["start", "values", "friends", "worth"], depth: "any" }).find(r => onPlan(r.it.x));
      if (open) free = `<h2>${needsAccount() ? "Free with an account" : "Open today on your plan"}</h2><p class="muted">${open.hits.some(t => S.topics.includes(t)) ? `The matches above need a paid plan. This one touches on what you picked, and ${needsAccount() ? "it's free with an account" : "you can use it now"}.` : `The matches above need a paid plan. This is a general deck ${needsAccount() ? "that's free with an account" : "you can use now while you decide"}.`}</p><div class="grid">${card({ it: open.it, hits: open.hits }, false)}</div>`;
    }
    const edit = (step, text) => `<button type="button" class="find-edit" data-back="${step}">${esc(text)}<span class="visually-hidden">, change this answer</span></button>`;
    main.innerHTML = `
      <p class="crumbs">Find a deck · Your matches</p>
      <h1>Decks for ${esc(w.phrase)}</h1>
      <div class="find-answers" role="group" aria-label="Your answers. Choose one to change it.">${edit(1, w.label)}${edit(2, S.topics.map(t => TOPIC[t].label).join(" + "))}${clin ? "" : edit(3, depth.label) + edit(4, by(FORMAT, S.format || "any").label)}</div>
      ${notes.join("")}
      ${locked ? `<div class="check find-open"><input type="checkbox" id="find-openonly"${S.openOnly ? " checked" : ""}><label for="find-openonly">${needsAccount() ? "Only show free decks" : "Only show decks on my plan"}</label></div>` : ""}
      ${shown.length ? `<div class="grid find-results">${shown.map((r, i) => card(r, i === 0)).join("")}</div>` : `<div class="empty">${S.openOnly ? "No matches are on your plan. Untick the box to see them all." : "No decks fit those answers. Try another topic."}</div>`}
      ${!S.more && pool.length > FIRST_SHOWN ? `<div class="actions"><button class="btn btn-secondary" id="find-more">Show more matches</button></div>` : ""}
      ${free}
      <div class="actions find-end"><button class="btn btn-ghost" id="find-reset">Start over</button><a class="btn btn-ghost" href="#/library">Browse everything</a></div>
      <p class="muted">${clin ? "Matches come from topic tags on each deck." : S.who === "me" ? "Go at your own pace and skip any question. If something feels like too much, stop and reach out to someone you trust or a professional. In a crisis in the US, call or text 988." : "Matches come from topic tags, and they don't replace your judgment. Read a deck before you use it. In a crisis in the US, call or text 988."}</p>`;
    onPick(() => {});
    const o = $("#find-openonly"); if (o) o.onchange = () => { S.openOnly = o.checked; S.more = false; results(); const n = $("#find-openonly"); if (n) n.focus(); };
    const m = $("#find-more"); if (m) m.onclick = () => { S.more = true; results(); const next = main.querySelectorAll(".find-results a.stretch")[FIRST_SHOWN]; if (next) next.focus(); };
    $("#find-reset").onclick = () => { reset(); go(1); };
  }

  function render({ parts }) {
    setTitle("Find a Deck");
    const step = parts[1] || "1";
    // Answers aren't saved, so a refreshed or shared link to a later step begins again.
    if ((step !== "1" && !S.who) || (!["1", "2"].includes(step) && !S.topics.length)) { location.replace("#/find"); return; }
    const screen = { 1: stepWho, 2: stepTopics, 3: stepDepth, 4: stepFormat, results }[step];
    if (screen) screen(); else location.replace("#/find");
  }
  return { render, rank, suits, available, readWords, allItems };
};
