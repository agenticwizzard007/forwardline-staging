/* Forwardline marketplace (staging). Static, hash-routed, demo data in localStorage only. */
(function () {
  "use strict";

  // ---------- helpers ----------
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => "$" + Number(n).toLocaleString("en-US");
  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const initials = (n) => String(n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  const av = (name, color, cls = "") => `<span class="av ${cls}" style="background:${esc(color || "#0b6e72")}" aria-hidden="true">${esc(initials(name))}</span>`;
  const chips = (arr) => `<div class="chips">${(arr || []).map((s) => `<span class="chip">${esc(s)}</span>`).join("")}</div>`;
  const ago = (d) => (d <= 0 ? "today" : d === 1 ? "yesterday" : d + " days ago");
  const isoAgo = (iso) => { const d = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5); return ago(Math.max(0, d)); };

  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2800);
  }

  // ---------- storage ----------
  const KEY = "fl:";
  const ls = {
    get(k, d) { try { const v = localStorage.getItem(KEY + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) { /* storage full or blocked: demo keeps running in memory */ } },
    clear() { try { Object.keys(localStorage).filter((k) => k.startsWith(KEY)).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* ignore */ } },
  };

  let SEED = { talent: [], projects: [], accounts: [], proposals: [], categories: [], packages: [], offers: [] };

  const db = {
    talent() { return SEED.talent.concat(ls.get("talent", [])); },
    talentById(id) { return db.talent().find((t) => t.id === id); },
    projects() { return ls.get("projects", []).concat(SEED.projects).map((p) => Object.assign({}, p, (ls.get("projectStatus", {})[p.id] ? { status: ls.get("projectStatus", {})[p.id] } : {}))); },
    projectById(id) { return db.projects().find((p) => p.id === id); },
    proposals() { const p = ls.get("proposals", null); if (p) return p; ls.set("proposals", SEED.proposals); return SEED.proposals.slice(); },
    saveProposals(list) { ls.set("proposals", list); },
    users() { return SEED.accounts.concat(ls.get("users", [])); },
    session() { const id = ls.get("session", null); return id ? db.users().find((u) => u.id === id) || null : null; },
  };

  // ---------- lead capture (shared by every form that sends a lead) ----------
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const FREE_MAIL = /@(gmail|googlemail|yahoo|ymail|hotmail|outlook|live|msn|icloud|me|mac|aol|proton|protonmail|pm|gmx|mail|yandex)\./i;
  // Honeypot: hidden from people and screen readers; bots that fill every field get dropped silently.
  const HP = `<div class="hp" aria-hidden="true"><label>Leave this empty<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>`;
  function captureUtm() {
    const read = (p) => ({ utm_source: (p.get("utm_source") || "").slice(0, 100), utm_campaign: (p.get("utm_campaign") || "").slice(0, 100) });
    const s = read(new URLSearchParams(location.search)), h = read(parseHash().q);
    const u = { utm_source: h.utm_source || s.utm_source, utm_campaign: h.utm_campaign || s.utm_campaign };
    if (u.utm_source || u.utm_campaign) ls.set("utm", u);
  }
  function tagLead(data) {
    const u = ls.get("utm", {});
    return Object.assign({}, data, { source_page: "#/" + parseHash().parts.join("/"), utm_source: u.utm_source || "", utm_campaign: u.utm_campaign || "", page: location.href, submitted_at: new Date().toISOString() });
  }
  // Sends through window.FORWARDLINE_FORM_ENDPOINT, or keeps it in this browser under `store`.
  // Resolves "sent", "saved", or "spam" (honeypot filled: nothing stored or sent).
  async function sendLead(form, data, store) {
    if (form && form.elements.website && form.elements.website.value) return "spam";
    const rec = tagLead(data); delete rec.website;
    const save = () => { ls.set(store, ls.get(store, []).concat(rec)); return "saved"; };
    const endpoint = window.FORWARDLINE_FORM_ENDPOINT || "";
    if (!endpoint) return save();
    try {
      const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(rec) });
      if (!res.ok) throw new Error(String(res.status));
      return "sent";
    } catch (err) { return save(); }
  }
  const nlBlock = (where) => `<form class="nl" data-nl="${where}" novalidate>
    <div class="nl-copy"><b>The Forward Brief</b><span>One practical AI play a week. Free, unsubscribe any time.</span></div>
    <div class="nl-row"><label class="sr" for="nl-${where}">Email</label><input id="nl-${where}" type="email" name="email" autocomplete="email" placeholder="you@company.com"><button class="btn" type="submit">Subscribe</button></div>
    ${HP}<div class="small nl-msg" role="status"></div></form>`;

  // ---------- router ----------
  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, "");
    const [path, qs] = raw.split("?");
    const parts = (path || "").split("/").filter(Boolean).map(decodeURIComponent);
    return { parts, q: new URLSearchParams(qs || "") };
  }
  const go = (h) => { if (location.hash === h) render(); else location.hash = h; };

  function requireRole(role, next) {
    const u = db.session();
    if (!u) { go("#/signin?next=" + encodeURIComponent(next) + "&role=" + role); return null; }
    if (role && u.role !== role) return { wrongRole: true, user: u };
    return { user: u };
  }

  const routes = {
    "": home, talent: talentRoute, projects: projectsRoute, post: postProject, client: clientDash, engineer: engineerDash,
    signup: signup, signin: signin, pricing: pricing, how: how, contact: contact, services: servicesRoute, apply: apply, diagnostic: diagnostic, map: mapRoute, "automate-quiz": automateQuiz,
  };

  function render() {
    captureUtm();
    const { parts, q } = parseHash();
    const fn = routes[parts[0] || ""] || notFound;
    const main = $("#main");
    let out;
    try { out = fn(parts.slice(1), q); } catch (e) { console.warn(e); out = { title: "Something broke", html: `<div class="wrap page"><h2>Something broke on this page</h2><p class="muted">Try reloading, or <a href="#/">go home</a>.</p></div>` }; }
    if (!out) return; // redirected
    document.title = (out.title ? out.title + " · " : "") + "[STAGING] Forwardline";
    main.innerHTML = '<div class="view">' + out.html + "</div>";
    renderHeader(parts[0] || "");
    window.scrollTo(0, 0);
    if (out.after) out.after(main.firstElementChild);
    main.focus({ preventScroll: true });
  }

  function renderHeader(active) {
    const u = db.session();
    $$(".mainnav a").forEach((a) => a.classList.toggle("on", a.dataset.nav === active));
    $(".mainnav").classList.remove("open");
    $("#topright").innerHTML = u
      ? `<a class="btn plain sm hide-sm" href="#/${u.role === "client" ? "client" : "engineer"}">Dashboard</a>
         ${u.role === "client" ? `<a class="btn sm hide-sm" href="#/diagnostic">Free AI Diagnostic</a>` : `<a class="btn sm hide-sm" href="#/projects">Find work</a>`}
         <span class="who">${av(u.name, u.color, "sm")}<span class="hide-sm hide-md">${esc(u.name.split(" ")[0])}</span></span>
         <button class="btn plain sm" data-action="signout">Sign out</button>`
      : `<a class="btn plain sm" href="#/signin">Log in</a><a class="btn ghost sm" href="#/signup">Sign up</a><a class="btn sm hide-sm" href="#/diagnostic">Free AI Diagnostic</a>`;
  }

  // ---------- shared bits ----------
  function talentCard(t) {
    return `<article class="card hover">
      <div class="row" style="align-items:flex-start">
        ${av(t.name, t.color)}
        <div style="flex:1;min-width:0">
          <div class="row between"><h3><a href="#/talent/${esc(t.id)}">${esc(t.name)}</a></h3><b>${money(t.rate)}/hr</b></div>
          <div class="muted small">${esc(t.title)}</div>
          <div class="row small" style="margin-top:6px;gap:10px">
            ${t.vetted ? `<span class="badge">✓ Vetted FDE</span>` : `<span class="badge grey">New</span>`}
            ${t.rating ? `<span class="stars">★ ${t.rating.toFixed(1)}</span>` : ""}
            ${t.jobSuccess ? `<span class="muted">${t.jobSuccess}% job success</span>` : ""}
            <span class="muted">${esc(t.location)}</span>
          </div>
        </div>
      </div>
      <p style="margin:12px 0" class="small">${esc(t.bio)}</p>
      ${chips(t.skills)}
      <div class="row between" style="margin-top:14px">
        <span class="badge ${/now/i.test(t.availability) ? "ok" : "warn"}">${esc(t.availability)}</span>
        <a class="btn ghost sm" href="#/talent/${esc(t.id)}">View profile</a>
      </div>
    </article>`;
  }

  const engLabel = { sprint: "Sprint", fractional: "Fractional", embedded: "Embedded" };
  const budgetText = (p) => p.budgetType === "hourly" ? money(p.budget) + "/hr" : p.budgetType === "monthly" ? money(p.budget) + "/month" : money(p.budget) + " fixed";

  function projectCard(p) {
    return `<article class="card hover">
      <div class="small muted">Posted ${ago(p.postedDaysAgo || 0)} · ${esc(p.category)}</div>
      <h3 style="margin:4px 0 6px"><a href="#/projects/${esc(p.id)}">${esc(p.title)}</a></h3>
      <div class="row small" style="gap:10px;margin-bottom:8px">
        <b>${budgetText(p)}</b><span class="muted">${esc(engLabel[p.engagement] || p.engagement)}</span>
        <span class="muted">${esc(p.duration)}</span><span class="muted">${esc(p.level)}</span>
        ${p.status !== "open" ? `<span class="badge grey">${esc(p.status)}</span>` : ""}
      </div>
      <p class="small" style="margin-bottom:10px">${esc(p.description.length > 220 ? p.description.slice(0, 217) + "…" : p.description)}</p>
      ${chips(p.skills)}
      <div class="row between small" style="margin-top:12px">
        <span class="muted">${esc(p.clientName)} · ${esc(p.clientLocation)}</span>
        <span class="muted">Proposals: ${proposalCount(p)}</span>
      </div>
    </article>`;
  }
  const proposalCount = (p) => (p.proposals || 0) + db.proposals().filter((x) => x.projectId === p.id && !SEED.proposals.some((s) => s.id === x.id)).length;

  const CATS = [
    ["LLM agents", "Inbox, ops and CRM agents"], ["RAG", "Support and knowledge copilots"], ["Document AI", "Invoices, contracts, forms"],
    ["Sales ops", "Research and outreach"], ["Data", "Reporting on autopilot"], ["Evals", "Evals, guardrails, monitoring"],
    ["Voice agents", "Phone and chat support"], ["AI strategy", "Fractional AI leadership"],
  ];

  // ---------- 1. home ----------
  function home() {
    const top = SEED.talent.slice().sort((a, b) => b.jobSuccess - a.jobSuccess).slice(0, 3);
    const recent = db.projects().filter((p) => p.status === "open").slice(0, 3);
    return { title: "Hire vetted forward-deployed AI engineers", html: `
    <section class="hero"><div class="wrap">
      <div class="eyebrow">The marketplace for forward-deployed AI engineers</div>
      <h1 style="max-width:820px;margin:12px 0 16px">Hire AI engineers who ship</h1>
      <p class="lede">Senior, vetted engineers who build AI into production on your stack, in weeks. Browse talent, buy a fixed-price package, or post a project and get proposals in 48 hours.</p>
      <div class="tabs" role="tablist"><button class="on" data-tab="talent" role="tab" aria-selected="true">Find talent</button><button data-tab="projects" role="tab" aria-selected="false">Find work</button></div>
      <form class="search big" id="heroSearch" role="search"><label class="sr" for="hq">What do you want to automate?</label><input id="hq" name="q" placeholder="What do you want to automate?"><button class="btn" type="submit">Search</button></form>
      <div class="row hero-cta"><a class="btn accent" href="#/diagnostic">Free AI Diagnostic</a><span class="small muted">Not sure where to start? A 30-minute call, then a 1-page roadmap within 48 hours.</span></div>
      <div class="pills" aria-label="Popular searches"><span class="muted small">Popular:</span>${["Invoice extraction", "Support copilot", "Sales research", "Weekly reporting", "Slack assistant", "Contract review"].map((s) => `<a class="pill" href="#/talent?q=${encodeURIComponent(s.split(" ")[0])}">${esc(s)}</a>`).join("")}</div>
    </div></section>

    <section class="trust" aria-label="Why Forwardline"><div class="wrap grid g3">
      <div class="row" style="flex-wrap:nowrap"><span class="num" aria-hidden="true">↺</span><div><b>Money-back guarantee</b><div class="small muted">If nothing ships in the sprint, you get your money back.</div></div></div>
      <div class="row" style="flex-wrap:nowrap"><span class="num" aria-hidden="true">✓</span><div><b>Vetted bench</b><div class="small muted">Every engineer passes a hands-on build test.</div></div></div>
      <div class="row" style="flex-wrap:nowrap"><span class="num" aria-hidden="true">$</span><div><b>Paid by milestone</b><div class="small muted">Release payment as each piece goes live.</div></div></div>
    </div></section>

    <section class="section free-tools"><div class="wrap">
      <div class="page-head"><div><h2>Free tools to get started</h2><p class="muted">Use them on your own, or bring the results to a call.</p></div></div>
      <div class="grid g3">
        <a class="card hover tool-card" href="#/map"><span class="badge">Free · no sign-up</span><b>The AI Transformation Map</b><span class="small muted">Readiness score, interview script, hours-lost calculator, triage grid and a 30/60/90 plan.</span><span class="go">Open the Map →</span></a>
        <a class="card hover tool-card" href="#/automate-quiz"><span class="badge">Free · 2 minutes</span><b>Should we automate this?</b><span class="small muted">10 questions on one workflow. Get one of 4 clear verdicts.</span><span class="go">Take the quiz →</span></a>
        <a class="card hover tool-card" href="#/diagnostic"><span class="badge ok">Free · 30-minute call</span><b>Free AI Diagnostic</b><span class="small muted">A 1-page roadmap of your top 3 workflows within 48 hours, with a fixed price for the first.</span><span class="go">Book it →</span></a>
      </div>
    </div></section>

    <section class="section"><div class="wrap">
      <div class="page-head"><div><h2>Browse by category</h2><p class="muted">Every engineer has shipped AI in production. Pick the kind of work you need.</p></div><a href="#/talent">See all talent →</a></div>
      <div class="grid g4">${SEED.categories.map((c) => `<a class="cat" href="#/talent?cat=${encodeURIComponent(c.id)}"><b>${esc(c.name)}</b><span>${esc(c.blurb)}</span><span class="small" style="display:block;margin-top:6px;color:var(--brand)">${db.talent().filter((t) => (t.categories || []).includes(c.id)).length} engineers</span></a>`).join("")}</div>
    </div></section>

    <section class="section soft"><div class="wrap">
      <div class="page-head"><div><h2>Fixed-price packages</h2><p class="muted">Scoped by the engineers who build them. Pick a tier and start.</p></div><a href="#/services">All services →</a></div>
      <div class="grid g3">${SEED.packages.slice(0, 3).map(packageCard).join("")}</div>
    </div></section>

    <section class="section soft"><div class="wrap">
      <div class="page-head"><div><h2>Top-rated engineers</h2><p class="muted">Highest job success on the bench this month.</p></div><a href="#/talent">Browse all ${SEED.talent.length} →</a></div>
      <div class="grid g3">${top.map(talentCard).join("")}</div>
    </div></section>

    <section class="section"><div class="wrap">
      <div class="grid g2" style="gap:40px;align-items:center">
        <div><h2>Three ways to start</h2><p class="muted" style="margin:10px 0 18px">Start small with a fixed-price sprint. Keep going with an AI Chief of Staff, or embed an engineer full time. Same vetted engineers across all three.</p>
          <div class="row"><a class="btn" href="#/diagnostic">Start with a free diagnostic</a><a class="btn ghost" href="#/services">See all services</a></div></div>
        <div class="stack">
          <div class="card row between"><div><b>AI Transformation Sprint</b><div class="small muted">14 days, first workflow live, money back if nothing ships</div></div><div style="text-align:right"><b>$4,900</b><div class="small muted">founding price, then $6,500</div></div></div>
          <div class="card row between"><div><b>AI Chief of Staff</b><div class="small muted">Fractional, about 1.5 days a week</div></div><b>$4,500/mo</b></div>
          <div class="card row between"><div><b>Embedded FDE</b><div class="small muted">Full time inside your team</div></div><b>From $12k/mo</b></div>
        </div>
      </div>
    </div></section>

    <section class="section soft"><div class="wrap">
      <div class="page-head"><div><h2>Latest projects</h2><p class="muted">For engineers: open briefs from companies on Forwardline.</p></div><a href="#/projects">Find work →</a></div>
      <div class="grid g3">${recent.map(projectCard).join("")}</div>
    </div></section>

    <section class="section nl-section"><div class="wrap">${nlBlock("home")}</div></section>

    <section class="section"><div class="wrap grid g2" style="gap:24px">
      <div class="card pad-lg"><div class="eyebrow">For companies</div><h3 style="margin:8px 0">Post a brief, compare proposals, ship in weeks</h3><p class="muted small">Describe where the manual work happens. Vetted engineers send fixed-price or monthly proposals. You choose, they build on your tools.</p><a class="btn" style="margin-top:16px" href="#/post">Post a project</a></div>
      <div class="card pad-lg"><div class="eyebrow">For engineers</div><h3 style="margin:8px 0">Join the bench, keep your rate</h3><p class="muted small">Sprint, fractional or embedded work. Your track record goes on a profile you keep, with no recruiter cut on your rate.</p><a class="btn ghost" style="margin-top:16px" href="#/apply">Apply as an engineer</a></div>
    </div></section>`,
      after(m) {
        let mode = "talent";
        $$("[data-tab]", m).forEach((b) => b.addEventListener("click", () => {
          mode = b.dataset.tab;
          $$("[data-tab]", m).forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-selected", String(x === b)); });
          $("#hq").placeholder = mode === "talent" ? "Try “support copilot” or “invoice extraction”" : "Try “Zendesk” or “fixed price”";
        }));
        $("#heroSearch").addEventListener("submit", (e) => { e.preventDefault(); go("#/" + mode + "?q=" + encodeURIComponent($("#hq").value.trim())); });
      } };
  }

  // ---------- 2/3. talent ----------
  function talentRoute(rest, q) { return rest[0] ? talentProfile(rest[0]) : talentList(q); }

  function talentList(q) {
    const all = db.talent();
    const skills = Array.from(new Set(all.flatMap((t) => t.skills))).sort();
    return { title: "Find talent", html: `
    <div class="wrap page">
      <div class="page-head"><div><h1 style="font-size:32px">Find forward-deployed engineers</h1><p class="muted">Every profile is vetted with a hands-on build test.</p></div></div>
      <div class="layout-side">
        <aside class="card filters" aria-label="Filters">
          <h4 style="margin-top:0">Category</h4>
          <label class="sr" for="tcat">Category</label>
          <select id="tcat"><option value="">All categories</option>${SEED.categories.map((c) => `<option value="${esc(c.id)}" ${q.get("cat") === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
          <h4>Availability</h4>
          <label class="opt"><input type="checkbox" name="now"> Available now</label>
          <h4>Commitment</h4>
          <label class="opt"><input type="radio" name="commit" value="" checked> Any</label>
          <label class="opt"><input type="radio" name="commit" value="Full time"> Full time</label>
          <label class="opt"><input type="radio" name="commit" value="Part time"> Part time</label>
          <h4>Hourly rate</h4>
          <label class="sr" for="maxrate">Maximum rate</label>
          <select id="maxrate" name="maxrate"><option value="">Any rate</option><option value="100">Up to $100</option><option value="130">Up to $130</option><option value="160">Up to $160</option></select>
          <h4>Skill</h4>
          <label class="sr" for="skill">Skill</label>
          <select id="skill" name="skill"><option value="">Any skill</option>${skills.map((s) => `<option ${q.get("skill") === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select>
          <button class="btn plain sm" style="margin-top:14px" id="clearF" type="button">Clear filters</button>
        </aside>
        <div>
          <form class="searchbar" id="tSearch" role="search"><label class="sr" for="tq">Search talent</label><input type="search" id="tq" placeholder="Search by skill, title or name" value="${esc(q.get("q") || "")}"><button class="btn" type="submit">Search</button></form>
          <div class="row between"><div class="resultcount" id="tCount" aria-live="polite"></div>
            <label class="small muted row" style="gap:6px;margin-bottom:12px">Sort <select id="tSort" style="width:auto;padding:6px 8px"><option value="best">Best match</option><option value="rating">Rating</option><option value="low">Rate: low to high</option><option value="high">Rate: high to low</option></select></label></div>
          <div class="grid g2" id="tList"></div>
        </div>
      </div>
    </div>`,
      after(m) {
        const apply = () => {
          const text = $("#tq").value.trim().toLowerCase();
          const now = $("[name=now]", m).checked, commit = $("[name=commit]:checked", m).value;
          const max = Number($("#maxrate").value) || Infinity, skill = $("#skill").value, cat = $("#tcat").value;
          let list = all.filter((t) => (!text || [t.name, t.title, t.bio, t.location].concat(t.skills).join(" ").toLowerCase().includes(text))
            && (!now || /now/i.test(t.availability)) && (!commit || t.commitment === commit) && t.rate <= max && (!skill || t.skills.includes(skill)) && (!cat || (t.categories || []).includes(cat)));
          const s = $("#tSort").value;
          if (s === "rating") list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
          if (s === "low") list.sort((a, b) => a.rate - b.rate);
          if (s === "high") list.sort((a, b) => b.rate - a.rate);
          $("#tCount").textContent = list.length + (list.length === 1 ? " engineer" : " engineers");
          $("#tList").innerHTML = list.length ? list.map(talentCard).join("") : `<div class="empty" style="grid-column:1/-1">No engineers match. Try fewer filters.</div>`;
        };
        $("#tSearch").addEventListener("submit", (e) => { e.preventDefault(); apply(); });
        $$("input,select", m).forEach((el) => el.addEventListener(el.type === "search" ? "input" : "change", apply));
        $("#clearF").addEventListener("click", () => { $("[name=now]", m).checked = false; $("[name=commit][value='']", m).checked = true; $("#maxrate").value = ""; $("#skill").value = ""; $("#tcat").value = ""; $("#tq").value = ""; apply(); });
        apply();
      } };
  }

  function talentProfile(id) {
    const t = db.talentById(id);
    if (!t) return notFound();
    const u = db.session();
    const myOpen = u && u.role === "client" ? db.projects().filter((p) => p.clientId === u.id && p.status === "open") : [];
    return { title: t.name, html: `
    <div class="wrap page">
      <p class="small"><a href="#/talent">← All talent</a></p>
      <div class="layout-main" style="margin-top:12px">
        <div class="stack">
          <div class="card pad-lg">
            <div class="row" style="align-items:flex-start;gap:20px">${av(t.name, t.color, "lg")}
              <div style="flex:1;min-width:200px"><h1 style="font-size:30px">${esc(t.name)}</h1><div class="muted">${esc(t.title)}</div>
                <div class="row small" style="margin-top:8px;gap:12px">${t.vetted ? `<span class="badge">✓ Vetted FDE</span>` : `<span class="badge grey">Profile in review</span>`}<span class="muted">${esc(t.location)}</span>${t.rating ? `<span class="stars">★ ${t.rating.toFixed(1)}</span>` : ""}</div></div>
            </div>
            <hr class="sep"><h3>About</h3><p style="margin-top:6px">${esc(t.bio)}</p>
            <h3 style="margin-top:20px">Skills</h3><div style="margin-top:8px">${chips(t.skills)}</div>
          </div>
          ${(t.portfolio || []).length ? `<div class="card pad-lg"><h3>Shipped work</h3><div class="grid g2" style="margin-top:12px">${t.portfolio.map((p) => `<div class="card" style="background:var(--bg-soft)"><b>${esc(p.title)}</b><div class="small muted">${esc(p.result)}</div></div>`).join("")}</div></div>` : ""}
          <div class="card pad-lg"><h3>Client reviews</h3><div class="list" style="margin-top:6px">${(t.reviews || []).length ? t.reviews.map((r) => `<div><div class="stars">${"★".repeat(r.stars)}</div><p style="margin:4px 0">“${esc(r.text)}”</p><div class="small muted">${esc(r.by)}</div></div>`).join("") : `<div class="muted">No reviews yet.</div>`}</div></div>
        </div>
        <aside class="stack">
          <div class="card pad-lg">
            <div class="grid g2" style="gap:12px">
              <div class="stat"><b>${money(t.rate)}</b><span>per hour</span></div>
              <div class="stat"><b>${t.jobSuccess ? t.jobSuccess + "%" : "New"}</b><span>job success</span></div>
              <div class="stat"><b>${t.jobs || 0}</b><span>projects</span></div>
              <div class="stat"><b>${esc(t.earned || "$0")}</b><span>earned</span></div>
            </div>
            <hr class="sep">
            <div class="small"><b>Availability:</b> ${esc(t.availability)}</div>
            <div class="small" style="margin-top:4px"><b>Commitment:</b> ${esc(t.commitment)}</div>
            <div class="stack" style="margin-top:16px">
              ${myOpen.length ? `<label class="field">Invite to a project<select id="invSel">${myOpen.map((p) => `<option value="${esc(p.id)}">${esc(p.title)}</option>`).join("")}</select></label><button class="btn" data-action="invite" data-id="${esc(t.id)}">Send invite</button>`
                : `<a class="btn" href="#/post">Post a project to invite ${esc(t.name.split(" ")[0])}</a>`}
              <a class="btn ghost" href="#/contact?interest=embedded-fde&about=${encodeURIComponent(t.name)}">Book a 20-min call</a>
              <button class="btn ghost" type="button" data-action="message">Message ${esc(t.name.split(" ")[0])}</button>
            </div>
          </div>
        </aside>
      </div>
    </div>
    <dialog id="msgDlg" aria-labelledby="msgTitle"><form method="dialog" class="stack" id="msgForm" novalidate>
      <h3 id="msgTitle">Message ${esc(t.name)}</h3>
      <p class="small muted">Demo: messages are saved in this browser only and not delivered.</p>
      <div class="list" id="msgThread" style="max-height:200px;overflow:auto"></div>
      <label class="field">Your message<textarea name="body" required maxlength="2000" placeholder="Hi ${esc(t.name.split(" ")[0])}, we're looking for help with…"></textarea></label>
      <div class="err" id="msgErr" role="alert"></div>
      <div class="row between"><button class="btn plain" value="cancel" type="button" id="msgClose">Close</button><button class="btn" type="submit">Send message</button></div>
    </form></dialog>`,
      after(m) {
        const dlg = $("#msgDlg", m), thread = () => ls.get("messages", []).filter((x) => x.to === t.id);
        const paintThread = () => { const th = thread(); $("#msgThread").innerHTML = th.map((x) => `<div class="small"><b>${esc(x.from)}</b> <span class="muted">${isoAgo(x.at)}</span><div>${esc(x.body)}</div></div>`).join(""); };
        $("[data-action=message]", m).addEventListener("click", () => { paintThread(); $("#msgErr").textContent = ""; dlg.showModal(); $("#msgForm").body.focus(); });
        $("#msgClose").addEventListener("click", () => dlg.close());
        $("#msgForm").addEventListener("submit", (e) => {
          e.preventDefault();
          const body = e.target.body.value.trim();
          if (body.length < 2) { $("#msgErr").textContent = "Write a message first."; return; }
          const me = db.session();
          ls.set("messages", ls.get("messages", []).concat({ to: t.id, from: me ? me.name : "You (guest)", body, at: new Date().toISOString() }));
          e.target.reset(); paintThread(); toast("Message saved (demo, not delivered).");
        });
        const b = $("[data-action=invite]", m);
        if (b) b.addEventListener("click", () => {
          const pid = $("#invSel").value, inv = ls.get("invites", []);
          if (inv.some((i) => i.projectId === pid && i.engineerId === t.id)) return toast("You already invited " + t.name.split(" ")[0] + " to that project.");
          inv.push({ projectId: pid, engineerId: t.id, at: new Date().toISOString() }); ls.set("invites", inv);
          toast("Invite sent to " + t.name + " (demo).");
        });
      } };
  }

  // ---------- 4/5. projects ----------
  function projectsRoute(rest, q) { return rest[0] ? projectDetail(rest[0]) : projectList(q); }

  function projectList(q) {
    const all = db.projects();
    const cats = Array.from(new Set(all.map((p) => p.category))).sort();
    return { title: "Find work", html: `
    <div class="wrap page">
      <div class="page-head"><div><h1 style="font-size:32px">Find AI projects</h1><p class="muted">Open briefs from companies hiring forward-deployed engineers.</p></div><a class="btn ghost" href="#/post">Post a project</a></div>
      <div class="layout-side">
        <aside class="card filters" aria-label="Filters">
          <h4 style="margin-top:0">Engagement</h4>
          ${["sprint", "fractional", "embedded"].map((e) => `<label class="opt"><input type="checkbox" name="eng" value="${e}"> ${engLabel[e]}</label>`).join("")}
          <h4>Budget type</h4>
          <label class="opt"><input type="radio" name="bt" value="" checked> Any</label>
          <label class="opt"><input type="radio" name="bt" value="fixed"> Fixed price</label>
          <label class="opt"><input type="radio" name="bt" value="hourly"> Hourly</label>
          <label class="opt"><input type="radio" name="bt" value="monthly"> Monthly</label>
          <h4>Category</h4>
          <label class="sr" for="pcat">Category</label>
          <select id="pcat"><option value="">All categories</option>${cats.map((c) => `<option>${esc(c)}</option>`).join("")}</select>
          <h4>Level</h4>
          <label class="sr" for="plvl">Level</label>
          <select id="plvl"><option value="">Any level</option><option>Intermediate</option><option>Expert</option></select>
        </aside>
        <div>
          <form class="searchbar" id="pSearch" role="search"><label class="sr" for="pq">Search projects</label><input type="search" id="pq" placeholder="Search by title, skill or company" value="${esc(q.get("q") || "")}"><button class="btn" type="submit">Search</button></form>
          <div class="resultcount" id="pCount" aria-live="polite"></div>
          <div class="grid" id="pList"></div>
        </div>
      </div>
    </div>`,
      after(m) {
        const apply = () => {
          const text = $("#pq").value.trim().toLowerCase();
          const engs = $$("[name=eng]:checked", m).map((i) => i.value), bt = $("[name=bt]:checked", m).value;
          const cat = $("#pcat").value, lvl = $("#plvl").value;
          const list = all.filter((p) => (!text || [p.title, p.description, p.clientName, p.category].concat(p.skills).join(" ").toLowerCase().includes(text))
            && (!engs.length || engs.includes(p.engagement)) && (!bt || p.budgetType === bt) && (!cat || p.category === cat) && (!lvl || p.level === lvl));
          $("#pCount").textContent = list.length + (list.length === 1 ? " project" : " projects");
          $("#pList").innerHTML = list.length ? list.map(projectCard).join("") : `<div class="empty">No projects match. Try fewer filters.</div>`;
        };
        $("#pSearch").addEventListener("submit", (e) => { e.preventDefault(); apply(); });
        $$("input,select", m).forEach((el) => el.addEventListener(el.type === "search" ? "input" : "change", apply));
        apply();
      } };
  }

  function projectDetail(id) {
    const p = db.projectById(id);
    if (!p) return notFound();
    const u = db.session();
    const mine = u && u.role === "engineer" ? db.proposals().find((x) => x.projectId === p.id && x.engineerId === u.id) : null;
    const isOwner = u && u.role === "client" && u.id === p.clientId;
    let side;
    if (p.status !== "open") side = `<div class="card pad-lg"><b>This project is ${esc(p.status)}.</b><p class="small muted">It's no longer taking proposals.</p><a class="btn ghost" style="margin-top:12px" href="#/projects">Find other work</a></div>`;
    else if (isOwner) side = `<div class="card pad-lg"><b>This is your project.</b><p class="small muted">Review the proposals you've received in your dashboard.</p><a class="btn" style="margin-top:12px" href="#/client">Review proposals</a></div>`;
    else if (mine) side = `<div class="card pad-lg"><span class="badge ok">Proposal sent</span><p class="small" style="margin-top:8px">You bid ${money(mine.bid)} with a ${esc(mine.timeline)} timeline.</p><a class="btn ghost" style="margin-top:12px" href="#/engineer">Track it in your dashboard</a></div>`;
    else if (!u) side = `<div class="card pad-lg"><b>Interested?</b><p class="small muted">Log in as an engineer to send a proposal.</p><a class="btn" style="margin-top:12px" href="#/signin?role=engineer&next=${encodeURIComponent("#/projects/" + p.id)}">Log in to apply</a><a class="btn ghost" style="margin-top:8px;width:100%" href="#/signup?role=engineer">Join as an engineer</a></div>`;
    else if (u.role !== "engineer") side = `<div class="card pad-lg"><b>Client account</b><p class="small muted">Proposals come from engineer accounts. Switch account to apply.</p></div>`;
    else side = `<form class="card pad-lg stack" id="propForm" novalidate>
        <h3>Submit a proposal</h3>
        <label class="field">${p.budgetType === "fixed" ? "Your fixed bid (USD)" : p.budgetType === "hourly" ? "Your hourly rate (USD)" : "Your monthly rate (USD)"}<input type="number" name="bid" min="1" step="1" value="${esc(p.budget)}" required></label>
        <label class="field">Timeline<select name="timeline"><option>1 week</option><option selected>2 weeks</option><option>3 weeks</option><option>1 month</option><option>1–3 months</option><option>Ongoing</option></select></label>
        <label class="field">Cover letter<span class="hint">How would you ship this? At least 50 characters.</span><textarea name="cover" required minlength="50" placeholder="I'd start by… The first thing live would be…"></textarea></label>
        <div class="err" id="propErr" role="alert"></div>
        <button class="btn" type="submit">Send proposal</button>
        <p class="small muted">Demo: your proposal is saved in this browser only.</p>
      </form>`;
    return { title: p.title, html: `
    <div class="wrap page">
      <p class="small"><a href="#/projects">← All projects</a></p>
      <div class="layout-main" style="margin-top:12px">
        <div class="stack">
          <div class="card pad-lg">
            <div class="small muted">Posted ${ago(p.postedDaysAgo || 0)} · ${esc(p.category)}</div>
            <h1 style="font-size:28px;margin:6px 0 12px">${esc(p.title)}</h1>
            <div class="grid g4 small" style="gap:12px;margin-bottom:16px">
              <div class="stat"><b style="font-size:18px">${budgetText(p)}</b><span>Budget</span></div>
              <div class="stat"><b style="font-size:18px">${esc(engLabel[p.engagement] || p.engagement)}</b><span>Engagement</span></div>
              <div class="stat"><b style="font-size:18px">${esc(p.duration)}</b><span>Duration</span></div>
              <div class="stat"><b style="font-size:18px">${esc(p.level)}</b><span>Level</span></div>
            </div>
            <hr class="sep"><h3>The brief</h3><p style="margin-top:6px;white-space:pre-line">${esc(p.description)}</p>
            <h3 style="margin-top:20px">Skills needed</h3><div style="margin-top:8px">${chips(p.skills)}</div>
            <hr class="sep"><div class="small muted">Proposals so far: ${proposalCount(p)}</div>
          </div>
          <div class="card"><h3>About the client</h3><p class="small" style="margin-top:6px"><b>${esc(p.clientName)}</b> · ${esc(p.clientLocation)}</p><p class="small muted">Payment method verified (demo)</p></div>
        </div>
        <aside>${side}</aside>
      </div>
    </div>`,
      after(m) {
        const f = $("#propForm", m);
        if (!f) return;
        f.addEventListener("submit", (e) => {
          e.preventDefault();
          const bid = Number(f.bid.value), cover = f.cover.value.trim(), err = $("#propErr");
          if (!(bid > 0)) { err.textContent = "Enter a bid above zero."; f.bid.focus(); return; }
          if (cover.length < 50) { err.textContent = "Write at least 50 characters on how you'd ship this (" + cover.length + " so far)."; f.cover.focus(); return; }
          const list = db.proposals();
          if (list.some((x) => x.projectId === p.id && x.engineerId === u.id)) { err.textContent = "You already sent a proposal for this project."; return; }
          list.push({ id: uid("s"), projectId: p.id, engineerId: u.id, engineerName: u.name, cover, bid, timeline: f.timeline.value, status: "submitted", createdAt: new Date().toISOString() });
          db.saveProposals(list);
          toast("Proposal sent to " + p.clientName + ".");
          render();
        });
      } };
  }

  // ---------- 6. post a project (wizard) ----------
  function postProject(rest, q) {
    const r = requireRole("client", "#/post");
    if (!r) return null;
    if (r.wrongRole) return { title: "Post a project", html: `<div class="wrap page"><div class="card pad-lg" style="max-width:560px;margin:0 auto"><h2>Projects are posted from client accounts</h2><p class="muted" style="margin:8px 0 16px">You're signed in as an engineer. Sign out and sign up as a client to post a brief.</p><button class="btn" data-action="signout">Sign out</button></div></div>` };
    const draft = Object.assign({ title: "", category: "Operations", description: "", skills: "", engagement: "sprint", budgetType: "fixed", budget: 6500, duration: "2 weeks", level: "Expert" }, ls.get("draft", {}));
    let step = Math.min(Math.max(Number(q.get("step")) || 1, 1), 4);
    const labels = ["Basics", "Scope", "Budget", "Review"];
    const stepsHtml = () => `<ol class="steps" aria-label="Progress">${labels.map((l, i) => `<li class="${i + 1 === step ? "on" : i + 1 < step ? "done" : ""}" ${i + 1 === step ? 'aria-current="step"' : ""}>Step ${i + 1}. ${l}</li>`).join("")}</ol>`;
    const body = () => {
      if (step === 1) return `<h2>Tell us what you need</h2><p class="muted" style="margin-bottom:16px">A clear title gets better proposals.</p>
        <label class="field">Project title<input type="text" name="title" maxlength="100" value="${esc(draft.title)}" placeholder="e.g. Inbox triage agent for our ops team" required></label>
        <label class="field">Category<select name="category">${["Operations", "Customer support", "Finance", "Sales", "Data", "Engineering", "Strategy"].map((c) => `<option ${draft.category === c ? "selected" : ""}>${c}</option>`).join("")}</select></label>`;
      if (step === 2) return `<h2>Describe the work</h2><p class="muted" style="margin-bottom:16px">Where does the manual work happen, and what does done look like?</p>
        <label class="field">Description<span class="hint">At least 60 characters.</span><textarea name="description" maxlength="4000" placeholder="Our ops team spends 2 days a week copying orders from email into the ERP…">${esc(draft.description)}</textarea></label>
        <label class="field">Skills<span class="hint">Comma separated, up to 8.</span><input type="text" name="skills" value="${esc(draft.skills)}" placeholder="LLM agents, HubSpot, Python"></label>
        <fieldset class="stack" style="border:0"><legend class="field" style="margin-bottom:6px">Engagement</legend>
          ${[["sprint", "Sprint", "Fixed scope, 2–4 weeks, one workflow live"], ["fractional", "Fractional", "A senior engineer part time, ongoing"], ["embedded", "Embedded", "Full time inside your team"]].map(([v, l, d]) => `<label class="choice"><input type="radio" name="engagement" value="${v}" ${draft.engagement === v ? "checked" : ""}><span><b>${l}</b><span class="small muted">${d}</span></span></label>`).join("")}
        </fieldset>`;
      if (step === 3) return `<h2>Set a budget</h2><p class="muted" style="margin-bottom:16px">You can change it when you review proposals.</p>
        <fieldset class="grid g3" style="border:0"><legend class="sr">Budget type</legend>${[["fixed", "Fixed price"], ["hourly", "Hourly"], ["monthly", "Monthly"]].map(([v, l]) => `<label class="choice"><input type="radio" name="budgetType" value="${v}" ${draft.budgetType === v ? "checked" : ""}><b>${l}</b></label>`).join("")}</fieldset>
        <label class="field">Amount (USD)<input type="number" name="budget" min="1" step="1" value="${esc(draft.budget)}"></label>
        <div class="grid g2"><label class="field">Duration<select name="duration">${["1 week", "2 weeks", "3 weeks", "1–3 months", "3–6 months", "6+ months"].map((d) => `<option ${draft.duration === d ? "selected" : ""}>${d}</option>`).join("")}</select></label>
        <label class="field">Experience level<select name="level">${["Intermediate", "Expert"].map((d) => `<option ${draft.level === d ? "selected" : ""}>${d}</option>`).join("")}</select></label></div>`;
      const skills = draft.skills.split(",").map((s) => s.trim()).filter(Boolean);
      return `<h2>Review and post</h2><p class="muted" style="margin-bottom:16px">This is how engineers will see your brief.</p>
        <div class="card" style="background:var(--bg-soft)"><div class="small muted">${esc(draft.category)}</div><h3 style="margin:4px 0">${esc(draft.title)}</h3>
          <div class="row small" style="gap:10px;margin-bottom:8px"><b>${budgetText(draft)}</b><span class="muted">${engLabel[draft.engagement]}</span><span class="muted">${esc(draft.duration)}</span><span class="muted">${esc(draft.level)}</span></div>
          <p class="small" style="white-space:pre-line">${esc(draft.description)}</p><div style="margin-top:8px">${chips(skills)}</div></div>`;
    };
    return { title: "Post a project", html: `
    <div class="wrap page" style="max-width:760px">
      <p class="small muted">Post a project</p>
      ${draft.fromPackage ? `<div class="card" style="background:var(--bg-tint);margin-bottom:16px"><b>Prefilled from “${esc(draft.fromPackage)}”.</b> <span class="small muted">Edit anything before you post.</span></div>` : ""}
      <form class="card pad-lg stack" id="wiz" novalidate>
        <div id="wizSteps"></div><div class="stack" id="wizBody"></div>
        <div class="err" id="wizErr" role="alert"></div>
        <div class="row between"><button type="button" class="btn plain" id="wizBack">Back</button><button type="submit" class="btn" id="wizNext">Next</button></div>
      </form>
    </div>`,
      after() {
        const f = $("#wiz");
        const paint = () => {
          $("#wizSteps").innerHTML = stepsHtml(); $("#wizBody").innerHTML = body(); $("#wizErr").textContent = "";
          $("#wizBack").style.visibility = step === 1 ? "hidden" : "visible";
          $("#wizNext").textContent = step === 4 ? "Post project" : "Next";
          const first = $("#wizBody input, #wizBody textarea"); if (first) first.focus();
        };
        const collect = () => { $$("#wizBody [name]").forEach((el) => { if (el.type === "radio") { if (el.checked) draft[el.name] = el.value; } else draft[el.name] = el.type === "number" ? Number(el.value) : el.value; }); ls.set("draft", draft); };
        const validate = () => {
          if (step === 1 && draft.title.trim().length < 8) return "Give the project a title of at least 8 characters.";
          if (step === 2 && draft.description.trim().length < 60) return "Describe the work in at least 60 characters (" + draft.description.trim().length + " so far).";
          if (step === 2 && draft.skills.split(",").filter((s) => s.trim()).length > 8) return "Use up to 8 skills.";
          if (step === 3 && !(draft.budget > 0)) return "Enter a budget above zero.";
          return "";
        };
        $("#wizBack").addEventListener("click", () => { collect(); step = Math.max(1, step - 1); paint(); });
        f.addEventListener("submit", (e) => {
          e.preventDefault(); collect();
          const msg = validate(); if (msg) { $("#wizErr").textContent = msg; return; }
          if (step < 4) { step++; paint(); return; }
          const u = r.user;
          const proj = { id: uid("p"), title: draft.title.trim(), category: draft.category, engagement: draft.engagement, budgetType: draft.budgetType, budget: draft.budget, duration: draft.duration, level: draft.level,
            skills: draft.skills.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 8), description: draft.description.trim(),
            clientId: u.id, clientName: u.company || u.name, clientLocation: u.location || "Remote", postedDaysAgo: 0, proposals: 0, status: "open", createdAt: new Date().toISOString() };
          if (draft.packageId) { proj.packageId = draft.packageId; proj.tier = draft.tier; proj.engineerInvited = draft.engineerId; const inv = ls.get("invites", []); if (draft.engineerId) { inv.push({ projectId: proj.id, engineerId: draft.engineerId, at: new Date().toISOString() }); ls.set("invites", inv); } }
          ls.set("projects", [proj].concat(ls.get("projects", []))); ls.set("draft", {});
          toast("Project posted. Engineers can now send proposals.");
          go("#/projects/" + proj.id);
        });
        paint();
      } };
  }

  // ---------- 7. client dashboard ----------
  function clientDash() {
    const r = requireRole("client", "#/client");
    if (!r) return null;
    if (r.wrongRole) return { title: "Client dashboard", html: `<div class="wrap page"><div class="card pad-lg"><h2>This dashboard is for clients</h2><p class="muted" style="margin:8px 0 16px">You're signed in as an engineer.</p><a class="btn" href="#/engineer">Go to your engineer dashboard</a></div></div>` };
    const u = r.user;
    const mine = db.projects().filter((p) => p.clientId === u.id);
    const props = db.proposals().filter((x) => mine.some((p) => p.id === x.projectId));
    const pending = props.filter((x) => x.status === "submitted");
    const statusBadge = (s) => s === "accepted" ? `<span class="badge ok">Hired</span>` : s === "declined" ? `<span class="badge bad">Declined</span>` : `<span class="badge warn">New</span>`;
    return { title: "Client dashboard", html: `
    <div class="wrap page">
      <div class="page-head"><div><h1 style="font-size:30px">Welcome back, ${esc(u.name.split(" ")[0])}</h1><p class="muted">${esc(u.company || "Your company")} · client dashboard</p></div><a class="btn" href="#/post">Post a project</a></div>
      <div class="grid g4" style="margin-bottom:24px">
        <div class="card stat"><b>${mine.filter((p) => p.status === "open").length}</b><span>Open projects</span></div>
        <div class="card stat"><b>${pending.length}</b><span>Proposals to review</span></div>
        <div class="card stat"><b>${props.filter((x) => x.status === "accepted").length}</b><span>Engineers hired</span></div>
        <div class="card stat"><b>${ls.get("invites", []).filter((i) => mine.some((p) => p.id === i.projectId)).length}</b><span>Invites sent</span></div>
      </div>
      <div class="tabbar" role="tablist"><button class="on" data-pane="props">Proposals</button><button data-pane="projs">My projects</button></div>
      <div data-pane-body="props" class="card">
        ${props.length ? `<div class="list">${props.map((x) => { const p = mine.find((pp) => pp.id === x.projectId); const t = db.talentById(x.engineerId); return `<div>
          <div class="row between"><div class="row">${av(x.engineerName, t && t.color, "sm")}<div><b>${t ? `<a href="#/talent/${esc(t.id)}">${esc(x.engineerName)}</a>` : esc(x.engineerName)}</b><div class="small muted">for <a href="#/projects/${esc(p.id)}">${esc(p.title)}</a> · ${isoAgo(x.createdAt)}</div></div></div>
            <div class="row small"><b>${money(x.bid)}${p.budgetType === "hourly" ? "/hr" : p.budgetType === "monthly" ? "/mo" : ""}</b><span class="muted">${esc(x.timeline)}</span>${statusBadge(x.status)}</div></div>
          <p class="small" style="margin:8px 0">${esc(x.cover)}</p>
          ${x.status === "submitted" ? `<div class="row"><button class="btn sm" data-action="accept" data-id="${esc(x.id)}">Hire</button><button class="btn danger sm" data-action="decline" data-id="${esc(x.id)}">Decline</button></div>` : ""}
        </div>`; }).join("")}</div>` : `<div class="empty">No proposals yet. Engineers usually reply within 48 hours.</div>`}
      </div>
      <div data-pane-body="projs" class="card" hidden>
        ${mine.length ? `<div class="list">${mine.map((p) => `<div class="row between"><div><b><a href="#/projects/${esc(p.id)}">${esc(p.title)}</a></b><div class="small muted">${budgetText(p)} · ${esc(p.duration)} · ${props.filter((x) => x.projectId === p.id).length} proposals</div></div>
          <div class="row">${p.status === "open" ? `<span class="badge ok">Open</span><button class="btn plain sm" data-action="close" data-id="${esc(p.id)}">Close</button>` : `<span class="badge grey">${esc(p.status)}</span>`}</div></div>`).join("")}</div>` : `<div class="empty">You haven't posted a project yet. <a href="#/post">Post one</a>.</div>`}
      </div>
    </div>`,
      after(m) {
        $$("[data-pane]", m).forEach((b) => b.addEventListener("click", () => { $$("[data-pane]", m).forEach((x) => x.classList.toggle("on", x === b)); $$("[data-pane-body]", m).forEach((p) => { p.hidden = p.dataset.paneBody !== b.dataset.pane; }); }));
        m.addEventListener("click", (e) => {
          const b = e.target.closest("[data-action]"); if (!b || !["accept", "decline", "close"].includes(b.dataset.action)) return;
          if (b.dataset.action === "close") { const st = ls.get("projectStatus", {}); st[b.dataset.id] = "closed"; ls.set("projectStatus", st); toast("Project closed."); return render(); }
          const list = db.proposals(), x = list.find((y) => y.id === b.dataset.id); if (!x) return;
          x.status = b.dataset.action === "accept" ? "accepted" : "declined";
          if (x.status === "accepted") { const st = ls.get("projectStatus", {}); st[x.projectId] = "in progress"; ls.set("projectStatus", st); }
          db.saveProposals(list); toast(x.status === "accepted" ? "You hired " + x.engineerName + "." : "Proposal declined."); render();
        });
      } };
  }

  // ---------- 8. engineer dashboard ----------
  function engineerDash() {
    const r = requireRole("engineer", "#/engineer");
    if (!r) return null;
    if (r.wrongRole) return { title: "Engineer dashboard", html: `<div class="wrap page"><div class="card pad-lg"><h2>This dashboard is for engineers</h2><p class="muted" style="margin:8px 0 16px">You're signed in as a client.</p><a class="btn" href="#/client">Go to your client dashboard</a></div></div>` };
    const u = r.user, t = db.talentById(u.id);
    const mine = db.proposals().filter((x) => x.engineerId === u.id);
    const invites = ls.get("invites", []).filter((i) => i.engineerId === u.id);
    const fields = t ? [t.title, t.bio, (t.skills || []).length, t.rate] : [];
    const complete = t ? Math.round((fields.filter(Boolean).length / fields.length) * 100) : 0;
    const label = { submitted: ["warn", "Submitted"], accepted: ["ok", "Hired"], declined: ["bad", "Not selected"] };
    const recs = db.projects().filter((p) => p.status === "open" && !mine.some((x) => x.projectId === p.id) && t && p.skills.some((s) => t.skills.includes(s))).slice(0, 3);
    return { title: "Engineer dashboard", html: `
    <div class="wrap page">
      <div class="page-head"><div><h1 style="font-size:30px">Welcome back, ${esc(u.name.split(" ")[0])}</h1><p class="muted">Engineer dashboard</p></div><a class="btn" href="#/projects">Find work</a></div>
      <div class="grid g4" style="margin-bottom:24px">
        <div class="card stat"><b>${mine.length}</b><span>Proposals sent</span></div>
        <div class="card stat"><b>${mine.filter((x) => x.status === "accepted").length}</b><span>Hired</span></div>
        <div class="card stat"><b>${invites.length}</b><span>Invites</span></div>
        <div class="card stat"><b>${complete}%</b><span>Profile complete</span></div>
      </div>
      <div class="layout-main">
        <div class="card"><h3 style="margin-bottom:6px">My proposals</h3>
          ${mine.length ? `<div class="list">${mine.map((x) => { const p = db.projectById(x.projectId); const [c, l] = label[x.status] || ["grey", x.status]; return `<div class="row between"><div style="min-width:0"><b><a href="#/projects/${esc(x.projectId)}">${esc(p ? p.title : "Project")}</a></b><div class="small muted">${money(x.bid)} · ${esc(x.timeline)} · sent ${isoAgo(x.createdAt)}</div></div><span class="badge ${c}">${esc(l)}</span></div>`; }).join("")}</div>` : `<div class="empty">No proposals yet. <a href="#/projects">Find a project</a> that fits your skills.</div>`}
        </div>
        <aside class="stack">
          <div class="card"><h3>Your profile</h3>${t ? `<div class="row" style="margin-top:10px">${av(t.name, t.color)}<div><b>${esc(t.name)}</b><div class="small muted">${esc(t.title || "Add a title")}</div></div></div><a class="btn ghost sm" style="margin-top:12px" href="#/talent/${esc(t.id)}">View public profile</a>` : `<p class="small muted">No profile yet.</p>`}</div>
          ${invites.length ? `<div class="card"><h3>Invites</h3><div class="list">${invites.map((i) => { const p = db.projectById(i.projectId); return p ? `<div><a href="#/projects/${esc(p.id)}">${esc(p.title)}</a><div class="small muted">${esc(p.clientName)}</div></div>` : ""; }).join("")}</div></div>` : ""}
          <div class="card"><h3>Recommended for you</h3>${recs.length ? `<div class="list">${recs.map((p) => `<div><a href="#/projects/${esc(p.id)}">${esc(p.title)}</a><div class="small muted">${budgetText(p)}</div></div>`).join("")}</div>` : `<p class="small muted" style="margin-top:6px">Add skills to your profile to get matches.</p>`}</div>
        </aside>
      </div>
    </div>` };
  }

  // ---------- 9. sign up ----------
  function signup(rest, q) {
    const role = q.get("role") === "engineer" ? "engineer" : "client";
    return { title: "Sign up", html: `
    <div class="wrap page" style="max-width:560px">
      <form class="card pad-lg stack" id="suForm" novalidate>
        <h1 style="font-size:28px">Join Forwardline</h1>
        <fieldset class="grid g2" style="border:0"><legend class="field" style="margin-bottom:6px">I want to</legend>
          <label class="choice"><input type="radio" name="role" value="client" ${role === "client" ? "checked" : ""}><span><b>Hire engineers</b><span class="small muted">Post projects, review proposals</span></span></label>
          <label class="choice"><input type="radio" name="role" value="engineer" ${role === "engineer" ? "checked" : ""}><span><b>Find work</b><span class="small muted">Build a profile, send proposals</span></span></label>
        </fieldset>
        <label class="field">Full name<input type="text" name="name" autocomplete="name" required></label>
        <label class="field">Work email<input type="email" name="email" autocomplete="email" required></label>
        <label class="field" id="coField">Company<input type="text" name="company" autocomplete="organization"></label>
        <div id="engFields" class="stack">
          <label class="field">Headline<input type="text" name="title" placeholder="e.g. Forward-deployed engineer · RAG and support copilots"></label>
          <div class="grid g2"><label class="field">Hourly rate (USD)<input type="number" name="rate" min="1" value="120"></label><label class="field">Skills<input type="text" name="skills" placeholder="Python, RAG, Slack"></label></div>
        </div>
        <label class="row small" style="font-weight:400;align-items:flex-start;flex-wrap:nowrap"><input type="checkbox" name="terms" style="margin-top:4px"><span>I understand this is a demo. Nothing is sent anywhere and no password is created.</span></label>
        <div class="err" id="suErr" role="alert"></div>
        <button class="btn" type="submit">Create demo account</button>
        <p class="small muted" style="text-align:center">Already have an account? <a href="#/signin">Log in</a></p>
      </form>
    </div>`,
      after() {
        const f = $("#suForm");
        const sync = () => { const eng = f.role.value === "engineer"; $("#engFields").hidden = eng ? false : true; $("#coField").hidden = eng; };
        $$("[name=role]", f).forEach((r) => r.addEventListener("change", sync)); sync();
        f.addEventListener("submit", (e) => {
          e.preventDefault();
          const err = $("#suErr"), name = f.name.value.trim(), email = f.email.value.trim().toLowerCase(), roleV = f.role.value;
          if (name.length < 2) { err.textContent = "Enter your full name."; f.name.focus(); return; }
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = "Enter a valid email address."; f.email.focus(); return; }
          if (!f.terms.checked) { err.textContent = "Tick the box to confirm this is a demo account."; return; }
          if (db.users().some((x) => x.email === email)) { err.textContent = "That email already has an account. Log in instead."; return; }
          const colors = ["#0b6e72", "#3d5a99", "#8a4b9c", "#b5562d", "#2f7a4e", "#1e40af"];
          const user = { id: uid(roleV === "client" ? "c-" : "t-"), role: roleV, name, email, company: f.company.value.trim(), color: colors[name.length % colors.length] };
          ls.set("users", ls.get("users", []).concat(user));
          if (roleV === "engineer") {
            const skills = f.skills.value.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 8);
            ls.set("talent", ls.get("talent", []).concat({ id: user.id, name, title: f.title.value.trim() || "Forward-deployed engineer", location: "Remote", rate: Number(f.rate.value) || 100, rating: 0, jobs: 0, availability: "Available now", commitment: "Part time", skills, bio: "New to Forwardline.", jobSuccess: 0, color: user.color, vetted: false, earned: "$0", portfolio: [], reviews: [] }));
          }
          ls.set("session", user.id);
          toast("Welcome to Forwardline, " + name.split(" ")[0] + ".");
          go(roleV === "client" ? "#/client" : "#/engineer");
        });
      } };
  }

  // ---------- 10. sign in ----------
  function signin(rest, q) {
    const next = q.get("next") || "", role = q.get("role") || "";
    const safeNext = /^#\/[\w\-/?=&%.]*$/.test(next) ? next : "";
    return { title: "Log in", html: `
    <div class="wrap page" style="max-width:480px">
      <div class="card pad-lg stack">
        <h1 style="font-size:28px">Log in to Forwardline</h1>
        ${role ? `<p class="small muted">Log in with a${role === "engineer" ? "n engineer" : " client"} account to continue.</p>` : ""}
        <div class="stack">
          <button class="btn" data-demo="c-demo">Continue as demo client</button>
          <button class="btn ghost" data-demo="t1">Continue as demo engineer</button>
        </div>
        <hr class="sep">
        <form class="stack" id="siForm" novalidate>
          <label class="field">Email used at sign-up<input type="email" name="email" autocomplete="email" required></label>
          <div class="err" id="siErr" role="alert"></div>
          <button class="btn ghost" type="submit">Log in</button>
        </form>
        <p class="small muted" style="text-align:center">New here? <a href="#/signup${role ? "?role=" + esc(role) : ""}">Create a demo account</a></p>
      </div>
    </div>`,
      after(m) {
        const done = (u) => { ls.set("session", u.id); toast("Logged in as " + u.name + "."); go(safeNext || (u.role === "client" ? "#/client" : "#/engineer")); };
        $$("[data-demo]", m).forEach((b) => b.addEventListener("click", () => done(db.users().find((u) => u.id === b.dataset.demo))));
        $("#siForm").addEventListener("submit", (e) => {
          e.preventDefault();
          const email = e.target.email.value.trim().toLowerCase(), u = db.users().find((x) => x.email === email);
          if (!u) { $("#siErr").textContent = "No demo account with that email in this browser. Sign up first, or use a demo account."; return; }
          done(u);
        });
      } };
  }

  // ---------- 11. pricing ----------
  function pricing() {
    return { title: "Offers and pricing", html: `
    <div class="wrap page">
      <div style="text-align:center;max-width:680px;margin:0 auto 32px"><div class="eyebrow">Offers</div><h1 style="font-size:36px;margin:8px 0">Three ways to start</h1><p class="muted">Start small with a fixed-price sprint. Keep going with an AI Chief of Staff, or embed an engineer full time. Same vetted engineers across all three.</p></div>
      <div class="grid g3">
        <div class="card pad-lg offer hl"><span class="badge">Most popular start</span><h3 style="margin-top:10px">AI Transformation Sprint</h3><div class="price"><b>$6,500</b> fixed · 14 days<div class="small"><span class="badge ok">Founding price $4,900</span></div></div>
          <p class="small from-diag">Starts from your <a href="#/diagnostic">free diagnostic roadmap</a></p>
          <ul><li>Day 1–3: map your workflows and rank them by hours saved and risk</li><li>Day 4–12: build the top one into production on your tools</li><li>Day 13–14: handover, training, a 90-day AI roadmap</li><li>Money back if nothing ships</li></ul>
          <a class="btn" href="#/services/sprint">Start a sprint</a></div>
        <div class="card pad-lg offer"><span class="badge grey">Ongoing</span><h3 style="margin-top:10px">AI Chief of Staff</h3><div class="price"><b>$4,500</b> / month · fractional</div>
          <ul><li>A senior FDE runs AI across your company, about 1.5 days a week</li><li>Agents for inbox, reporting, sales ops, support and hiring</li><li>Weekly ship log and an hours-saved scorecard</li><li>Tool choices, security and team training included</li></ul>
          <a class="btn ghost" href="#/contact?interest=chief-of-staff">Get an AI Chief of Staff</a></div>
        <div class="card pad-lg offer"><span class="badge grey">Full time</span><h3 style="margin-top:10px">Embedded FDE</h3><div class="price"><b>From $12k</b> / month</div>
          <ul><li>A senior forward-deployed engineer inside your team, full time</li><li>Owns a production AI system end to end</li><li>Paid partly on production milestones</li><li>Option to hire them after 3 months</li></ul>
          <a class="btn ghost" href="#/contact?interest=embedded-fde">Embed an engineer</a></div>
      </div>
      <div class="card pad-lg" style="margin-top:24px"><div class="grid g2" style="gap:24px">
        <div><h3>Hiring through the marketplace</h3><p class="small muted" style="margin-top:6px">Post any brief for free and pay the engineer's proposed price. Forwardline's marketplace fee is shown before you hire. Demo figures, not final terms.</p></div>
        <div><h3>For engineers</h3><p class="small muted" style="margin-top:6px">Joining the bench is free. You set your rate, with no recruiter cut on it.</p></div>
      </div></div>
    </div>` };
  }

  // ---------- 12. how it works ----------
  function how() {
    const steps = [["20-minute call or a posted brief", "Tell us where the hours go. No slides."], ["Proposals in 48 hours", "Engineers who have shipped AI in your kind of business send fixed or monthly proposals."], ["Ship on your stack", "They work in your tools: Google Workspace, Microsoft 365, Slack, HubSpot, Salesforce, Notion, your database."], ["Measure and hand over", "Hours saved, error rates and adoption tracked weekly. Your team gets the code, docs and training."]];
    const uses = [["Inbox and ops agent", "Triages email, drafts replies, updates the CRM, chases follow-ups."], ["Reporting on autopilot", "Weekly numbers pulled from every tool into one report, with commentary."], ["Sales research and outreach", "Account research and personalised first drafts, with a human approving each one."], ["Support copilot", "Answers from your docs and tickets, with a human handover when it's unsure."], ["Document workflows", "Contracts, invoices and forms extracted, checked and filed."], ["Internal knowledge assistant", "One place to ask about policies, clients and past projects."]];
    return { title: "How it works", html: `
    <div class="wrap page">
      <div style="max-width:720px"><div class="eyebrow">How it works</div><h1 style="font-size:36px;margin:8px 0">From manual work to production AI in weeks</h1><p class="lede">Built for companies that know AI matters, have tried a chatbot or two, and still have the same manual work as last year.</p></div>
      <div class="grid g4" style="margin-top:32px">${steps.map(([h, p], i) => `<div class="card"><span class="num">${i + 1}</span><h3 style="margin:10px 0 6px">${esc(h)}</h3><p class="small muted">${esc(p)}</p></div>`).join("")}</div>
      <h2 style="margin-top:56px">How clients move up</h2><p class="muted" style="margin-bottom:16px">Start free. Each step only happens if the last one paid off.</p>
      <ol class="ladder">${[["Free diagnostic", "Free", "30-minute call, roadmap in 48 hours", "#/diagnostic"], ["AI Transformation Sprint", "$4,900 founding · $6,500", "14 days, first workflow live", "#/services/sprint"], ["AI Chief of Staff", "$4,500/month", "Fractional, about 1.5 days a week", "#/services/chief-of-staff"], ["Embedded FDE", "From $12k/month", "Full time inside your team", "#/services/embedded-fde"]].map(([h, pr, d, href], i) => `<li><a class="card hover" href="${href}"><span class="num">${i}</span><b>${esc(h)}</b><span class="price-tag">${esc(pr)}</span><span class="small muted">${esc(d)}</span></a></li>`).join("")}</ol>
      <h2 style="margin-top:56px">What engineers ship</h2><p class="muted" style="margin-bottom:16px">A few things clients usually ask for first.</p>
      <div class="grid g3">${uses.map(([h, p]) => `<div class="card"><b>${esc(h)}</b><p class="small muted" style="margin-top:4px">${esc(p)}</p></div>`).join("")}</div>
      <div class="grid g2" style="margin-top:56px;gap:40px">
        <div><h2>For engineers</h2><p class="muted" style="margin:8px 0 16px">Independent, senior and AI-native? Join the Forwardline bench. You choose sprint, fractional or embedded work. Your track record goes on a profile you keep, with no recruiter cut on your rate.</p><a class="btn" href="#/apply">Apply to the bench</a></div>
        <div class="faq">
          <details><summary>Who are the engineers?</summary><p>Senior engineers who've owned AI systems in production, most from startups, consultancies and forward-deployed teams. Each passes a hands-on test: a messy brief, real APIs, working software by the end.</p></details>
          <details><summary>Is our data safe?</summary><p>Work happens in your accounts and on your infrastructure, under NDA. We use enterprise model APIs that don't train on your data, and we can work with self-hosted models.</p></details>
          <details><summary>What if the sprint doesn't ship?</summary><p>If nothing reaches production in the sprint, you get your money back.</p></details>
          <details><summary>Do we need a technical team?</summary><p>No. Most of our clients don't have an AI team. That's why they call us.</p></details>
        </div>
      </div>
    </div>` };
  }

  // ---------- 13. contact ----------
  function contact(rest, q) {
    const interest = q.get("interest") || "sprint";
    const opts = [["diagnostic", "Free AI Diagnostic"], ["sprint", "AI Transformation Sprint"], ["chief-of-staff", "AI Chief of Staff"], ["embedded-fde", "Embedded FDE"], ["join-as-engineer", "Joining as an engineer"]];
    return { title: "Book a call", html: `
    <div class="wrap page"><div class="grid g2" style="gap:40px;align-items:start">
      <div><div class="eyebrow">Talk to us</div><h1 style="font-size:36px;margin:8px 0">Book a 20-minute call</h1><p class="lede">Tell us where the manual work is. We reply within one working day with two call times and a first idea of what to build.</p></div>
      <form class="card pad-lg stack" id="leadForm" novalidate>
        <div class="grid g2"><label class="field">Name<input type="text" name="name" required autocomplete="name"></label><label class="field">Work email<input type="email" name="email" required autocomplete="email"></label></div>
        <div class="grid g2"><label class="field">Company<input type="text" name="company" autocomplete="organization"></label><label class="field">Your role<input type="text" name="role" autocomplete="organization-title"></label></div>
        <label class="field">Interested in<select name="interest">${opts.map(([v, l]) => `<option value="${v}" ${v === interest ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="field">Where does the manual work happen?<textarea name="message" placeholder="e.g. our ops team spends 2 days a week copying orders from email into the ERP"></textarea></label>
        ${HP}
        <button class="btn" type="submit">Send</button>
        <div id="formMsg" class="small" role="status"></div>
      </form>
    </div></div>`,
      after() {
        // Set window.FORWARDLINE_FORM_ENDPOINT to the enquiry address to receive submissions.
        $("#leadForm").addEventListener("submit", async (e) => {
          e.preventDefault();
          const f = e.target, msg = $("#formMsg"), FORM_ENDPOINT = window.FORWARDLINE_FORM_ENDPOINT || "";
          if (!f.name.value.trim() || !EMAIL_RE.test(f.email.value.trim())) { msg.textContent = "Add your name and a valid work email."; return; }
          const data = Object.fromEntries(new FormData(f));
          if (q.get("about")) data.about = q.get("about");
          msg.textContent = FORM_ENDPOINT ? "Sending…" : "";
          const r = await sendLead(f, data, "enquiries");
          f.reset();
          msg.textContent = r === "saved" ? (FORM_ENDPOINT ? "It didn't send, so we saved it in this browser. Please try again later." : "Saved in this browser. The form isn't connected yet, so nothing was sent.") : "Got it. We'll reply within one working day.";
        });
      } };
  }

  // ---------- services catalogue ----------
  const catName = (id) => (SEED.categories.find((c) => c.id === id) || {}).name || id;
  function packageCard(k) {
    const t = db.talentById(k.engineerId), from = Math.min.apply(null, k.tiers.map((x) => x.price));
    return `<article class="card hover" style="display:flex;flex-direction:column">
      <div class="small muted">${esc(catName(k.category))}</div>
      <h3 style="margin:4px 0 6px"><a href="#/services/${esc(k.id)}">${esc(k.title)}</a></h3>
      <p class="small" style="flex:1">${esc(k.summary)}</p>
      ${t ? `<div class="row small" style="margin:12px 0">${av(t.name, t.color, "sm")}<span>${esc(t.name)}</span>${t.rating ? `<span class="stars">★ ${t.rating.toFixed(1)}</span>` : ""}</div>` : ""}
      <div class="row between"><span class="small muted">From <b style="color:var(--ink);font-size:18px">${money(from)}</b></span><a class="btn ghost sm" href="#/services/${esc(k.id)}">See tiers</a></div>
    </article>`;
  }
  function servicesRoute(rest) { return rest[0] ? serviceDetail(rest[0]) : servicesList(); }
  function servicesList() {
    const o = SEED.offers;
    return { title: "Services", html: `
    <div class="wrap page">
      <div class="page-head"><div><div class="eyebrow">Services</div><h1 style="font-size:34px;margin-top:6px">Buy AI work at a fixed price</h1><p class="muted">Start with a core offer, or pick a package scoped by the engineer who builds it.</p></div></div>
      <div class="card pad-lg diag-card"><div><span class="badge ok">Step 0 · Start here, free</span><h2 style="font-size:24px;margin:10px 0 6px">Free AI Diagnostic</h2><p class="muted">A 30-minute call. Within 48 hours, a 1-page roadmap of the 3 workflows that would save your team the most hours, with a fixed price for the first one.</p></div><a class="btn" href="#/diagnostic">Book your free diagnostic</a></div>
      <h2 style="font-size:22px;margin:32px 0 12px">Core offers</h2>
      <div class="grid g3">${o.map((x, i) => `<div class="card pad-lg offer ${i === 0 ? "hl" : ""}">
        ${i === 0 ? `<span class="badge">Most popular start</span>` : `<span class="badge grey">${i === 1 ? "Ongoing" : "Full time"}</span>`}
        <h3 style="margin-top:10px">${esc(x.title)}</h3>
        <div class="price">${x.founding ? `<b>${esc(x.founding)}</b> <span class="small muted">founding price · regular ${esc(x.price)}</span>` : `<b>${esc(x.price)}</b>`}<div class="small muted">${esc(x.term)}</div></div>
        ${x.id === "sprint" ? `<p class="small from-diag">Starts from your <a href="#/diagnostic">free diagnostic roadmap</a></p>` : ""}
        <ul>${x.points.map((pt) => `<li>${esc(pt)}</li>`).join("")}</ul>
        <a class="btn ${i === 0 ? "" : "ghost"}" href="#/services/${esc(x.id)}">${i === 0 ? "Start a sprint" : "See details"}</a></div>`).join("")}</div>
      <div class="page-head" style="margin-top:48px"><div><h2 style="font-size:22px">Engineer packages</h2><p class="muted small">Each comes in Basic, Standard and Premium.</p></div>
        <label class="small muted row" style="gap:6px">Category <select id="svcCat" style="width:auto;padding:6px 8px"><option value="">All</option>${SEED.categories.filter((c) => SEED.packages.some((k) => k.category === c.id)).map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select></label></div>
      <div class="grid g3" id="svcList"></div>
    </div>`,
      after() {
        const paint = () => { const c = $("#svcCat").value; $("#svcList").innerHTML = SEED.packages.filter((k) => !c || k.category === c).map(packageCard).join(""); };
        $("#svcCat").addEventListener("change", paint); paint();
      } };
  }
  function startFromService(draft) {
    ls.set("draft", draft);
    const u = db.session();
    if (!u || u.role !== "client") { toast("Log in with a client account to continue."); go("#/signin?role=client&next=" + encodeURIComponent("#/post")); }
    else go("#/post");
  }
  function serviceDetail(id) {
    const offer = SEED.offers.find((x) => x.id === id);
    if (offer) {
      const monthly = offer.id !== "sprint";
      return { title: offer.title, html: `
      <div class="wrap page" style="max-width:860px">
        <p class="small"><a href="#/services">← All services</a></p>
        <div class="card pad-lg offer hl" style="margin-top:12px">
          <div class="eyebrow">Core offer</div><h1 style="font-size:30px;margin:6px 0">${esc(offer.title)}</h1>
          <div class="price">${offer.founding ? `<b>${esc(offer.founding)}</b> <span class="muted">founding price · regular ${esc(offer.price)}</span>` : `<b>${esc(offer.price)}</b>`}<div class="muted">${esc(offer.term)}</div></div>
          <ul>${offer.points.map((pt) => `<li>${esc(pt)}</li>`).join("")}</ul>
          <div class="row" style="margin-top:16px"><button class="btn" id="offerGo">Continue</button><a class="btn ghost" href="#/contact?interest=${esc(offer.id)}">Book a 20-min call first</a></div>
          <p class="small muted" style="margin-top:8px">Continue opens a project brief prefilled with this offer.</p>
        </div>
      </div>`,
        after() {
          $("#offerGo").addEventListener("click", () => startFromService({
            title: offer.title + " for our team", category: offer.id === "chief-of-staff" ? "Strategy" : "Operations",
            description: offer.title + " (" + offer.term + "). " + offer.points.join(". ") + ".", skills: "LLM agents, AI strategy",
            engagement: offer.id === "sprint" ? "sprint" : offer.id === "chief-of-staff" ? "fractional" : "embedded",
            budgetType: monthly ? "monthly" : "fixed", budget: offer.id === "sprint" ? 4900 : offer.id === "chief-of-staff" ? 4500 : 12000,
            duration: offer.id === "sprint" ? "2 weeks" : "6+ months", level: "Expert", fromPackage: offer.title, packageId: offer.id }));
        } };
    }
    const k = SEED.packages.find((x) => x.id === id);
    if (!k) return notFound();
    const t = db.talentById(k.engineerId);
    return { title: k.title, html: `
    <div class="wrap page">
      <p class="small"><a href="#/services">← All services</a></p>
      <div class="layout-main" style="margin-top:12px">
        <div class="stack">
          <div class="card pad-lg">
            <div class="small muted">${esc(catName(k.category))}</div>
            <h1 style="font-size:30px;margin:6px 0 10px">${esc(k.title)}</h1>
            <p>${esc(k.summary)}</p>
            <div style="margin-top:12px">${chips(k.skills)}</div>
          </div>
          <div class="grid g3" role="radiogroup" aria-label="Choose a tier">${k.tiers.map((x, i) => `<label class="card tier ${i === 1 ? "on" : ""}">
            <input type="radio" name="tier" value="${i}" ${i === 1 ? "checked" : ""} class="sr">
            <div class="row between"><b>${esc(x.name)}</b>${i === 1 ? `<span class="badge">Most chosen</span>` : ""}</div>
            <div style="font-size:26px;font-weight:700;letter-spacing:-.02em;margin:6px 0">${money(x.price)}</div>
            <div class="small muted">${x.days}-day delivery</div>
            <ul class="small" style="list-style:none;margin-top:10px">${x.includes.map((it) => `<li style="padding:3px 0 3px 20px;position:relative"><span style="position:absolute;left:0;color:var(--brand);font-weight:700" aria-hidden="true">✓</span>${esc(it)}</li>`).join("")}</ul>
          </label>`).join("")}</div>
        </div>
        <aside class="stack">
          <div class="card pad-lg">
            <div class="small muted">Selected tier</div>
            <div class="row between" style="margin:4px 0 12px"><b id="tierName"></b><b id="tierPrice" style="font-size:22px"></b></div>
            <div class="small muted" id="tierDays"></div>
            <button class="btn" style="width:100%;margin-top:16px" id="pkgGo">Continue</button>
            <p class="small muted" style="margin-top:8px">Opens a project brief prefilled with this package. Nothing is charged in the demo.</p>
          </div>
          ${t ? `<div class="card"><div class="small muted">Built by</div><div class="row" style="margin-top:8px">${av(t.name, t.color)}<div><b><a href="#/talent/${esc(t.id)}">${esc(t.name)}</a></b><div class="small muted">${esc(t.title)}</div></div></div></div>` : ""}
        </aside>
      </div>
    </div>`,
      after(m) {
        const sel = () => k.tiers[Number(($("[name=tier]:checked", m) || {}).value || 1)];
        const paint = () => { const x = sel(); $("#tierName").textContent = x.name; $("#tierPrice").textContent = money(x.price); $("#tierDays").textContent = x.days + "-day delivery"; $$(".tier", m).forEach((c) => c.classList.toggle("on", c.querySelector("input").checked)); };
        $$("[name=tier]", m).forEach((r) => r.addEventListener("change", paint)); paint();
        $("#pkgGo").addEventListener("click", () => {
          const x = sel();
          startFromService({ title: k.title + " (" + x.name + ")", category: { finance: "Finance", support: "Customer support", data: "Data", sales: "Sales", knowledge: "Operations", docs: "Operations" }[k.category] || "Operations",
            description: k.summary + "\n\nPackage: " + x.name + " tier, " + x.days + "-day delivery.\nIncludes: " + x.includes.join("; ") + ".", skills: k.skills.join(", "),
            engagement: "sprint", budgetType: "fixed", budget: x.price, duration: x.days <= 7 ? "1 week" : x.days <= 14 ? "2 weeks" : "3 weeks", level: "Expert",
            fromPackage: k.title + " · " + x.name, packageId: k.id, tier: x.name, engineerId: k.engineerId });
        });
      } };
  }

  // ---------- apply as an engineer ----------
  function slots() {
    const out = [], d = new Date(); d.setHours(0, 0, 0, 0);
    while (out.length < 9) { d.setDate(d.getDate() + 1); if (d.getDay() === 0 || d.getDay() === 6) continue; [10, 14, 17].forEach((h) => { const x = new Date(d); x.setHours(h); out.push(x.toISOString()); }); }
    return out.slice(0, 9);
  }
  function apply() {
    const A = Object.assign({ name: "", email: "", location: "", headline: "", link: "", skills: "", years: "5", specialty: "ops", p1title: "", p1link: "", p1result: "", p2title: "", p2link: "", p2result: "", rate: 120, availability: "Available now", commitment: "Part time", slot: "" }, ls.get("applyDraft", {}));
    let step = 1;
    const labels = ["Profile", "Skills", "AI projects", "Rate", "Vetting call"];
    const url = (v) => /^https?:\/\/[^\s.]+\.[^\s]+$/i.test(v);
    const fmtSlot = (iso) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const body = () => {
      if (step === 1) return `<h2>Your profile</h2><p class="muted">Tell us who you are. Clients see your name and headline.</p>
        <div class="grid g2"><label class="field">Full name<input type="text" name="name" autocomplete="name" value="${esc(A.name)}"></label><label class="field">Email<input type="email" name="email" autocomplete="email" value="${esc(A.email)}"></label></div>
        <div class="grid g2"><label class="field">Location<input type="text" name="location" value="${esc(A.location)}" placeholder="City, country"></label><label class="field">LinkedIn or GitHub<input type="text" name="link" value="${esc(A.link)}" placeholder="https://"></label></div>
        <label class="field">Headline<input type="text" name="headline" maxlength="90" value="${esc(A.headline)}" placeholder="e.g. Forward-deployed engineer · support copilots and RAG"></label>`;
      if (step === 2) return `<h2>Skills</h2><p class="muted">What you're strongest at.</p>
        <label class="field">Main specialty<select name="specialty">${SEED.categories.map((c) => `<option value="${esc(c.id)}" ${A.specialty === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
        <label class="field">Skills<span class="hint">Comma separated, 3 to 10.</span><input type="text" name="skills" value="${esc(A.skills)}" placeholder="Python, RAG, Zendesk, Evaluation"></label>
        <label class="field">Years building software<select name="years">${["2", "3", "5", "8", "10", "15"].map((y) => `<option value="${y}" ${A.years === y ? "selected" : ""}>${y}+ years</option>`).join("")}</select></label>`;
      if (step === 3) return `<h2>AI projects you've shipped</h2><p class="muted">At least one that reached production, with a link (repo, demo, case study or write-up).</p>
        ${[1, 2].map((n) => `<fieldset class="card stack" style="background:var(--bg-soft)"><legend class="small muted" style="padding:0 4px">Project ${n}${n === 2 ? " (optional)" : ""}</legend>
          <label class="field">What you built<input type="text" name="p${n}title" value="${esc(A["p" + n + "title"])}" placeholder="e.g. Invoice extraction into NetSuite"></label>
          <label class="field">Link<input type="text" name="p${n}link" value="${esc(A["p" + n + "link"])}" placeholder="https://"></label>
          <label class="field">Result<input type="text" name="p${n}result" value="${esc(A["p" + n + "result"])}" placeholder="e.g. 1,200 invoices a month, 96% straight-through"></label></fieldset>`).join("")}`;
      if (step === 4) return `<h2>Rate and availability</h2><p class="muted">You keep your rate. No recruiter cut.</p>
        <div class="grid g2"><label class="field">Hourly rate (USD)<input type="number" name="rate" min="1" value="${esc(A.rate)}"></label>
        <label class="field">Availability<select name="availability">${["Available now", "Available in 2 weeks", "Available in 1 month"].map((x) => `<option ${A.availability === x ? "selected" : ""}>${x}</option>`).join("")}</select></label></div>
        <fieldset class="grid g2" style="border:0"><legend class="field" style="margin-bottom:6px">Commitment</legend>${["Part time", "Full time"].map((x) => `<label class="choice"><input type="radio" name="commitment" value="${x}" ${A.commitment === x ? "checked" : ""}><b>${x}</b></label>`).join("")}</fieldset>`;
      return `<h2>Book your vetting call</h2><p class="muted">30 minutes with a senior FDE, then a hands-on build test. Times are in your time zone.</p>
        <fieldset class="grid g3" style="border:0"><legend class="sr">Pick a time</legend>${slots().map((x) => `<label class="choice" style="padding:10px"><input type="radio" name="slot" value="${x}" ${A.slot === x ? "checked" : ""}><span class="small">${esc(fmtSlot(x))}</span></label>`).join("")}</fieldset>`;
    };
    return { title: "Apply as an engineer", html: `
    <div class="wrap page" style="max-width:760px">
      <div class="eyebrow">Join the bench</div><h1 style="font-size:32px;margin:6px 0 20px">Apply as a forward-deployed engineer</h1>
      <form class="card pad-lg stack" id="apForm" novalidate>
        <div id="apSteps"></div><div class="stack" id="apBody"></div>
        ${HP}
        <div class="err" id="apErr" role="alert"></div>
        <div class="row between"><button type="button" class="btn plain" id="apBack">Back</button><button type="submit" class="btn" id="apNext">Next</button></div>
      </form>
    </div>`,
      after() {
        const f = $("#apForm");
        const paint = () => {
          $("#apSteps").innerHTML = `<ol class="steps" aria-label="Progress">${labels.map((l, i) => `<li class="${i + 1 === step ? "on" : i + 1 < step ? "done" : ""}" ${i + 1 === step ? 'aria-current="step"' : ""}>Step ${i + 1}. ${l}</li>`).join("")}</ol>`;
          $("#apBody").innerHTML = body(); $("#apErr").textContent = "";
          $("#apBack").style.visibility = step === 1 ? "hidden" : "visible";
          $("#apNext").textContent = step === 5 ? "Submit application" : "Next";
        };
        const collect = () => { $$("#apBody [name]").forEach((el) => { if (el.type === "radio") { if (el.checked) A[el.name] = el.value; } else A[el.name] = el.value; }); ls.set("applyDraft", A); };
        const validate = () => {
          if (step === 1) { if (A.name.trim().length < 2) return "Enter your full name."; if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(A.email.trim())) return "Enter a valid email address."; if (A.link && !url(A.link.trim())) return "The profile link should start with https://"; }
          if (step === 2) { const n = A.skills.split(",").filter((x) => x.trim()).length; if (n < 3 || n > 10) return "List 3 to 10 skills (" + n + " so far)."; }
          if (step === 3) { if (A.p1title.trim().length < 4) return "Describe at least one AI project you shipped."; if (!url(A.p1link.trim())) return "Add a link for project 1, starting with https://"; if (A.p2link.trim() && !url(A.p2link.trim())) return "The link for project 2 should start with https://"; }
          if (step === 4 && !(Number(A.rate) > 0)) return "Enter an hourly rate above zero.";
          if (step === 5 && !A.slot) return "Pick a time for your vetting call.";
          return "";
        };
        $("#apBack").addEventListener("click", () => { collect(); step = Math.max(1, step - 1); paint(); });
        f.addEventListener("submit", async (e) => {
          e.preventDefault(); collect();
          const msg = validate(); if (msg) { $("#apErr").textContent = msg; return; }
          if (step < 5) { step++; paint(); return; }
          const done = (title, note) => {
            ls.set("applyDraft", {});
            $("main .view").innerHTML = `<div class="wrap page" style="max-width:640px"><div class="card pad-lg stack" id="apDone"><span class="badge ok">✓ ${esc(title)}</span><h1 style="font-size:28px">Thanks, ${esc(A.name.split(" ")[0])}</h1><p>${esc(note)}</p><p class="small muted">Vetting call: ${esc(fmtSlot(A.slot))}</p><div class="row"><a class="btn" href="#/projects">Browse open projects</a><a class="btn ghost" href="#/">Home</a></div></div></div>`;
          };
          const endpoint = window.FORWARDLINE_FORM_ENDPOINT || "";
          $("#apNext").disabled = true; $("#apErr").textContent = endpoint ? "Sending…" : "";
          const r = await sendLead(f, Object.assign({}, A, { interest: "join-as-engineer" }), "applications");
          if (r === "saved") done("Application saved", endpoint ? "It didn't send, so we saved it in this browser. Please try again later." : "Your application is saved in this browser. The form isn't connected yet, so it wasn't sent.");
          else done("Application sent", "We'll confirm your vetting call by email within one working day.");
        });
        paint();
      } };
  }

  // ---------- free AI diagnostic ----------
  function diagnostic() {
    const D = Object.assign({ name: "", email: "", company: "", size: "", revenue: "", team: "", heard: "", tried: "", slot: "" }, ls.get("diagDraft", {}));
    const fmtSlot = (iso) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const revenues = ["Under $5M", "$5M–$20M", "$20M–$100M", "$100M–$500M", "$500M+"];
    const heards = ["LinkedIn", "X", "Google", "ChatGPT/Perplexity", "Newsletter", "Referral", "Podcast/webinar", "Other"];
    const sizes = ["1-20", "20-100", "100-500", "500+"];
    const teams = [["ops", "Operations"], ["finance", "Finance"], ["support", "Support"], ["sales", "Sales"], ["other", "Other"]];
    return { title: "Free AI Diagnostic", html: `
    <div class="wrap page"><div class="grid g2 diag" style="gap:40px;align-items:start">
      <div><div class="eyebrow">Start here, free</div><h1 style="font-size:36px;margin:8px 0">Free AI Diagnostic</h1>
        <p class="lede">A 30-minute call. Within 48 hours, a 1-page roadmap of the 3 workflows that would save your team the most hours, with a fixed price for the first one.</p>
        <ul class="ticks" style="margin-top:20px"><li>A senior forward-deployed engineer on the call, not a salesperson</li><li>We rank your workflows by hours saved and risk</li><li>Keep the roadmap, whether or not you work with us</li><li>If you go ahead, the first workflow becomes your <a href="#/services/sprint">Sprint</a></li></ul></div>
      <form class="card pad-lg stack" id="dgForm" novalidate>
        <div class="grid g2"><label class="field">Your name<input type="text" name="name" autocomplete="name" value="${esc(D.name)}"></label><label class="field">Work email<input type="email" name="email" autocomplete="email" value="${esc(D.email)}"></label></div>
        <label class="field">Company<input type="text" name="company" autocomplete="organization" value="${esc(D.company)}"></label>
        <div class="grid g2"><label class="field">Team size<select name="size"><option value="">Choose…</option>${sizes.map((x) => `<option ${D.size === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
        <label class="field">Company revenue<select name="revenue"><option value="">Choose…</option>${revenues.map((x) => `<option ${D.revenue === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label></div>
        <div class="grid g2"><label class="field">Which team loses the most hours?<select name="team"><option value="">Choose…</option>${teams.map(([v, l]) => `<option value="${v}" ${D.team === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="field">How did you hear about us?<select name="heard"><option value="">Choose… (optional)</option>${heards.map((x) => `<option ${D.heard === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label></div>
        <label class="field">What have you tried with AI so far?<span class="hint">A chatbot, Copilot, a pilot that stalled, nothing yet. All fine.</span><textarea name="tried" rows="3" maxlength="1000">${esc(D.tried)}</textarea></label>
        <fieldset style="border:0"><legend class="field" style="margin-bottom:6px">Preferred call slot <span class="hint">(your time zone)</span></legend><div class="grid g3">${slots().map((x) => `<label class="choice" style="padding:10px"><input type="radio" name="slot" value="${x}" ${D.slot === x ? "checked" : ""}><span class="small">${esc(fmtSlot(x))}</span></label>`).join("")}</div></fieldset>
        ${HP}
        <div class="err" id="dgErr" role="alert"></div>
        <button class="btn" type="submit" id="dgGo">Book my free diagnostic</button>
        <p class="small muted">No cost and no commitment.</p>
      </form>
    </div></div>`,
      after() {
        const f = $("#dgForm");
        const collect = () => { $$("#dgForm [name]:not([name=website])").forEach((el) => { if (el.type === "radio") { if (el.checked) D[el.name] = el.value; } else D[el.name] = el.value; }); ls.set("diagDraft", D); };
        const validate = () => {
          if (D.name.trim().length < 2) return ["name", "Enter your name."];
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(D.email.trim())) return ["email", "Enter a valid email address."];
          if (FREE_MAIL.test(D.email.trim())) return ["email", "Use your work email, not a personal one."];
          if (D.company.trim().length < 2) return ["company", "Enter your company name."];
          if (!D.size) return ["size", "Choose your team size."];
          if (!D.revenue) return ["revenue", "Choose your company revenue."];
          if (!D.team) return ["team", "Choose the team that loses the most hours."];
          if (!D.slot) return ["slot", "Pick a time for the call."];
          return null;
        };
        f.addEventListener("input", collect);
        f.addEventListener("submit", async (e) => {
          e.preventDefault(); collect();
          $$("#dgForm [aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
          const bad = validate();
          if (bad) { $("#dgErr").textContent = bad[1]; const el = $(`#dgForm [name="${bad[0]}"]`); if (el) { if (el.type !== "radio") el.setAttribute("aria-invalid", "true"); el.focus(); } return; }
          const done = (sent) => {
            ls.set("diagDraft", {});
            $("main .view").innerHTML = `<div class="wrap page" style="max-width:640px"><div class="card pad-lg stack" id="dgDone"><span class="badge ok">✓ ${sent ? "Diagnostic booked" : "Saved"}</span><h1 style="font-size:28px">Diagnostic booked. Your roadmap arrives within 48 hours of the call.</h1><p class="small muted">Call: ${esc(fmtSlot(D.slot))} · ${esc(D.company)}</p>${sent ? `<p>We'll email the invite to ${esc(D.email)}.</p>` : `<p class="small muted">Saved in this browser. The form isn't connected yet, so nothing was sent.</p>`}<div class="row"><a class="btn" href="#/services">See what comes next</a><a class="btn ghost" href="#/">Home</a></div></div></div>`;
          };
          $("#dgGo").disabled = true; $("#dgErr").textContent = window.FORWARDLINE_FORM_ENDPOINT ? "Sending…" : "";
          const r = await sendLead(f, Object.assign({}, D, { interest: "diagnostic" }), "diagnostics");
          done(r !== "saved");
        });
      } };
  }

  // ---------- free tools: copy / print helpers ----------
  function copyText(text) {
    const fallback = () => { const t = document.createElement("textarea"); t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0"; document.body.appendChild(t); t.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (e) { ok = false; } t.remove(); return ok; };
    const report = (ok) => toast(ok ? "Copied to your clipboard." : "Couldn't copy. Select the text and copy it instead.");
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(() => report(true), () => report(fallback()));
    else report(fallback());
  }
  function printPart(el) {
    document.body.classList.add("print-one"); el.classList.add("print-target");
    const clean = () => { document.body.classList.remove("print-one"); el.classList.remove("print-target"); window.removeEventListener("afterprint", clean); };
    window.addEventListener("afterprint", clean);
    window.print();
    setTimeout(clean, 1000);
  }
  const toDiag = (line) => `<div class="tool-cta no-print"><span>${esc(line)}</span><a class="btn accent" href="#/diagnostic">Book a free AI diagnostic</a></div>`;

  // ---------- the AI Transformation Map (ungated) ----------
  const READY_Q = [
    "We know which workflows eat the most hours each week",
    "A named person owns AI work, with time set aside for it",
    "Our key data sits in systems we can export from or connect to",
    "Our main processes are written down and mostly followed",
    "Staff already use AI tools like ChatGPT, Copilot or Claude at work",
    "We have a policy on what data can go into AI tools",
    "We can name one workflow where halving the time would really matter",
    "A few people could spend 2 hours a week testing a new tool",
    "There is budget for AI work this year",
    "We measure the results of process changes (time, errors, cost)",
  ];
  const READY_SCALE = ["No", "Partly", "Mostly", "Yes"];
  const READY_BANDS = [
    [0, "Groundwork first", "Before building, write down one high-hours workflow and agree a data policy. A diagnostic will tell you which workflow to start with."],
    [40, "Ready to pilot", "You have enough in place to ship one workflow in a few weeks. Pick the one with the most hours and the least risk, and measure it from day one."],
    [70, "Ready to scale", "You can run several workflows at once. What holds you back now is engineering time, not readiness."],
  ];
  const INTERVIEW = [
    "Walk me through a normal week. Where do the hours go?",
    "Which task do you put off or dread, and why?",
    "What do you copy from one system into another?",
    "Where do mistakes happen, and what does one cost when it does?",
    "What are you usually waiting on other people for?",
    "Which decisions follow clear rules, and which need your judgement?",
    "What have you tried with AI so far? What stuck and what didn't?",
    "If this task took half the time, what would you do with the hours?",
    "What would stop you trusting an automated version of this?",
    "Who else should we talk to about this work?",
  ];
  const TRIAGE = [
    ["Quick wins", "High impact, low effort. Start here.", ["Invoice data entry into the ERP", "Weekly KPI report from 4 tools", "Support ticket tagging and routing"], "q-win"],
    ["Big bets", "High impact, high effort. Plan these next.", ["Support copilot over all your docs", "Quote-to-cash across CRM, billing and ERP"], "q-bet"],
    ["Fill-ins", "Low impact, low effort. Do them when there's slack.", ["Meeting notes into the CRM", "First drafts of job descriptions"], "q-fill"],
    ["Not yet", "Low impact, high effort. Park them.", ["Training a custom model", "Rebuilding a report nobody reads"], "q-park"],
  ];
  const ROADMAP = [
    ["Days 1–30", "Pick and prove", ["Name one owner for AI work", "List your top 10 workflows with hours per week", "Choose one quick win from the triage grid", "Measure its time and error rate today", "Ship a working version to 2 or 3 users"]],
    ["Days 31–60", "Ship and measure", ["Put it into daily use with a human check", "Track hours saved every week", "Write the runbook: what it does, who to call", "Pick the next 2 workflows from the grid"]],
    ["Days 61–90", "Scale", ["Roll it out to the whole team", "Retire the old manual steps", "Compare running cost with hours saved", "Decide build or buy for next quarter"]],
  ];
  const roadmapText = () => "30/60/90 AI roadmap\nCompany: ________   Owner: ________   Start date: ________\n\n" + ROADMAP.map(([d, h, items]) => `${d}: ${h}\n` + items.map((x) => `[ ] ${x}`).join("\n") + "\nNotes: ________________________________").join("\n\n") + "\n\nFrom the AI Transformation Map, Forwardline";
  const interviewText = () => "Stakeholder interview script (30 minutes)\nName: ________   Team: ________   Date: ________\n\n" + INTERVIEW.map((x, i) => `${i + 1}. ${x}\n   Notes:`).join("\n\n") + "\n\nFrom the AI Transformation Map, Forwardline";

  function mapRoute() {
    const tools = [["tool-survey", "Readiness score"], ["tool-script", "Interview script"], ["tool-calc", "Hours-lost calculator"], ["tool-triage", "Triage grid"], ["tool-roadmap", "30/60/90 roadmap"]];
    return { title: "The AI Transformation Map", html: `
    <section class="hero map-hero"><div class="wrap">
      <div class="eyebrow">Free, no sign-up</div>
      <h1 style="max-width:780px;margin:10px 0 12px">The AI Transformation Map</h1>
      <p class="lede">Five tools we use with clients, free to use with your own team. Score your readiness, interview the people who do the work, put a price on the lost hours, pick what to build first, and plan 90 days.</p>
      <nav class="toolnav" aria-label="Tools on this page">${tools.map(([id, l], i) => `<button type="button" class="pill" data-jump="${id}">${i + 1}. ${esc(l)}</button>`).join("")}</nav>
    </div></section>
    <div class="wrap page map">

      <section class="card pad-lg tool" id="tool-survey" aria-labelledby="h-survey">
        <div class="eyebrow">Tool 1</div><h2 id="h-survey">AI readiness score</h2><p class="muted">10 statements. Answer for your company as it is today, not as you'd like it to be.</p>
        <form id="rdForm" novalidate class="stack" style="margin-top:16px">
          ${READY_Q.map((q, i) => `<fieldset class="rq"><legend><span class="muted">${i + 1}.</span> ${esc(q)}</legend><div class="seg">${READY_SCALE.map((l, v) => `<label><input type="radio" name="r${i}" value="${v}"><span>${l}</span></label>`).join("")}</div></fieldset>`).join("")}
          <div class="err" id="rdErr" role="alert"></div>
          <div class="row"><button class="btn" type="submit">See my score</button></div>
        </form>
        <div id="rdOut" class="result" hidden></div>
        ${toDiag("Want a second opinion on your score? We'll go through it on the call.")}
      </section>

      <section class="card pad-lg tool" id="tool-script" aria-labelledby="h-script">
        <div class="row between"><div><div class="eyebrow">Tool 2</div><h2 id="h-script">Stakeholder interview script</h2></div>
          <div class="row no-print"><button class="btn ghost sm" type="button" data-copy="script">Copy</button><button class="btn ghost sm" type="button" data-print="tool-script">Print</button></div></div>
        <p class="muted">30 minutes with someone who does the work, not their manager. Ask for real examples, take notes, and don't pitch a solution.</p>
        <ol class="script">${INTERVIEW.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>
        ${toDiag("Rather we ran the interviews? It's part of the diagnostic.")}
      </section>

      <section class="card pad-lg tool" id="tool-calc" aria-labelledby="h-calc">
        <div class="eyebrow">Tool 3</div><h2 id="h-calc">Hours-lost calculator</h2><p class="muted">What one repetitive workflow costs you each year.</p>
        <form id="calcForm" class="grid g3" style="margin-top:16px" novalidate>
          <label class="field">People doing it<input type="number" name="people" min="1" max="10000" step="1" value="5" inputmode="numeric"></label>
          <label class="field">Hours each, per week<input type="number" name="hours" min="0" max="60" step="0.5" value="6" inputmode="decimal"></label>
          <label class="field">Loaded cost per hour (USD)<span class="hint">Salary plus overheads</span><input type="number" name="rate" min="0" max="2000" step="1" value="55" inputmode="numeric"></label>
        </form>
        <div class="calc-out" id="calcOut" aria-live="polite"></div>
        <p class="small muted">Assumes 46 working weeks a year. Most first workflows save 40–70% of the time spent on them.</p>
        ${toDiag("We'll find the 3 workflows with the biggest number here.")}
      </section>

      <section class="card pad-lg tool" id="tool-triage" aria-labelledby="h-triage">
        <div class="eyebrow">Tool 4</div><h2 id="h-triage">Triage grid: what to build first</h2>
        <p class="muted">Impact is hours saved times people affected. Effort is how many systems it touches and how much judgement it needs. Start top left.</p>
        <div class="triage" role="list">${TRIAGE.map(([h, d, ex, cls]) => `<div class="tq ${cls}" role="listitem"><b>${esc(h)}</b><span class="small">${esc(d)}</span><ul>${ex.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`).join("")}</div>
        <div class="triage-axes small muted" aria-hidden="true"><span>← Low effort</span><span>High effort →</span></div>
        ${toDiag("Not sure where yours land? We'll place them on the grid for you.")}
      </section>

      <section class="card pad-lg tool" id="tool-roadmap" aria-labelledby="h-roadmap">
        <div class="row between"><div><div class="eyebrow">Tool 5</div><h2 id="h-roadmap">1-page 30/60/90 roadmap</h2></div>
          <div class="row no-print"><button class="btn ghost sm" type="button" data-copy="roadmap">Copy</button><button class="btn ghost sm" type="button" data-print="tool-roadmap">Print</button></div></div>
        <p class="muted">Fill it in with your owner. Keep it to one page.</p>
        <p class="small" style="margin-top:12px">Company: ____________ &nbsp; Owner: ____________ &nbsp; Start date: ____________</p>
        <div class="grid g3" style="margin-top:12px">${ROADMAP.map(([d, h, items]) => `<div class="rm"><div class="eyebrow">${esc(d)}</div><h3 style="margin:4px 0 8px">${esc(h)}</h3><ul class="boxes">${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul><div class="small muted" style="margin-top:8px">Notes: ____________</div></div>`).join("")}</div>
        ${toDiag("Get your roadmap filled in for you, with a fixed price for step one.")}
      </section>

      <section class="nl-section no-print">${nlBlock("map")}</section>
    </div>`,
      after(m) {
        $$("[data-jump]", m).forEach((b) => b.addEventListener("click", () => { const t = $("#" + b.dataset.jump); t.scrollIntoView({ behavior: "smooth", block: "start" }); const h = $("h2", t); h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }));
        $$("[data-copy]", m).forEach((b) => b.addEventListener("click", () => copyText(b.dataset.copy === "script" ? interviewText() : roadmapText())));
        $$("[data-print]", m).forEach((b) => b.addEventListener("click", () => printPart($("#" + b.dataset.print))));
        // readiness survey
        const saved = ls.get("readiness", {});
        Object.keys(saved).forEach((k) => { const el = $(`#rdForm input[name="${k}"][value="${saved[k]}"]`); if (el) el.checked = true; });
        $("#rdForm").addEventListener("change", () => { const a = {}; $$("#rdForm input:checked").forEach((el) => { a[el.name] = el.value; }); ls.set("readiness", a); });
        $("#rdForm").addEventListener("submit", (e) => {
          e.preventDefault();
          const missing = READY_Q.map((_, i) => i).filter((i) => !$(`#rdForm input[name="r${i}"]:checked`));
          if (missing.length) { $("#rdErr").textContent = `Answer all 10 (${missing.length} left). Next: question ${missing[0] + 1}.`; $(`#rdForm input[name="r${missing[0]}"]`).focus(); return; }
          $("#rdErr").textContent = "";
          const sum = READY_Q.reduce((n, _, i) => n + Number($(`#rdForm input[name="r${i}"]:checked`).value), 0);
          const score = Math.round((sum / (READY_Q.length * 3)) * 100);
          const band = READY_BANDS.filter((b) => score >= b[0]).pop();
          const out = $("#rdOut");
          out.innerHTML = `<div class="score" aria-label="Score ${score} out of 100"><b>${score}</b><span>/100</span></div><div><div class="eyebrow">Your verdict</div><h3 style="margin:4px 0">${esc(band[1])}</h3><p class="small">${esc(band[2])}</p><div class="meter" aria-hidden="true"><i style="width:${score}%"></i></div><p class="small muted">0–39 Groundwork first · 40–69 Ready to pilot · 70–100 Ready to scale</p></div>`;
          out.hidden = false; out.setAttribute("tabindex", "-1"); out.focus();
        });
        // hours-lost calculator
        const fmtN = (n) => Math.round(n).toLocaleString("en-US");
        const calc = () => {
          const f = $("#calcForm"), num = (n, max) => { const v = Number(f[n].value); return Number.isFinite(v) && v >= 0 ? Math.min(v, max) : 0; };
          const people = num("people", 10000), hours = num("hours", 60), rate = num("rate", 2000);
          const yHours = people * hours * 46, yCost = yHours * rate;
          $("#calcOut").innerHTML = `<div><span class="small muted">Hours a year</span><b>${fmtN(yHours)}</b></div><div><span class="small muted">Cost a year</span><b>${money(Math.round(yCost))}</b></div><div><span class="small muted">If AI saves half</span><b>${money(Math.round(yCost / 2))}</b></div>`;
        };
        $("#calcForm").addEventListener("input", calc); $("#calcForm").addEventListener("submit", (e) => e.preventDefault()); calc();
      } };
  }

  // ---------- "Should we automate this?" quiz ----------
  const QUIZ = [
    ["How often does this workflow run?", ["Many times a day", "Daily", "Weekly", "Monthly or less"]],
    ["How many hours a week does it take across the team?", ["40 or more", "10 to 40", "2 to 10", "Under 2"]],
    ["Are the steps the same each time?", ["Always the same", "Mostly, with a few exceptions", "They vary a lot", "Everyone does it differently"]],
    ["Is the process written down?", ["Yes, and it's current", "Partly", "Yes, but it's out of date", "No"]],
    ["Does it follow rules or need judgement?", ["Clear rules", "Mostly rules", "Mostly judgement", "Pure judgement"]],
    ["Does it need empathy or negotiation with a person?", ["No", "Sometimes", "Often", "That's the whole job"]],
    ["Where does the input come from?", ["Structured data in our systems", "Emails and documents", "A mix of both", "Phone calls or people's heads"]],
    ["Can you get data in and out of the systems involved?", ["Yes, they have APIs or exports", "Some of them", "Only by copying from screens", "It's on paper"]],
    ["What does a mistake cost?", ["Little, easy to fix", "Some rework", "Money or an unhappy customer", "Legal, safety or a big loss"]],
    ["Who would own it once it's live?", ["A named person, ready now", "Someone, part time", "We'd have to find someone", "No one"]],
  ];
  const VERDICTS = {
    automate: ["Automate now", "High volume, clear rules and data you can reach. This is a strong first workflow.", ["Write down the happy path and the 3 most common exceptions, then build for those first.", "Keep a human approval step for the first 2 weeks and track every correction.", "Measure hours and error rate before you switch it on, so the saving is provable."]],
    assist: ["Assist with AI", "Worth doing, but keep a person in the loop: AI drafts, a human decides.", ["Start with a draft-and-approve flow: AI prepares the work, your team signs it off.", "Pick the slowest step (research, first drafts, data lookup) and speed up only that.", "Review the edits people make each week; when they stop editing, automate more."]],
    fix: ["Fix the process first", "Automating it now would make an unclear process fail faster.", ["Get the people who do it to agree one way of doing it, and write it on one page.", "Name an owner who can say what 'done' looks like and handle exceptions.", "Run it the new way for 2–4 weeks, then retake this quiz."]],
    leave: ["Leave it to humans", "This work is mostly judgement and relationships. That's where your people add the most.", ["Use AI around the edges instead: meeting notes, research before calls, follow-up drafts.", "Move the hours you save elsewhere into this work, rather than automating it.", "Look for a higher-volume, rule-based workflow to automate first."]],
  };
  function quizVerdict(ans) {
    const s = ans.map((i) => 3 - i), sum = (a, b) => s[a] + s[b];
    const volume = sum(0, 1), process = sum(2, 3), human = sum(4, 5), data = sum(6, 7), risk = s[8], owner = s[9];
    if (human <= 1) return "leave";
    if (process <= 2 || owner === 0) return "fix";
    if (volume >= 3 && data >= 4 && risk >= 2 && human >= 4) return "automate";
    return "assist";
  }
  const checklistMd = (ans, key) => {
    const v = VERDICTS[key];
    return `# Should we automate this? Your checklist\n\n**Verdict: ${v[0]}**\n\n${v[1]}\n\n## What to do next\n\n${v[2].map((x) => "- " + x).join("\n")}\n\n## Your answers\n\n${QUIZ.map(([q, o], i) => `${i + 1}. ${q} **${o[ans[i]]}**`).join("\n")}\n\n## Before you build: checklist\n\n- [ ] One named owner, with time set aside\n- [ ] Today's time and error rate measured\n- [ ] Happy path and top 3 exceptions written down\n- [ ] Access to every system the workflow touches (API, export or login)\n- [ ] A human check for the first 2 weeks\n- [ ] Data policy: what can and can't go to an AI model\n- [ ] A weekly review of hours saved and corrections made\n- [ ] A rollback plan if it misbehaves\n\n---\nForwardline · Free AI Diagnostic: a 30-minute call and a 1-page roadmap within 48 hours.\n`;
  };

  function automateQuiz() {
    const Q = ls.get("quiz", {});
    return { title: "Should we automate this?", html: `
    <div class="wrap page" style="max-width:820px">
      <div class="eyebrow">Free tool · 2 minutes</div><h1 style="font-size:36px;margin:8px 0">Should we automate this?</h1>
      <p class="lede">Think of one workflow, like invoice entry, a weekly report or answering the same support question. Answer 10 questions and get a clear verdict.</p>
      <form id="qzForm" class="stack" style="margin-top:24px" novalidate>
        ${QUIZ.map(([q, opts], i) => `<fieldset class="card qz"><legend><span class="muted">${i + 1} of ${QUIZ.length}.</span> ${esc(q)}</legend><div class="grid g2">${opts.map((o, j) => `<label class="choice"><input type="radio" name="q${i}" value="${j}" ${Q["q" + i] === String(j) ? "checked" : ""}><span>${esc(o)}</span></label>`).join("")}</div></fieldset>`).join("")}
        <div class="err" id="qzErr" role="alert"></div>
        <button class="btn" type="submit">See my verdict</button>
      </form>
      <section id="qzOut" hidden></section>
    </div>`,
      after() {
        const f = $("#qzForm"), out = $("#qzOut");
        f.addEventListener("change", () => { const a = {}; $$("#qzForm input:checked").forEach((el) => { a[el.name] = el.value; }); ls.set("quiz", a); });
        const show = (ans) => {
          const key = quizVerdict(ans), v = VERDICTS[key], unlocked = ls.get("quizEmail", "");
          out.innerHTML = `<div class="card pad-lg verdict v-${key}" tabindex="-1" id="qzVerdict"><div class="eyebrow">Your verdict</div><h2 style="margin:6px 0">${esc(v[0])}</h2><p>${esc(v[1])}</p>
            <div id="qzMore">${unlocked ? "" : `<div class="gate"><h3 style="margin:0 0 4px">Get the full write-up and checklist</h3><p class="small muted">3 next steps for this verdict and a pre-build checklist you can download. Enter your work email.</p>
              <form id="qzGate" class="nl-row" novalidate><label class="sr" for="qzEmail">Work email</label><input id="qzEmail" type="email" name="email" autocomplete="email" placeholder="you@company.com"><button class="btn" type="submit">Unlock</button>${HP}</form><div class="err" id="qzGateErr" role="alert"></div></div>`}</div>
            <div class="row" style="margin-top:16px"><a class="btn accent" href="#/diagnostic">Book a free AI diagnostic</a><button class="btn plain" type="button" id="qzAgain">Start over</button></div></div>`;
          const unlock = () => {
            const md = checklistMd(ans, key), url = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
            $("#qzMore").innerHTML = `<h3 style="margin:16px 0 6px">What to do next</h3><ul class="ticks">${v[2].map((x) => `<li>${esc(x)}</li>`).join("")}</ul><a class="btn ghost" id="qzDl" href="${url}" download="should-we-automate-checklist.md">Download the checklist (.md)</a>`;
          };
          if (unlocked) unlock();
          else $("#qzGate").addEventListener("submit", async (e) => {
            e.preventDefault();
            const email = $("#qzEmail").value.trim(), err = $("#qzGateErr");
            $("#qzEmail").removeAttribute("aria-invalid");
            const bad = !EMAIL_RE.test(email) ? "Enter a valid email address." : FREE_MAIL.test(email) ? "Use your work email, not a personal one." : "";
            if (bad) { err.textContent = bad; $("#qzEmail").setAttribute("aria-invalid", "true"); $("#qzEmail").focus(); return; }
            err.textContent = "";
            const r = await sendLead(e.target, { email, interest: "quiz", verdict: key, answers: ans.map((a, i) => QUIZ[i][1][a]) }, "quizLeads");
            if (r !== "spam") ls.set("quizEmail", email);
            unlock(); toast(r === "saved" ? "Unlocked. Saved in this browser (form not connected)." : "Unlocked.");
          });
          $("#qzAgain").addEventListener("click", () => { ls.set("quiz", {}); f.reset(); out.hidden = true; f.hidden = false; window.scrollTo(0, 0); $("#qzForm input").focus(); });
          f.hidden = true; out.hidden = false; $("#qzVerdict").focus(); window.scrollTo(0, 0);
        };
        f.addEventListener("submit", (e) => {
          e.preventDefault();
          const missing = QUIZ.map((_, i) => i).filter((i) => !$(`#qzForm input[name="q${i}"]:checked`));
          if (missing.length) { $("#qzErr").textContent = `Answer all ${QUIZ.length} questions (${missing.length} left). Next: question ${missing[0] + 1}.`; $(`#qzForm input[name="q${missing[0]}"]`).focus(); return; }
          $("#qzErr").textContent = "";
          show(QUIZ.map((_, i) => Number($(`#qzForm input[name="q${i}"]:checked`).value)));
        });
      } };
  }

  function notFound() {
    return { title: "Not found", html: `<div class="wrap page" style="text-align:center"><h1 style="font-size:32px">Page not found</h1><p class="muted" style="margin:8px 0 16px">That link doesn't go anywhere.</p><a class="btn" href="#/">Go home</a></div>` };
  }

  // ---------- global events ----------
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-action]");
    if (!b) return;
    if (b.dataset.action === "signout") { ls.set("session", null); toast("Signed out."); go("#/"); }
    if (b.dataset.action === "reset") { ls.clear(); toast("Demo data reset."); go("#/"); render(); }
    if (b.dataset.action === "menu") { const n = $(".mainnav"); n.classList.toggle("open"); b.setAttribute("aria-expanded", String(n.classList.contains("open"))); }
  });
  document.addEventListener("submit", async (e) => {
    const f = e.target.closest("form[data-nl]");
    if (!f) return;
    e.preventDefault();
    const input = f.elements.email, msg = $(".nl-msg", f), email = input.value.trim();
    input.removeAttribute("aria-invalid");
    if (!EMAIL_RE.test(email)) { msg.textContent = "Enter a valid email address."; msg.classList.add("bad"); input.setAttribute("aria-invalid", "true"); input.focus(); return; }
    msg.classList.remove("bad"); $("button", f).disabled = true;
    const r = await sendLead(f, { email, interest: "newsletter", placement: f.dataset.nl }, "newsletter");
    $(".nl-row", f).hidden = true;
    msg.textContent = r === "saved" ? "Saved in this browser. The form isn't connected yet, so you're not subscribed for real." : "You're in. The first Forward Brief arrives next week.";
  });
  $("#footNl").innerHTML = nlBlock("footer");
  const searchDrop = $("#searchDrop"), searchBtn = $("#searchToggle");
  const setSearch = (open) => { searchDrop.hidden = !open; searchBtn.setAttribute("aria-expanded", String(open)); if (open) $("#topQ").focus(); };
  searchBtn.addEventListener("click", () => setSearch(searchDrop.hidden));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !searchDrop.hidden) { setSearch(false); searchBtn.focus(); } });
  const runSearch = (scope, text) => go("#/" + scope + "?q=" + encodeURIComponent(text.trim()));
  $("#topSearch").addEventListener("submit", (e) => { e.preventDefault(); runSearch($("#topScope").value, $("#topQ").value); setSearch(false); });
  $("#navSearch").addEventListener("submit", (e) => { e.preventDefault(); runSearch($("#navScope").value, $("#navQ").value); });
  window.addEventListener("hashchange", render);
  $("#y").textContent = new Date().getFullYear();

  fetch("data/seed.json", { cache: "no-cache" })
    .then((r) => { if (!r.ok) throw new Error("seed " + r.status); return r.json(); })
    .then((s) => { SEED = s; render(); })
    .catch(() => { $("#main").innerHTML = `<div class="wrap page"><h2>Couldn't load the demo data</h2><p class="muted">Check your connection and reload the page.</p></div>`; });
})();
