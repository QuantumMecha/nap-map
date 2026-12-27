"use strict";
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const ONLINE = location.protocol !== "file:";
const CITY = [-34.9285, 138.6007];

const KINDS = {
  play: "Indoor play", animals: "Animals", trains: "Trains", water: "Pools", playground: "Playgrounds",
  nature: "Nature", beach: "Beaches", books: "Libraries", arts: "Museums", class: "Classes",
};
const FLAGS = { today: "Open today", i: "Indoors", f: "Fenced", w: "Water play", saved: "Saved", extra: "Every playground" };
const TRUST = {
  O: "Checked on their own website in December 2026.",
  G: "From a 2026 family guide. Check with them before a long drive.",
  C: "This info is older, so check before you go.",
  P: "From the public map. Nobody has checked this one by hand.",
};

/* ---------- dates ---------- */
const TERMS = [["2026-10-12", "2026-12-11"], ["2027-01-27", "2027-04-09"], ["2027-04-26", "2027-07-02"], ["2027-07-19", "2027-09-24"], ["2027-10-11", "2027-12-10"]];
const HOLIDAYS = new Set(["2026-12-25", "2026-12-26", "2026-12-28", "2027-01-01", "2027-01-26", "2027-03-08", "2027-03-26", "2027-03-27", "2027-03-28", "2027-03-29", "2027-04-25", "2027-04-26", "2027-06-14", "2027-10-04", "2027-12-25", "2027-12-27", "2027-12-28"]);
const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Australia/Adelaide" }));
const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
const plus = n => { const d = new Date(day0); d.setDate(d.getDate() + n); return d; };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const nice = s => new Date(s + "T12:00").toLocaleDateString("en-AU", { day: "numeric", month: "long" });
const termKnown = d => iso(d) <= "2028-01-20";
const inTerm = d => TERMS.some(([a, b]) => iso(d) >= a && iso(d) <= b);
const nextTerm = d => (TERMS.find(([a]) => a > iso(d)) || [])[0];
const nth = d => Math.ceil(d.getDate() / 7);
const isLast = d => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7).getMonth() !== d.getMonth();
const inMonths = (d, r) => { const [a, b] = r.split("-").map(Number), m = d.getMonth() + 1; return a <= b ? m >= a && m <= b : m >= a || m <= b; };

// Works out whether a place is open on a day: "yes", "maybe" (ring first) or "no".
function openOn(p, d) {
  const day = iso(d), hols = !inTerm(d), r = {};
  for (const t of (p.rule || "").split(" ")) { const [k, v] = t.split("="); if (k) r[k] = v ?? true; }
  const no = t => ({ s: "no", t }), maybe = t => ({ s: "maybe", t: t || "Check first" });
  if (r.until && day > r.until) return no("Shut for now");
  if (r.m && !inMonths(d, r.m)) return no("Not this season");
  if (r.noph && HOLIDAYS.has(day)) return no("Shut today");
  if (r.term && !termKnown(d)) return maybe();
  if (r.term && hols) return no("Back in term");
  if (r.n) {
    const hit = r.n.split(",").some(x => {
      const [when, months] = x.split("@"), [n, wd] = when.split(".");
      return d.getDay() === +wd && (n === "L" ? isLast(d) : nth(d) === +n) && (!months || inMonths(d, months));
    });
    if (!hit && !(r.wedhols && hols && d.getDay() === 3)) return no("Not today");
    // Volunteers run these, and they often take a break around Christmas.
    return day.slice(5) >= "12-20" || day.slice(5) <= "01-05" ? maybe("Maybe, check") : { s: "yes", t: "Running today" };
  }
  if (r.d) {
    const ok = r.d.includes(d.getDay()) || (r.hols && hols) || (r.ph && HOLIDAYS.has(day));
    if (!ok) return no("Not today");
  }
  if (day.endsWith("12-25") && !p.free) return no("Shut Christmas Day");
  if (r.ask || /^(check|library hours|set )/i.test(p.hours || "") || (p.rule && p.trust === "C")) return maybe();
  if (r.m && p.kind === "water") return maybe("In season, check");
  if (!p.free && HOLIDAYS.has(day) && p.trust !== "O") return maybe("Holiday, check");
  return { s: "yes", t: "Open today" };
}

