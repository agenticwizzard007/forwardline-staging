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

  let SEED = { talent: [], projects: [], accounts: [], proposals: [] };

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
    signup: signup, signin: signin, pricing: pricing, how: how, contact: contact,
  };

  function render() {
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
         ${u.role === "client" ? `<a class="btn sm hide-sm" href="#/post">Post a project</a>` : `<a class="btn sm hide-sm" href="#/projects">Find work</a>`}
         <span class="who">${av(u.name, u.color, "sm")}<span class="hide-sm">${esc(u.name.split(" ")[0])}</span></span>
         <button class="btn plain sm" data-action="signout">Sign out</button>`
      : `<a class="btn plain sm" href="#/signin">Log in</a><a class="btn sm" href="#/signup">Sign up</a>`;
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
      <div class="eyebrow">The marketplace for forward-deployed engineers</div>
      <h1 style="max-width:820px;margin:12px 0 16px">Stop piloting AI. Hire an engineer who ships it into production.</h1>
      <p class="lede">Forwardline connects companies with senior, AI-native engineers who build on your stack and hand over systems your people actually use. Browse vetted talent, post a project, and get proposals in 48 hours.</p>
      <div class="tabs" role="tablist"><button class="on" data-tab="talent" role="tab" aria-selected="true">Find talent</button><button data-tab="projects" role="tab" aria-selected="false">Find work</button></div>
      <form class="search" id="heroSearch" role="search"><label class="sr" for="hq">Search</label><input id="hq" name="q" placeholder="Try “support copilot” or “invoice extraction”"><button class="btn" type="submit">Search</button></form>
      <div class="popular">Popular: ${["LLM agents", "RAG", "Document AI", "Salesforce", "Evals"].map((s) => `<a href="#/talent?skill=${encodeURIComponent(s)}">${esc(s)}</a>`).join("")}</div>
      <div class="proof">
        <div><b>14 days</b>to the first workflow live</div><div><b>Top 4%</b>of applicants pass vetting</div>
        <div><b>48 hours</b>to your first proposals</div><div><b>You own it</b>code, prompts, docs, handover</div>
      </div>
    </div></section>

    <section class="section"><div class="wrap">
      <div class="page-head"><div><h2>Browse by specialty</h2><p class="muted">Every engineer has shipped AI in production. Pick the kind of work you need.</p></div><a href="#/talent">See all talent →</a></div>
      <div class="grid g4">${CATS.map(([k, d]) => `<a class="cat" href="#/talent?q=${encodeURIComponent(k)}"><b>${esc(k)}</b><span>${esc(d)}</span></a>`).join("")}</div>
    </div></section>

    <section class="section soft"><div class="wrap">
      <div class="page-head"><div><h2>Top-rated engineers</h2><p class="muted">Highest job success on the bench this month.</p></div><a href="#/talent">Browse all ${SEED.talent.length} →</a></div>
      <div class="grid g3">${top.map(talentCard).join("")}</div>
    </div></section>

    <section class="section"><div class="wrap">
      <div class="grid g2" style="gap:40px;align-items:center">
        <div><h2>Three ways to start</h2><p class="muted" style="margin:10px 0 18px">Start small with a fixed-price sprint. Keep going with an AI Chief of Staff, or embed an engineer full time. Same vetted engineers across all three.</p>
          <div class="row"><a class="btn" href="#/post">Post a project</a><a class="btn ghost" href="#/pricing">See the offers</a></div></div>
        <div class="stack">
          <div class="card row between"><div><b>AI Transformation Sprint</b><div class="small muted">2 weeks, first workflow live</div></div><b>$6,500</b></div>
          <div class="card row between"><div><b>AI Chief of Staff</b><div class="small muted">Fractional, about 1.5 days a week</div></div><b>$4,500/mo</b></div>
          <div class="card row between"><div><b>Embedded FDE</b><div class="small muted">Full time inside your team</div></div><b>From $12k/mo</b></div>
        </div>
      </div>
    </div></section>

    <section class="section soft"><div class="wrap">
      <div class="page-head"><div><h2>Latest projects</h2><p class="muted">For engineers: open briefs from companies on Forwardline.</p></div><a href="#/projects">Find work →</a></div>
      <div class="grid g3">${recent.map(projectCard).join("")}</div>
    </div></section>

    <section class="section"><div class="wrap grid g2" style="gap:24px">
      <div class="card pad-lg"><div class="eyebrow">For companies</div><h3 style="margin:8px 0">Post a brief, compare proposals, ship in weeks</h3><p class="muted small">Describe where the manual work happens. Vetted engineers send fixed-price or monthly proposals. You choose, they build on your tools.</p><a class="btn" style="margin-top:16px" href="#/post">Post a project</a></div>
      <div class="card pad-lg"><div class="eyebrow">For engineers</div><h3 style="margin:8px 0">Join the bench, keep your rate</h3><p class="muted small">Sprint, fractional or embedded work. Your track record goes on a profile you keep, with no recruiter cut on your rate.</p><a class="btn ghost" style="margin-top:16px" href="#/signup?role=engineer">Apply as an engineer</a></div>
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
          <h4 style="margin-top:0">Availability</h4>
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
          const max = Number($("#maxrate").value) || Infinity, skill = $("#skill").value;
          let list = all.filter((t) => (!text || [t.name, t.title, t.bio, t.location].concat(t.skills).join(" ").toLowerCase().includes(text))
            && (!now || /now/i.test(t.availability)) && (!commit || t.commitment === commit) && t.rate <= max && (!skill || t.skills.includes(skill)));
          const s = $("#tSort").value;
          if (s === "rating") list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
          if (s === "low") list.sort((a, b) => a.rate - b.rate);
          if (s === "high") list.sort((a, b) => b.rate - a.rate);
          $("#tCount").textContent = list.length + (list.length === 1 ? " engineer" : " engineers");
          $("#tList").innerHTML = list.length ? list.map(talentCard).join("") : `<div class="empty" style="grid-column:1/-1">No engineers match. Try fewer filters.</div>`;
        };
        $("#tSearch").addEventListener("submit", (e) => { e.preventDefault(); apply(); });
        $$("input,select", m).forEach((el) => el.addEventListener(el.type === "search" ? "input" : "change", apply));
        $("#clearF").addEventListener("click", () => { $("[name=now]", m).checked = false; $("[name=commit][value='']", m).checked = true; $("#maxrate").value = ""; $("#skill").value = ""; $("#tq").value = ""; apply(); });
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
              <a class="btn ghost" href="#/contact?interest=embedded-fde">Ask Forwardline about ${esc(t.name.split(" ")[0])}</a>
            </div>
          </div>
        </aside>
      </div>
    </div>`,
      after(m) {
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
        <div class="card pad-lg offer hl"><span class="badge">Most popular start</span><h3 style="margin-top:10px">AI Transformation Sprint</h3><div class="price"><b>$6,500</b> fixed · 2 weeks</div>
          <ul><li>Day 1–3: map your workflows and rank them by hours saved and risk</li><li>Day 4–12: build the top one into production on your tools</li><li>Day 13–14: handover, training, a 90-day AI roadmap</li><li>Money back if nothing ships</li></ul>
          <a class="btn" href="#/post">Start a sprint</a></div>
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
      <h2 style="margin-top:56px">What engineers ship</h2><p class="muted" style="margin-bottom:16px">A few things clients usually ask for first.</p>
      <div class="grid g3">${uses.map(([h, p]) => `<div class="card"><b>${esc(h)}</b><p class="small muted" style="margin-top:4px">${esc(p)}</p></div>`).join("")}</div>
      <div class="grid g2" style="margin-top:56px;gap:40px">
        <div><h2>For engineers</h2><p class="muted" style="margin:8px 0 16px">Independent, senior and AI-native? Join the Forwardline bench. You choose sprint, fractional or embedded work. Your track record goes on a profile you keep, with no recruiter cut on your rate.</p><a class="btn" href="#/signup?role=engineer">Apply to the bench</a></div>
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
    const opts = [["sprint", "AI Transformation Sprint"], ["chief-of-staff", "AI Chief of Staff"], ["embedded-fde", "Embedded FDE"], ["join-as-engineer", "Joining as an engineer"]];
    return { title: "Book a call", html: `
    <div class="wrap page"><div class="grid g2" style="gap:40px;align-items:start">
      <div><div class="eyebrow">Talk to us</div><h1 style="font-size:36px;margin:8px 0">Book a 20-minute call</h1><p class="lede">Tell us where the manual work is. We reply within one working day with two call times and a first idea of what to build.</p></div>
      <form class="card pad-lg stack" id="leadForm" novalidate>
        <div class="grid g2"><label class="field">Name<input type="text" name="name" required autocomplete="name"></label><label class="field">Work email<input type="email" name="email" required autocomplete="email"></label></div>
        <div class="grid g2"><label class="field">Company<input type="text" name="company" autocomplete="organization"></label><label class="field">Your role<input type="text" name="role" autocomplete="organization-title"></label></div>
        <label class="field">Interested in<select name="interest">${opts.map(([v, l]) => `<option value="${v}" ${v === interest ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="field">Where does the manual work happen?<textarea name="message" placeholder="e.g. our ops team spends 2 days a week copying orders from email into the ERP"></textarea></label>
        <input name="website" style="display:none" tabindex="-1" autocomplete="off" aria-hidden="true">
        <button class="btn" type="submit">Send</button>
        <div id="formMsg" class="small" role="status"></div>
      </form>
    </div></div>`,
      after() {
        // Set window.FORWARDLINE_FORM_ENDPOINT to the enquiry address to receive submissions.
        $("#leadForm").addEventListener("submit", async (e) => {
          e.preventDefault();
          const f = e.target, msg = $("#formMsg"), FORM_ENDPOINT = window.FORWARDLINE_FORM_ENDPOINT || "";
          if (f.website.value) return;
          if (!f.name.value.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.value.trim())) { msg.textContent = "Add your name and a valid work email."; return; }
          const data = Object.fromEntries(new FormData(f)); delete data.website;
          data.submitted_at = new Date().toISOString(); data.page = location.href;
          if (!FORM_ENDPOINT) { msg.textContent = "Thanks! The form isn't connected yet, so this didn't send. Please try again soon."; return; }
          msg.textContent = "Sending…";
          try {
            const res = await fetch(FORM_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
            if (!res.ok) throw new Error(String(res.status));
            f.reset(); msg.textContent = "Got it. We'll reply within one working day.";
          } catch (err) { msg.textContent = "That didn't send. Please try again in a minute."; }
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
  $("#topSearch").addEventListener("submit", (e) => { e.preventDefault(); go("#/" + $("#topScope").value + "?q=" + encodeURIComponent($("#topQ").value.trim())); });
  window.addEventListener("hashchange", render);
  $("#y").textContent = new Date().getFullYear();

  fetch("data/seed.json", { cache: "no-cache" })
    .then((r) => { if (!r.ok) throw new Error("seed " + r.status); return r.json(); })
    .then((s) => { SEED = s; render(); })
    .catch(() => { $("#main").innerHTML = `<div class="wrap page"><h2>Couldn't load the demo data</h2><p class="muted">Check your connection and reload the page.</p></div>`; });
})();