/* ---------- data ---------- */
const places = window.NAPMAP.places;
const extras = (window.PLAYGROUNDS || []).map(g => ({
  ...g, kind: "playground", free: true, mini: true, tags: "o" + (g.f ? "f" : ""), ages: "Not recorded", hours: "Any time", tired: 2, trust: "P",
  blurb: g.kit ? "Has: " + g.kit.join(", ").toLowerCase() + "." : "A local playground.",
}));
// With no start point, mix the kinds up and put what's open first.
const mixed = new Map();
{
  const seen = {}, turn = { yes: 0, maybe: 100, no: 200 };
  for (const p of places) { const s = openOn(p, day0).s, k = s + p.kind; mixed.set(p.id, turn[s] + (seen[k] = (seen[k] || 0) + 1)); }
}
const byId = new Map([...places, ...extras].map(p => [p.id, p]));
const sessions = window.NAPMAP.sessions;
const suburbOf = p => p.addr.split(", ").pop().replace(/^near /, "");
const suburbs = new Map();
for (const p of [...extras, ...places]) {
  const s = suburbOf(p);
  if (!s) continue;
  const v = suburbs.get(s) || [0, 0, 0];
  suburbs.set(s, [v[0] + p.y, v[1] + p.x, v[2] + 1]);
}
suburbs.set("Adelaide", [...CITY, 1]);
$("#suburbs").innerHTML = [...suburbs.keys()].sort().map(s => `<option value="${esc(s)}">`).join("");

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem("nap-map-" + k)) || {}; } catch { return {}; } },
  set(k, v) { try { localStorage.setItem("nap-map-" + k, JSON.stringify(v)); } catch { hint("This browser won't let me remember things, so it'll be gone when you close the page."); } },
};
const saved = store.get("saved"), been = store.get("been");

const state = { view: "list", q: "", money: "", kinds: new Set(), flags: new Set(), from: null, within: 0, open: null, limit: 80, day: 0, usual: false, puff: 0, freePick: false, picks: [] };
let weather = null;

const km = p => !state.from ? null : L.latLng(state.from).distanceTo([p.y, p.x]) / 1000;
const away = p => { const k = km(p); return k == null ? "" : k < 1 ? "under 1 km" : `${Math.round(k)} km`; };

function results() {
  const f = state.flags, words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = (f.has("extra") ? [...places, ...extras] : places).filter(p =>
    (!state.money || p.free === (state.money === "free")) &&
    (!state.kinds.size || state.kinds.has(p.kind)) &&
    (!f.has("i") || p.tags.includes("i")) && (!f.has("f") || p.tags.includes("f")) &&
    (!f.has("w") || p.tags.includes("w")) &&
    (!f.has("saved") || saved[p.id]) &&
    (!f.has("today") || openOn(p, day0).s === "yes") &&
    (!state.within || !state.from || km(p) <= state.within) &&
    words.every(w => `${p.name} ${p.addr} ${KINDS[p.kind]} ${p.blurb}`.toLowerCase().includes(w)));
  return state.from ? list.sort((a, b) => km(a) - km(b)) : list.sort((a, b) => (mixed.get(a.id) ?? 999) - (mixed.get(b.id) ?? 999));
}

/* ---------- map ---------- */
const map = L.map("map", { zoomControl: false }).setView(CITY, 11);
L.control.zoom({ position: "topright" }).addTo(map);
map.attributionControl.setPrefix(false).addAttribution('Places &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, SA councils, Toilet Map');
(ONLINE
  ? L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, referrerPolicy: "strict-origin-when-cross-origin" })
  : L.tileLayer("https://services.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, maxNativeZoom: 17, attribution: "Map: Esri" })
).addTo(map);
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clumps = L.markerClusterGroup({
  maxClusterRadius: 46, showCoverageOnHover: false, disableClusteringAtZoom: 16, spiderfyOnMaxZoom: false, animate: !still,
  iconCreateFunction: c => { const n = c.getChildCount(), s = n > 99 ? 54 : n > 19 ? 48 : 42; return L.divIcon({ className: "clump", html: n, iconSize: [s, s] }); },
}).addTo(map);
const dot = k => `<span class="dot" data-k="${k}"><svg aria-hidden="true"><use href="#i-${k}"/></svg></span>`;
const pins = new Map();
function pinIcon(p) {
  const c = ["pin", p.mini && "mini", been[p.id] && "been", state.open === p.id && "on", openOn(p, day0).s === "no" && "off"].filter(Boolean).join(" ");
  const s = p.mini ? 18 : 36;
  return L.divIcon({ className: c, html: dot(p.kind), iconSize: [s, s] });
}
function pin(p) {
  if (!pins.has(p.id)) pins.set(p.id, L.marker([p.y, p.x], { icon: pinIcon(p), title: p.name, alt: p.name }).on("click", () => openCard(p.id, false)));
  return pins.get(p.id);
}
const repin = id => { const p = byId.get(id); if (p && pins.has(id)) pins.get(id).setIcon(pinIcon(p)); };
let shown = "", spot = null;
function drawPins(list) {
  // Keep the open place on the map even when the filters would hide it.
  if (state.open && !list.some(p => p.id === state.open)) list = [...list, byId.get(state.open)];
  const key = list.map(p => p.id).join();
  if (key === shown) return;
  shown = key;
  clumps.clearLayers();
  clumps.addLayers(list.map(pin));
}
function drawSpot() {
  if (spot) spot.remove();
  spot = state.from && L.marker(state.from, { icon: L.divIcon({ className: "me" }), interactive: false, keyboard: false }).addTo(map);
}

/* ---------- little bits of HTML ---------- */
const zz = n => `<span class="zz" role="img" aria-label="Tires them out: ${n} out of 3" title="Tires them out: ${n} out of 3 (our guess)">${[1, 2, 3].map(i => i <= n ? "<span>z</span>" : "<i>z</i>").join("")}</span>`;
const cost = p => `<span class="cost${p.free ? " free" : ""}">${p.free ? "Free" : "Paid"}</span>`;
const status = (p, d = day0) => { const o = openOn(p, d); return `<span class="st ${o.s}">${o.t}</span>`; };
const row = p => `<li><button type="button" class="row${state.open === p.id ? " on" : ""}" data-open="${esc(p.id)}">${dot(p.kind)}
  <span><b>${esc(p.name)}</b><span class="where">${esc(suburbOf(p))}${state.from ? ", " + away(p) : ""} ${status(p)}</span></span>
  <span class="end">${cost(p)}${zz(p.tired)}</span></button></li>`;
const credits = `<p class="foot">Prices and times change, so check before a long drive. Last updated ${nice(window.NAPMAP.updated)} ${window.NAPMAP.updated.slice(0, 4)}. The z's are our own guess at how tired they'll be. Facts gathered from the venues' own sites and local guides including <a href="https://playandgo.com.au/" target="_blank" rel="noopener">Play &amp; Go</a> and <a href="https://kidsinadelaide.com.au/" target="_blank" rel="noopener">Kids in Adelaide</a>.</p>`;

/* ---------- views ---------- */
const views = {
  list() {
    const list = results();
    if (!list.length) return `<div class="empty"><svg aria-hidden="true"><use href="#i-sheep"/></svg><p>${state.flags.has("saved") && !Object.keys(saved).length ? "Nothing saved yet. Tap Save on a place you like." : "No places match all of that."}</p><button type="button" class="btn" data-do="clear">Clear filters</button></div>`;
    const more = state.flags.has("today") ? (() => { state.flags.delete("today"); const n = results().filter(p => openOn(p, day0).s === "maybe").length; state.flags.add("today"); return n; })() : 0;
    const any = state.q || state.money || state.kinds.size || state.flags.size;
    return `<div class="count"><span>${list.length.toLocaleString("en-AU")} ${list.length === 1 ? "place" : "places"}${more ? `. ${more} more might be open` : ""}</span>${any ? `<button type="button" class="link" data-do="clear">Clear filters</button>` : ""}</div>
      <ul>${list.slice(0, state.limit).map(row).join("")}</ul>
      ${list.length > state.limit ? `<div class="center"><button type="button" class="btn" data-do="more">Show more</button></div>` : ""}${credits}`;
  },
  sheep() {
    const late = now.getHours() >= 16;
    const chip = (v, t) => `<button type="button" class="chip" data-puff="${v}" aria-pressed="${state.puff === v}">${t}</button>`;
    return `<div class="view"><h2>Can't decide? Count sheep.</h2>
      <p>Three sheep, three ideas for ${late ? "tomorrow" : "today"}. They check the weather and what's open${state.from ? ", and stay near you" : ""}.</p>
      <div class="field idle" aria-hidden="true">${[[12, 18], [30, 40], [48, 14], [66, 34], [84, 20], [93, 52]].map(([x, y]) => `<i class="star" style="left:${x}%;top:${y}px"></i>`).join("")}
        <svg class="fence" viewBox="0 0 74 58"><path fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" d="M12 6v48M37 6v48M62 6v48M4 20h66M4 38h66"/></svg>
        ${[0, 1, 2].map(n => `<div class="sheep" style="--n:${n}"><svg><use href="#i-sheep"/></svg><b>${n + 1}</b></div>`).join("")}</div>
      <div class="ask"><div><span>How much energy do they have?</span>${chip(0, "Any")}${chip(1, "Not much")}${chip(2, "A bit")}${chip(3, "Heaps")}</div>
      <div><button type="button" class="chip" data-do="freepick" aria-pressed="${state.freePick}">Free only</button></div></div>
      <div class="center"><button type="button" class="btn big" data-do="count">Count sheep</button></div>
      <div class="picks" aria-live="polite">${state.picks.map(pickCard).join("")}</div></div>`;
  },
  week() {
    const d = plus(state.day), hols = !inTerm(d);
    const chips = Array.from({ length: 14 }, (_, i) => plus(i)).map((x, i) => `<button type="button" data-day="${i}" aria-pressed="${!state.usual && state.day === i}">${i ? x.toLocaleDateString("en-AU", { weekday: "short" }) : "Today"}<b>${x.getDate()}</b></button>`).join("");
    const sess = s => { const p = byId.get(s.p); return `<li><button type="button" class="sess" data-open="${s.p}"><time>${clock(s.t)}</time><b>${esc(s.what)}</b><small>${esc(p.name)}, ${esc(suburbOf(p))}. ${s.ages === "All ages" ? "All ages" : "Ages " + esc(s.ages)}. ${s.free ? "Free" : "Paid"}${s.w === "alt" ? ". Every second week, check which" : s.w ? `. Only the ${s.w} one of the month` : ""}</small></button></li>`; };
    const order = (a, b) => mins(a.t) - mins(b.t);
    if (state.usual) return `<div class="view"><h2>What's on, day by day</h2><div class="days">${chips}</div><button type="button" class="link" data-do="usual">Back to real dates</button>
      ${["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map((n, i) => `<h3>${n}s in term</h3><ul>${sessions.filter(s => s.d === i + 1).sort(order).map(sess).join("")}</ul>`).join("")}
      <p class="note">These times came from an older list. Ring or check online before your first visit.</p></div>`;
    const on = hols ? [] : sessions.filter(s => s.d === d.getDay() && (s.w !== "2nd" || nth(d) === 2)).sort(order);
    const special = places.filter(p => p.kind !== "class" && /(^| )[nd]=/.test(p.rule || "") && openOn(p, d).s !== "no");
    const best = places.filter(p => !p.rule && p.kind !== "books" && p.kind !== "playground" && p.kind !== "beach" && !p.free && openOn(p, d).s === "yes");
    const back = nextTerm(d);
    return `<div class="view"><h2>What's on, day by day</h2><div class="days">${chips}</div>
      <h3>${d.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}</h3>
      ${HOLIDAYS.has(iso(d)) ? `<p class="note">Public holiday. Some places shut or change their hours.</p>` : ""}
      ${hols && back ? `<p class="note">School holidays: library sessions and classes start again around ${nice(back)}. <button type="button" class="link" data-do="usual">See the normal week</button></p>` : ""}
      ${on.length ? `<ul>${on.map(sess).join("")}</ul>` : !hols ? `<p>No regular sessions on this day.</p>` : ""}
      ${special.length ? `<h3>Only on certain days</h3><ul>${special.map(p => dayRow(p, d)).join("")}</ul>` : ""}
      ${best.length ? `<h3>Big outings that are open</h3><ul>${best.map(p => dayRow(p, d)).join("")}</ul>` : ""}
      <p class="note">One-off events, like shows and markets, change too fast for this list. Try <a href="https://playandgo.com.au/" target="_blank" rel="noopener">Play &amp; Go</a> or <a href="https://kidsinadelaide.com.au/" target="_blank" rel="noopener">Kids in Adelaide</a>.</p>
      ${hols ? "" : `<button type="button" class="link" data-do="usual">See the whole term week</button>`}</div>`;
  },
  stamps() {
    const went = Object.entries(been).map(([id, when]) => [byId.get(id), when]).filter(([p]) => p).sort((a, b) => b[1].localeCompare(a[1]));
    const n = went.length, kinds = new Set(went.map(([p]) => p.kind)), count = f => went.filter(([p]) => f(p)).length;
    const badge = (have, need, name, text) => `<li class="${have >= need ? "got" : ""}"><div class="seal">${have >= need ? "✓" : `${have}/${need}`}</div><b>${name}</b>${text}</li>`;
    return `<div class="view"><h2>${n ? `${n} ${n === 1 ? "place" : "places"} stamped` : "No stamps yet"}</h2>
      <p>${n ? "Tap a place to see it again." : "Open a place and tap \"We went!\" to stamp it."}</p>
      <div class="bar" role="img" aria-label="${n} of ${places.length} places"><i style="width:${Math.min(100, n / places.length * 100)}%"></i></div>
      <h3>Badges</h3><ul class="badges">
        ${badge(Math.min(n, 1), 1, "Out the door", "Your first stamp")}
        ${badge(Math.min(n, 10), 10, "Shoe finder", "10 places")}
        ${badge(Math.min(n, 30), 30, "Never home", "30 places")}
        ${badge(kinds.size, 10, "One of each", "Every kind of place")}
        ${badge(Math.min(10, count(p => p.free)), 10, "Tight purse", "10 free places")}
        ${badge(Math.min(5, count(p => p.kind === "trains")), 5, "Choo choo", "5 trains")}
        ${badge(Math.min(5, count(p => p.kind === "animals")), 5, "Goat feeder", "5 animal places")}
        ${badge(Math.min(5, count(p => p.kind === "water" || p.kind === "beach")), 5, "Wet socks", "5 pools or beaches")}
        ${badge(Math.min(10, count(p => p.tired === 3)), 10, "Big sleep", "10 zzz places")}
      </ul>
      ${n ? `<h3>Where you've been</h3><ul>${went.map(([p]) => row(p)).join("")}</ul>` : ""}
      <p class="foot">Stamps and saved places live in this browser only.</p></div>`;
  },
};
const mins = t => { const [h, m] = t.split(":"); return isNaN(h) ? 540 : h * 60 + +m; };
const clock = t => { const [h, m] = t.split(":"); return isNaN(h) ? t : `${h % 12 || 12}:${m} ${h < 12 ? "am" : "pm"}`; };
const dayRow = (p, d) => `<li><button type="button" class="row" data-open="${p.id}">${dot(p.kind)}<span><b>${esc(p.name)}</b><span class="where">${esc(p.hours)}</span></span><span class="end">${cost(p)}${openOn(p, d).s === "maybe" ? '<span class="st maybe">Check first</span>' : ""}</span></button></li>`;

function draw(keepScroll) {
  document.body.dataset.view = state.view;
  document.querySelectorAll(".tabs button").forEach(b => b.dataset.go === state.view ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  document.querySelectorAll("[data-money]").forEach(b => b.setAttribute("aria-pressed", b.dataset.money === state.money));
  document.querySelectorAll("[data-kind]").forEach(b => b.setAttribute("aria-pressed", state.kinds.has(b.dataset.kind)));
  document.querySelectorAll("[data-flag]").forEach(b => b.setAttribute("aria-pressed", state.flags.has(b.dataset.flag)));
  $("#kinds").classList.toggle("some", state.kinds.size > 0);
  $("#within").hidden = !state.from;
  $("#locate").hidden = !!state.from;
  const box = $("#content"), top = box.scrollTop;
  box.innerHTML = views[state.view === "map" ? "list" : state.view]();
  box.scrollTop = keepScroll ? top : 0;
  drawPins(results());
}
const hint = t => { $("#hint").hidden = !t; $("#hint").textContent = t || ""; };

/* ---------- place card ---------- */
function openCard(id, fly = true) {
  const p = byId.get(id);
  if (!p) return;
  const old = state.open;
  state.open = id;
  if (old) repin(old);
  const c = $("#card"), exact = !p.near;
  const find = encodeURIComponent(p.mini ? `${p.y},${p.x}` : p.kind === "playground" || p.kind === "beach" ? `${p.y},${p.x}` : `${p.name}, ${p.addr}, SA`);
  const weekly = sessions.filter(s => s.p === id);
  const facts = [
    ["Cost", p.free ? "Free" : esc(p.price || "Check first")],
    ["Ages", esc(p.ages)], ["When", `${esc(p.hours)}<br>${status(p)}`],
    weekly.length && ["In term", weekly.map(s => `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][s.d]} ${clock(s.t)}: ${esc(s.what)}`).join("<br>")],
    p.tags.includes("f") && ["Fence", "Yes"],
    p.loo != null && ["Toilets", p.loo < 60 ? "Right there" : `About ${Math.round(p.loo / 10) * 10} m away`],
    ["Tires them out", zz(p.tired)],
  ].filter(Boolean);
  c.innerHTML = `<header>${dot(p.kind)}<div><h2 tabindex="-1">${esc(p.name)}</h2><p>${esc(p.addr)}${state.from ? `, ${away(p)} away` : ""}${exact ? "" : ". The pin is close, not exact."}</p></div><button type="button" class="x" data-do="close" aria-label="Close">✕</button></header>
    <p class="blurb">${esc(p.blurb)}</p><dl>${facts.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>
    ${p.tip ? `<p class="tip">${esc(p.tip)}</p>` : ""}
    <div class="acts"><a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${find}">Directions</a>
    <a class="btn" target="_blank" rel="noopener" href="${esc(p.web || "https://www.google.com/search?q=" + encodeURIComponent(`${p.name} ${suburbOf(p)} SA`))}">${p.web ? "Website" : "Look it up"}</a>
    <button type="button" class="btn wide tomap" data-do="tomap">See it on the map</button>
    <button type="button" class="btn save" data-save="${esc(id)}" aria-pressed="${!!saved[id]}"><svg aria-hidden="true"><use href="#i-heart"/></svg>${saved[id] ? "Saved" : "Save"}</button>
    <button type="button" class="btn went" data-went="${esc(id)}" aria-pressed="${!!been[id]}">${been[id] ? "Stamped" : "We went!"}</button></div>
    <p class="trust">${TRUST[p.trust]}</p>`;
  c.hidden = false;
  c.scrollTop = 0;
  c.style.animation = "none"; c.offsetWidth; c.style.animation = "";
  drawPins(results());
  repin(id);
  if (fly) map.setView([p.y, p.x], Math.max(map.getZoom(), 16), { animate: false });
  dodgeCard(p);
  document.querySelectorAll(".row").forEach(r => r.classList.toggle("on", r.dataset.open === id));
  history.replaceState(null, "", "#" + encodeURIComponent(id));
  c.querySelector("h2").focus({ preventScroll: true });
}
// Slides the map so the card never sits on top of the pin.
function dodgeCard(p) {
  const box = map.getSize(), at = map.latLngToContainerPoint([p.y, p.x]), c = $("#card");
  if (innerWidth <= 800) { const top = box.y - c.offsetHeight; if (at.y > top - 40) map.panBy([0, at.y - top / 2], { animate: false }); }
  else if (at.x < c.offsetWidth + 50 && at.y > c.offsetTop - 30) map.panBy([at.x - (box.x + c.offsetWidth) / 2, 0], { animate: false });
}
function closeCard() {
  const id = state.open;
  if (!id) return;
  state.open = null;
  $("#card").hidden = true;
  repin(id);
  history.replaceState(null, "", location.pathname + location.search);
  document.querySelectorAll(".row.on").forEach(r => r.classList.remove("on"));
  const back = [...document.querySelectorAll("[data-open]")].find(b => b.dataset.open === id);
  if (back && back.offsetParent) back.focus({ preventScroll: true });
}

/* ---------- sheep ---------- */
function choose() {
  const d = now.getHours() >= 16 ? plus(1) : day0, w = weather && (now.getHours() >= 16 ? weather[1] : weather[0]);
  const hot = w && w.max >= 32, wet = w && w.rain >= 60;
  let pool = places.filter(p => p.kind !== "class" && !been[p.id] && (!state.freePick || p.free)).map(p => {
    const o = openOn(p, d).s, inside = p.tags.includes("i"), far = L.latLng(state.from || CITY).distanceTo([p.y, p.x]) / 1000;
    let v = { yes: 4, maybe: 1, no: 0 }[o];
    if (state.puff) v *= [0, 5, 1, .1][Math.abs(p.tired - state.puff) + 1];
    if (hot) v *= p.tags.includes("w") ? 4 : inside ? 3 : .3;
    if (wet) v *= inside ? 4 : .1;
    if (!hot && !wet && !inside) v *= 1.5;
    return { p, v: v / (1 + (far / (state.from ? 8 : 20)) ** (state.from ? 2 : 1)), why: hot && p.tags.includes("w") ? `Good for ${w.max}°` : hot && inside ? "Out of the heat" : wet && inside ? "Dry inside" : o === "maybe" ? "Check it's open first" : state.puff === 1 ? "Easy and calm" : p.tired === 3 ? "Properly tiring" : "Nice and simple" };
  });
  // Stay close to home when there's enough to choose from.
  const near = pool.filter(x => state.from && x.v > 0 && km(x.p) <= 15);
  if (new Set(near.map(x => x.p.kind)).size >= 5) pool = near;
  const picks = [], last = new Set(state.picks.map(x => x.id));
  while (picks.length < 3) {
    // One pick per kind of place. Count kinds evenly so 60 playgrounds don't win every time.
    const left = pool.filter(x => x.v > 0 && !last.has(x.p.id) && !picks.some(y => y.p.kind === x.p.kind));
    if (!left.length) break;
    const size = {};
    for (const x of left) size[x.p.kind] = (size[x.p.kind] || 0) + 1;
    const w2 = left.map(x => x.v / Math.sqrt(size[x.p.kind]));
    let r = Math.random() * w2.reduce((a, b) => a + b, 0);
    picks.push(left[w2.findIndex(v => (r -= v) <= 0)] || left[0]);
  }
  return picks.map(x => ({ id: x.p.id, why: x.why }));
}
const pickCard = ({ id, why }) => { const p = byId.get(id); return `<article class="pick">${dot(p.kind)}<div><h3>${esc(p.name)}</h3><div class="why">${esc(suburbOf(p))}${state.from ? ", " + away(p) : ""}. ${why}. ${p.free ? "Free." : "Paid."}</div></div><p>${esc(p.blurb)}</p><div class="acts"><button type="button" class="btn wide" data-open="${p.id}">Show me</button></div></article>`; };
function countSheep() {
  const picks = choose(), field = $(".field"), box = $(".picks"), btn = $("[data-do=count]");
  state.picks = picks;
  box.innerHTML = "";
  btn.disabled = true;
  field.scrollIntoView({ block: "nearest" });
  field.classList.remove("idle", "run"); field.offsetWidth; field.classList.add("run");
  if (!picks.length) box.innerHTML = "<p>The sheep found nothing. Try fewer limits.</p>";
  picks.forEach((x, n) => setTimeout(() => box.isConnected && box.insertAdjacentHTML("beforeend", pickCard(x)), still ? 0 : 1300 + n * 750));
  setTimeout(() => {
    btn.disabled = false; btn.textContent = "Count again"; field.classList.replace("run", "idle");
    if (box.isConnected && innerWidth <= 800) box.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  }, still ? 0 : 3600);
}

/* ---------- clicks ---------- */
const flip = (set, v) => set.has(v) ? set.delete(v) : set.add(v);
document.addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.go) { state.view = d.go; if (innerWidth <= 800) closeCard(); draw(); if (d.go === "map") map.invalidateSize(); }
  else if (d.open) openCard(d.open);
  else if ("money" in d) { state.money = d.money; refilter(); }
  else if (d.kind) { flip(state.kinds, d.kind); refilter(); }
  else if (d.flag) {
    flip(state.flags, d.flag);
    if (d.flag === "extra" && state.flags.has("extra")) state.kinds.clear(), state.kinds.add("playground");
    refilter();
  }
  else if (d.puff) { state.puff = +d.puff; document.querySelectorAll("[data-puff]").forEach(x => x.setAttribute("aria-pressed", x === b)); }
  else if (d.day) { state.day = +d.day; state.usual = false; const x = $(".days").scrollLeft; draw(); $(".days").scrollLeft = x; }
  else if (d.save) { if (saved[d.save]) delete saved[d.save]; else saved[d.save] = iso(day0); store.set("saved", saved); b.setAttribute("aria-pressed", !!saved[d.save]); b.lastChild.textContent = saved[d.save] ? "Saved" : "Save"; draw(true); }
  else if (d.went) {
    const on = !been[d.went];
    if (on) been[d.went] = iso(day0); else delete been[d.went];
    store.set("been", been);
    b.setAttribute("aria-pressed", on); b.textContent = on ? "Stamped" : "We went!";
    document.querySelectorAll(".ink").forEach(x => x.remove());
    if (on) { const s = Object.assign(document.createElement("div"), { className: "ink", textContent: "WE WENT!" }); $("#card").scrollTop = 0; $("#card").append(s); setTimeout(() => s.remove(), 2000); }
    repin(d.went); draw(true);
  }
  else if (d.do === "close") closeCard();
  else if (d.do === "tomap") { const id = state.open; state.view = "map"; draw(); map.invalidateSize({ animate: false }); openCard(id); }
  else if (d.do === "more") { state.limit += 80; draw(true); }
  else if (d.do === "clear") { Object.assign(state, { q: "", money: "", kinds: new Set(), flags: new Set() }); $("#search").value = ""; refilter(); }
  else if (d.do === "count") countSheep();
  else if (d.do === "usual") { state.usual = !state.usual; draw(); }
  else if (d.do === "freepick") { state.freePick = !state.freePick; b.setAttribute("aria-pressed", state.freePick); }
});
document.addEventListener("keydown", e => { if (e.key === "Escape") closeCard(); });

function refilter() { state.limit = 80; hint(); draw(); }
function fit(list) {
  if (list.length && list.length < 400) map.fitBounds(L.latLngBounds(list.map(p => [p.y, p.x])).pad(.08), { maxZoom: 14, animate: false });
}
let typing;
$("#search").addEventListener("input", e => {
  clearTimeout(typing);
  typing = setTimeout(() => { state.q = e.target.value.trim(); refilter(); if (state.q) fit(results()); }, 180);
});
function startFrom(at) {
  state.from = at;
  if (!at) { state.within = 0; $("#within").value = ""; }
  drawSpot(); refilter();
  if (at) map.setView(at, 13, { animate: false });
}
$("#from").addEventListener("change", e => {
  const t = e.target.value.trim().toLowerCase();
  if (!t) return startFrom(null);
  const s = [...suburbs.keys()].find(k => k.toLowerCase() === t) || [...suburbs.keys()].find(k => k.toLowerCase().startsWith(t));
  if (!s) { startFrom(null); return hint("I don't know that suburb. Try one close by."); }
  e.target.value = s;
  const [y, x, n] = suburbs.get(s);
  startFrom([y / n, x / n]);
});
$("#locate").addEventListener("click", () => {
  if (!navigator.geolocation) return hint("This browser can't share your spot. Type a suburb instead.");
  $("#locate").textContent = "Looking…";
  const done = () => { $("#locate").textContent = "Use my spot"; };
  navigator.geolocation.getCurrentPosition(g => { done(); $("#from").value = "My spot"; startFrom([g.coords.latitude, g.coords.longitude]); },
    () => { done(); hint("I couldn't get your spot. Type a suburb instead."); }, { timeout: 10000 });
});
$("#within").addEventListener("change", e => { state.within = +e.target.value; refilter(); });

/* ---------- weather, from Open-Meteo (free, no sign-up) ---------- */
fetch(`https://api.open-meteo.com/v1/forecast?latitude=${CITY[0]}&longitude=${CITY[1]}&daily=temperature_2m_max,precipitation_probability_max&timezone=Australia%2FAdelaide&forecast_days=2`)
  .then(r => r.json()).then(({ daily: w }) => {
    weather = w.time.map((_, i) => ({ max: Math.round(w.temperature_2m_max[i]), rain: w.precipitation_probability_max[i] }));
    const { max, rain } = weather[0];
    $("#today").textContent = `${day0.toLocaleDateString("en-AU", { weekday: "long" })}, ${max}°. ` +
      (rain >= 60 ? "Rain about, so stay in." : max >= 36 ? "Scorcher. Stay in or get wet." : max >= 32 ? "Hot one. Splash or hide inside." : max <= 14 ? "Chilly. Coats on, or stay in." : "Good park weather.");
  }).catch(() => {});

/* ---------- go ---------- */
$("#kinds").innerHTML = Object.entries(KINDS).map(([k, t]) => `<button type="button" data-kind="${k}" aria-pressed="false">${dot(k)}${t}</button>`).join("");
$("#flags").innerHTML = Object.entries(FLAGS).map(([k, t]) => `<button type="button" class="chip" data-flag="${k}" aria-pressed="false">${t}</button>`).join("");
$("#sky").classList.toggle("night", now.getHours() >= 18 || now.getHours() < 6);
if (innerWidth <= 800) state.view = "map";
draw();
map.invalidateSize();
fit(places.filter(p => L.latLng(CITY).distanceTo([p.y, p.x]) < 16000));
if (location.hash.length > 1) { try { openCard(decodeURIComponent(location.hash.slice(1))); } catch {} }
