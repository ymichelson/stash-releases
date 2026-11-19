// Class Hub · the REAL shared desk (web). Same look as the prototype (desk.css, canvas.js, art.js), wired to the
// real API + realtime through the thin data layer in realtime/ (classhub/REALTIME-ARCHITECTURE.md).
//   desk.html?c=CODE          join a class from an invite link (first name → member)
//   desk.html#class=<id>      a class's desk: live lecture (drops, board, transcript, cursors) or the course board
//   desk.html                 your classes
//   &backend=mock|local|live  which server (default: live on the published site, local on localhost)
// Phones get phone.html (the Phone v2 screens) with the same data layer.

import { icon, art, MARK } from "./art.js";
import { sphere } from "./sphere.js";
import { createCanvas } from "./canvas.js";
import { createBackend } from "./realtime/backend.js";
import { resolveConfig } from "./realtime/config.js";
import { BoardSync, isShared, uuid } from "./realtime/board-sync.js";
import { DeskSync, throttle, cursorRate, MOVE_MIN } from "./realtime/desk-sync.js";
import { prepareImage } from "./realtime/images.js";
import { noteParts, invitePreview } from "./realtime/notes.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const stamp = (ms) => { const t = Math.max(0, Math.round((ms || 0) / 1000)), hh = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return hh ? `${hh}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`; };
const params = new URLSearchParams(location.search);
const TINTS = [["coral", "c"], ["sky", "s"], ["butter", "b"], ["well", "n"]];
const tintOf = (id) => TINTS[[...String(id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length];
const initial = (n) => (String(n || "?").trim()[0] || "?").toUpperCase();

// phones: the Phone v2 page, same data layer
if (matchMedia("(max-width: 720px)").matches && !params.has("desk")) location.replace(`phone.html${location.search}${location.hash}`);

const app = $("#app");
const S = { be: null, cfg: null, cls: null, me: null, session: null, sync: null, bs: null, ch: null, cv: null, drops: [], lines: [], peers: new Map(),
  here: [], pending: [], route: null };
window.desk = S;   // for the end-to-end test and for debugging
S.act = { dropImage: (f) => dropImage(f), dropText: (t) => dropText(t) };

// ── boot ─────────────────────────────────────────────────────────────────────────────────────────────────────
async function boot() {
  S.cfg = resolveConfig(location, params);
  app.replaceChildren(h(`<div class="boot">${MARK}<span>Opening…</span></div>`));
  try { S.be = await createBackend(S.cfg); }
  catch (e) { return fatal(S.cfg.backend === "live" ? "The class server isn't switched on yet." : "Couldn't reach the class server.", e); }
  document.documentElement.dataset.backend = S.be.kind;
  route();
}
addEventListener("hashchange", () => route());
function route() {
  const code = params.get("c"), m = location.hash.match(/class=([0-9a-f-]{36})/i);
  if (code && !S.joined) return joinPage(code);
  if (m) return openClass(m[1]);
  return classesPage();
}
function fatal(text, e) {
  console.error(e);
  app.replaceChildren(h(`<div class="boot err">${MARK}<b>${esc(text)}</b><small>${esc(e?.message || "")}</small><button class="btn secondary" onclick="location.reload()">Try again</button></div>`));
}

// ── join from an invite link ─────────────────────────────────────────────────────────────────────────────────
async function joinPage(code) {
  const p = await invitePreview(S.be.call, code).catch((e) => ({ status: "error", e }));
  if (p.status !== "ok") return card(`<h1>That invite doesn't work</h1><p>${esc({ not_found: "The code wasn't found. Check the link.", expired: "It has expired. Ask for a new link.",
    closed: "The class isn't taking new people.", full: "The class is full.", slow_down: "Too many tries. Wait a minute." }[p.status] || "Couldn't check the invite.")}</p>`);
  if (p.already_member && p.class_id) { S.joined = true; return go(p.class_id); }
  card(`<div class="kicker"><span class="av c">${esc(initial(p.inviter_name))}</span><span>${esc(p.inviter_name || "A classmate")} invited you to</span></div>
    <h1>${esc(p.class_name)}</h1>
    <ul class="facts">${p.live_now ? `<li><span class="live-dot"></span><span><span class="live-word">Live now</span> · the class is in session</span></li>` : ""}
      <li>${icon("people", "s")}<span>${esc(cap(p.people))} classmates</span></li><li>${icon("open", "s")}<span>Opens here in your browser. No app needed.</span></li></ul>
    <label class="namefield"><span>What should the class call you?</span><input id="nm" maxlength="30" autocomplete="given-name" placeholder="Your first name"></label>
    <p class="fine">Shown next to what you add. Nothing else leaves this computer.</p>
    <div class="err" id="err" role="alert"></div>
    <button class="btn primary large" id="join">Join ${esc(p.class_name)}</button>`);
  const nm = $("#nm"), btn = $("#join"); nm.focus();
  const doJoin = async () => {
    const name = nm.value.trim(); if (!name) return nm.focus();
    btn.disabled = true;
    const r = await S.be.call("ch_join", { p_code: code, p_my_name: name, p_platform: "web", p_via: "link" }).catch(() => ({ status: "error" }));
    btn.disabled = false;
    if (r.status === "joined" || r.status === "already") { S.joined = true; history.replaceState(null, "", location.pathname + keepParams()); return go(r.class_id); }
    $("#err").textContent = { name_taken: "Someone in the class already uses that name — add an initial.", bad_name: "Use letters, up to 30.",
      waiting: "The class owner will let you in soon.", blocked: "You can't join this class.", slow_down: "Too many tries. Wait a minute." }[r.status] || "Couldn't join. Try again.";
  };
  btn.addEventListener("click", doJoin); nm.addEventListener("keydown", (e) => { if (e.key === "Enter") doJoin(); });
}
const cap = (s) => String(s || "").replace(/^./, (c) => c.toUpperCase());
const keepParams = () => { const q = new URLSearchParams(params); q.delete("c"); const s = q.toString(); return s ? "?" + s : ""; };
const go = (classId) => { location.hash = `class=${classId}`; route(); };
function card(inner) { app.replaceChildren(h(`<div class="join-wrap"><div class="join-card"><div class="brand">${MARK}<b>Stash</b></div>${inner}</div></div>`)); }

// ── your classes ─────────────────────────────────────────────────────────────────────────────────────────────
async function classesPage() {
  leaveClass();
  const [{ classes }, { live }] = await Promise.all([S.be.call("ch_my_classes"), S.be.call("ch_live_now")]);
  const liveBy = new Map(live.map((l) => [l.class_id, l.session]));
  const main = h(`<main class="page"><div class="page-head"><div><h1>Classes</h1><p>Everything here is shared only with the people in that class.</p></div>
      <div class="join-code" style="margin:0"><span>Have an invite code?</span><div class="code-field"><input id="code" maxlength="8" placeholder="Code" aria-label="Invite code"><button class="btn secondary" id="go">Join</button></div></div></div>
    <div class="list" role="list">${classes.map((k) => { const s = liveBy.get(k.class_id);
      return `<button class="course-row" data-class="${k.class_id}"><span class="av ${tintOf(k.class_id)[1]}">${esc(initial(k.name))}</span><span><b>${esc(k.name)}</b>
        <small>${s ? `<span class="live-dot"></span><span class="live-word">Live</span> · ${esc(s.title)}` : `${k.member_count} ${k.member_count === 1 ? "person" : "people"}`}</small></span><span class="meta">${k.new_count ? `${k.new_count} new` : ""}</span></button>`; }).join("")
      || `<div class="empty">No classes yet. Open an invite link, or make a test class.</div>`}</div>
    <div class="actions" style="margin-top:var(--s-xl)"><button class="btn secondary" id="mk">${icon("plus", "s")}Make a test class</button></div></main>`);
  shell("Stash", stashSide(), main);
  $$(".course-row", main).forEach((b) => b.addEventListener("click", () => go(b.dataset.class)));
  $("#go", main).addEventListener("click", () => { const c = $("#code", main).value.trim(); if (c) location.search = `?c=${encodeURIComponent(c)}${keepParams().replace("?", "&")}`; });
  $("#mk", main).addEventListener("click", async () => {
    const name = prompt("Name of the class", "Test class"); if (!name) return;
    const me = prompt("Your first name (the class sees it)", ""); if (!me) return;
    const r = await S.be.call("ch_create_class", { p_name: name, p_my_name: me, p_platform: "web" });
    if (r.status === "ok") go(r.class_id); else toast("Couldn't make the class");
  });
}
function shell(title, sidebar, main) {
  app.replaceChildren(h(`<div class="mac real"><div class="mac-bar"><div class="lights"><i></i><i></i><i></i></div><div class="mac-title">${esc(title)}</div>
    <span class="conn" id="conn" title="Connection"></span></div><div class="mac-body"></div></div>`));
  $(".mac-body").append(sidebar, main);
}
function stashSide() {
  return h(`<nav class="side" aria-label="Stash"><div class="brand">${MARK}<b>Stash</b></div>
    <button class="row on" aria-current="page">${icon("people")}<span>Classes</span></button>
    <div class="foot">${icon("lock", "s")}<span>Classes share only what you add to them.</span></div></nav>`);
}

// ── a class's desk ───────────────────────────────────────────────────────────────────────────────────────────
async function openClass(classId) {
  leaveClass();
  let cls;
  try { cls = await S.be.call("ch_class", { p_class: classId }); }
  catch (e) { location.hash = ""; return toast("You're not in that class"); }
  S.cls = cls; S.me = { user_id: S.be.uid, name: cls.my_name, tint: tintOf(S.be.uid) };
  const { live } = await S.be.call("ch_live_now");
  S.session = live.find((l) => l.class_id === classId)?.session || null;
  S.ch = S.be.joinClass(classId);
  S.ch.onStatus((s) => { const c = $("#conn"); if (c) { c.dataset.s = s; c.title = s === "SUBSCRIBED" ? "Live" : "Reconnecting…"; } });
  S.ch.onPresence((list) => { S.here = list.filter((p) => p.u && p.u !== S.be.uid); renderFaces(); refreshMembers(); for (const [u, p] of S.peers) if (!S.here.some((x) => x.u === u)) { p.hide(); S.peers.delete(u); } });
  S.ch.onBroadcast("cursor", onCursor); S.ch.onBroadcast("drag", onDrag);
  S.ch.track({ u: S.be.uid, n: S.me.name, t: S.me.tint[0], d: "desk" });
  await openDesk();
}
let membersT = 0;
function refreshMembers() {
  if (!S.cls || S.here.every((p) => S.cls.members.some((m) => m.user_id === p.u))) return;
  clearTimeout(membersT); membersT = setTimeout(async () => { const c = await S.be.call("ch_class", { p_class: S.cls.class_id }).catch(() => null);
    if (c) { S.cls = c; const p = $(".course-head p"); if (p) p.textContent = `${c.member_count} ${c.member_count === 1 ? "person" : "people"} · you are ${S.me.name}`; renderPeople(); renderShelf(); } }, 300);
}
function leaveClass() {
  S.sync?.stop(); S.ch?.leave(); S.sync = S.ch = S.bs = S.cv = null; S.peers.clear(); S.drops = []; S.lines = [];
}

async function openDesk() {
  S.sync?.stop();
  const live = S.session && S.session.state === "live";
  const sid = live ? S.session.session_id : S.past?.session_id || null;   // a lecture that ended: its After class view
  const main = h(`<div class="deskwrap"><header class="deskbar"></header>
    <div class="surface" aria-label="The class board: pan and zoom, everyone sees the same board"></div>
    <section class="shelf" aria-label="Live drops"></section></div>`);
  shell(S.cls.name, courseSide(), main);
  const surf = $(".surface", main);
  S.cv = createCanvas(surf, { render: renderObj, onChange: canvasChanged, onSelect: () => {}, onAsk: () => toast("Ask Stash comes with the Mac app"), me: S.me.name,
    history: { undo: () => S.bs?.undo(), redo: () => S.bs?.redo() } });
  S.sync = new DeskSync({ call: S.be.call, channel: S.ch, classId: S.cls.class_id, sessionId: sid,
    // a big room spreads its pulls over up to 1.5 s, so one change isn't 300 pulls in the same millisecond
    spread: () => (S.here.length > 10 ? Math.random() * Math.min(1500, S.here.length * 5) : 0),
    onLoad: (v) => loadView(v), onChanges: (c) => changes(c),
    onSession: () => refreshSession() });
  await S.sync.start();
  wireDesk(main);
  renderBar(); renderShelf(); lectures();
}
// the course's lectures (sidebar): the live one, then past ones → their After class view
async function lectures() {
  const el = $("#lectures"); if (!el) return;
  const r = await S.be.call("ch_live_sessions", { p_class: S.cls.class_id, p_limit: 20 }).catch(() => ({ sessions: [] }));
  const cur = S.sync?.sessionId;
  el.replaceChildren(...r.sessions.map((x) => { const b = h(`<button class="lesson ${x.session_id === cur ? "on" : ""}" ${x.session_id === cur ? 'aria-current="true"' : ""}><b>${esc(x.title || "Lecture")}</b>
    <small>${new Date(x.started_at).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} · ${x.drop_count} drops${x.segment_count ? ` · ${x.segment_count} lines` : ""}</small>
    <span class="state">${x.state === "live" ? '<span class="live-dot"></span><span class="live-word">Live</span>' : x.has_recap ? "Recap" : "Ended"}</span></button>`);
    b.addEventListener("click", () => { S.past = x.state === "live" ? null : x; if (x.state === "live") S.session = x; openDesk(); }); return b; }));
  if (!r.sessions.length) el.append(h(`<p class="empty" style="margin:var(--s-xs) var(--s-s)">No lectures yet.</p>`));
}
async function refreshSession() {
  const { live } = await S.be.call("ch_live_now"); const s = live.find((l) => l.class_id === S.cls.class_id)?.session || null;
  if ((s?.session_id || null) !== (S.sync?.sessionId || null)) { S.session = s; toast(s ? `${s.started_by?.name || "Someone"} started a lecture` : "The lecture ended"); await openDesk(); }
}

function loadView(v) {
  S.session = v.session || S.session; S.drops = [...v.drops.values()]; S.lines = [...v.segments.values()];
  S.bs = new BoardSync({ call: S.be.call, boardId: v.boardId, hint: (t) => S.cv.hint(t), busy: (id) => (S.cv.C.drag?.moving && S.cv.C.sel.has(id)) || S.cv.C.editing?.id === id,
    onApply: (c) => applyBoard(c) });
  const board = S.bs.load(v.board).map((o) => S.bs.local(o));
  S.cv.load([...board, ...mine()], null);
  const cam = loadLocal("cam") || { x: 72, y: 0, z: 1 }; Object.assign(S.cv.C.cam, cam); S.cv.applyCam();
  S.ready = true;
  renderBar(); renderShelf(); renderTranscript();
}
function changes(c) {
  if (c.session) { const ended = S.session?.state === "live" && c.session.state === "ended"; S.session = c.session; renderBar(); if (ended) toast("The lecture ended"); }
  if (c.drops.length || c.segments.length) { clearTimeout(S.lecT); S.lecT = setTimeout(lectures, 1500); }
  if (c.drops.length) { S.drops = S.sync.drops(); S.pending = S.pending.filter((p) => !S.drops.some((d) => d.item.item_id === p.item_id)); renderShelf(); }
  if (c.segments.length) { S.lines = S.sync.transcript(); renderTranscript(); }
  if (c.board.length) S.bs.apply(c.board);
  if (c.recap) { renderBar(); if (S.cv.get("w-recap")) recapWin(); }
}
function applyBoard({ upsert, remove }) {
  const C = S.cv.C;
  for (const id of remove) C.objs = C.objs.filter((o) => o.id !== id && !(o.type === "conn" && (o.from === id || o.to === id)));
  for (const o of upsert) { const i = C.objs.findIndex((x) => x.id === o.id); if (i >= 0) C.objs[i] = { ...C.objs[i], ...o }; else C.objs.push(o); }
  S.cv.drawAll();
  for (const o of upsert) if (o._lastBy === "person" && o._last && o._last !== S.me.name) flashPeer(o.id);
}
function flashPeer(id) { const el = S.cv.el(id); if (!el) return; el.classList.remove("remote"); void el.offsetWidth; el.classList.add("remote"); }

// your arrangement: windows (synced to you, ch_desk_layout_save), icons, "Only you" notes and the camera (this browser)
const LK = () => `classhub-desk-real:${S.cls.class_id}:${S.be.uid}`;
const loadLocal = (k) => { try { return JSON.parse(localStorage.getItem(`${LK()}:${k}`) || "null"); } catch { return null; } };
const saveLocal = (k, v) => { try { localStorage.setItem(`${LK()}:${k}`, JSON.stringify(v)); } catch {} };
function mine() {
  // first visit: the transcript at the right of your view, the board free in the middle (camera starts at 100%)
  const r = $(".surface")?.getBoundingClientRect() || { width: 1200, height: 700 };
  const wins = loadLocal("wins") || [{ id: "w-transcript", type: "win", win: "transcript", x: Math.max(420, Math.round(r.width - 420 - 96)), y: 16, w: 380, h: Math.max(280, Math.min(460, Math.round(r.height - 40))), z: 1 }];
  return [...wins, ...(loadLocal("private") || [])];
}
let layoutT = 0;
function canvasChanged(label) {
  const C = S.cv.C;
  saveLocal("cam", C.cam);
  saveLocal("wins", C.objs.filter((o) => o.type === "win"));
  saveLocal("private", C.objs.filter((o) => o.scope === "me" && o.type !== "win"));
  if (label === "camera") return;
  clearTimeout(layoutT);
  layoutT = setTimeout(() => S.be.call("ch_desk_layout_save", { p_class: S.cls.class_id, p_mode: S.sync?.sessionId ? "live" : "desktop",
    p_windows: C.objs.filter((o) => o.type === "win").map((o) => ({ id: o.id, kind: o.win, x: o.x, y: o.y, w: o.w, h: o.h })) }).catch(() => {}), 1200);
  if (S.bs && label !== "restore") S.bs.commit(C.objs, label);
}

// ── sidebar, bar, faces ──────────────────────────────────────────────────────────────────────────────────────
function courseSide() {
  const nav = h(`<nav class="side" aria-label="${esc(S.cls.name)}"><button class="back" data-act="classes">${icon("back", "s")}Classes</button>
    <div class="course-head"><h1>${esc(S.cls.name)}</h1><p>${S.cls.member_count} ${S.cls.member_count === 1 ? "person" : "people"} · you are ${esc(S.me.name)}</p></div>
    <div class="label">Lectures</div><div class="lectures" id="lectures"></div>
    <div class="label">People</div><div class="people" id="people"></div>
    <div class="foot">${icon("layout", "s")}<span>Your windows and view are yours; the board and the drops are the class's.</span></div></nav>`);
  return nav;
}
function renderPeople() {
  const el = $("#people"); if (!el) return;
  const here = new Set(S.here.map((p) => p.u));
  el.replaceChildren(...S.cls.members.map((m) => h(`<div class="person ${m.user_id === S.be.uid || here.has(m.user_id) ? "here" : ""}"><span class="av sm ${tintOf(m.user_id)[1]}">${esc(initial(m.name))}</span>
    <span>${esc(m.name)}${m.user_id === S.be.uid ? " (you)" : ""}</span>${m.user_id === S.be.uid || here.has(m.user_id) ? `<i class="dot" title="Here now"></i>` : ""}</div>`)));
}
function renderBar() {
  const bar = $(".deskbar"); if (!bar) return;
  const s = S.sync?.view?.session || S.session, live = s && s.state === "live" && S.sync?.sessionId;
  const after = !live && S.sync?.sessionId && s;
  const L = s?.listening;
  bar.replaceChildren(h(`<div style="display:contents">
    <h2>${live || after ? esc(s.title || "Lecture") : "Course desk"}</h2>
    <span class="when">${live ? `Live · started by ${esc(s.started_by?.name || "")}` : after ? `After class · ${new Date(s.started_at).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}` : "Between lectures · the class board"}</span>
    ${after ? `<button class="pill done" data-act="recap">${icon("note", "s")}<b>${S.sync.view?.hasRecap ? "Recap" : "No recap yet"}</b></button>` : ""}
    ${live ? (L?.on ? `<button class="pill" data-act="listening"><span class="rec" aria-hidden="true"></span><b>Transcribing</b><span class="sec">${esc(L.by?.name || "")}'s Mac</span></button>`
      : `<button class="pill done" data-act="listening">${icon("transcript", "s")}<b>No transcript yet</b></button>`) : ""}
    <span class="grow"></span>
    <span class="faces" id="faces" title="Here now"></span>
    <button class="btn secondary" data-act="invite">${icon("people", "s")}Invite</button>
    ${live ? `<button class="btn secondary" data-act="end">End lecture</button>` : after ? `<button class="btn secondary" data-act="course">Course desk</button>` : `<button class="btn primary" data-act="start">Start lecture</button>`}
  </div>`));
  renderFaces(); renderPeople();
}
function renderFaces() {
  const f = $("#faces"); if (!f) return;
  const list = [{ u: S.be.uid, n: S.me.name }, ...S.here];
  f.innerHTML = list.slice(0, 5).map((p) => `<span class="av ${tintOf(p.u)[1]}" title="${esc(p.n)}">${esc(initial(p.n))}</span>`).join("") +
    `<span class="more" data-here="${list.length}">${list.length} here</span>`;
  renderPeople();
}

// ── windows on the desk (yours) and board pins ──────────────────────────────────────────────────────────────
function renderObj(o) {
  if (o.type === "win") return makeWin(o.win);
  if (o.type === "pin") return pinEl(o);
  return h(`<div></div>`);
}
async function recapWin() {
  if (!S.sync?.sessionId) return;
  const r = await S.be.call("ch_live_recap", { p_session: S.sync.sessionId }).catch(() => null);
  S.recap = r?.recap?.recap || null;
  if (!S.cv.get("w-recap")) S.cv.add({ id: "w-recap", type: "win", win: "recap", x: 24, y: 16, w: 380, h: 420, z: 9 }, false);
  else S.cv.draw(S.cv.get("w-recap"));
  renderRecap();
}
function renderRecap(body = $('[data-win="recap"] .win-body')) {
  if (!body) return;
  const r = S.recap;
  body.replaceChildren(h(r ? `<div class="recap"><h4 dir="auto">${esc(r.headline || "")}</h4><p class="lead" dir="auto">${esc(r.summary || "")}</p>
    ${(r.chapters || []).map((c) => `<div class="point"><span dir="auto">${esc(c.title)}</span><button class="stamp" data-at="${c.t_ms | 0}">${icon("play", "xs")}${stamp(c.t_ms)}</button></div>`).join("")}
    <div class="made">Made from the transcript${r.made_by === "extractive" ? " (no AI)" : ""}</div></div>`
    : `<div class="recap"><p class="lead">No recap yet. A classmate's Stash on the Mac makes it after the lecture, from the transcript; everyone then sees the same one.</p></div>`));
  for (const b of body.querySelectorAll(".stamp")) b.addEventListener("click", () => jumpTo(+b.dataset.at));
}
function jumpTo(ms) {
  if (!S.cv.get("w-transcript")) S.cv.add({ id: "w-transcript", type: "win", win: "transcript", x: 440, y: 16, w: 380, h: 420, z: 10 }, false);
  const tx = $('[data-win="transcript"] .tx'); if (!tx) return;
  const lines = [...tx.querySelectorAll(".line")]; let best = null;
  for (const l of lines) if (+l.dataset.at <= ms + 500) best = l;
  lines.forEach((l) => l.classList.toggle("hit", l === best));
  if (best) tx.scrollTo({ top: best.offsetTop - 40, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
function makeWin(id) {
  const title = { transcript: "Transcript", info: "Course info", recap: "Lecture recap" }[id] || id;
  const el = h(`<section class="win" data-win="${id}" aria-label="${esc(title)}"><div class="win-bar">${icon(id === "transcript" ? "transcript" : "info", "s")}<span class="t">${esc(title)}</span>
    <span class="scope">${icon("people", "xs")}Class</span><span class="sp"></span><button class="iconbtn x" aria-label="Close">${icon("close", "s")}</button></div><div class="win-body"></div></section>`);
  $(".x", el).addEventListener("click", (e) => { e.stopPropagation(); const b = S.cv.begin(); S.cv.remove("w-" + id); S.cv.commit(b, "Close window"); });
  if (id === "transcript") requestAnimationFrame(() => renderTranscript($(".win-body", el)));
  if (id === "recap") requestAnimationFrame(() => renderRecap($(".win-body", el)));
  return el;
}
function pinEl(o) {
  const it = o.item || {};
  const el = h(`<figure class="pin"><div class="pin-pic">${pic(it)}</div><figcaption><span class="who">${esc(o.by || it.added_by?.name || "")}</span></figcaption></figure>`);
  fillImages(el); return el;
}
function pic(it) {
  if (it.kind === "screenshot" || it.kind === "file" && /^image\//.test(it.file?.type || "")) {
    const path = it.file?.thumb_path || it.file?.path;
    return it.ready === false ? `<div class="pending-pic">${icon("photo", "l")}</div>` : `<img alt="${esc(it.title)}" data-path="${esc(path || "")}" data-full="${esc(it.file?.path || "")}">`;
  }
  if (it.kind === "link") return `<div class="pic linkp"><span class="host">${icon("link", "xs")}${esc(host(it.url))}</span><b dir="auto">${esc(it.title || it.url)}</b></div>`;
  return `<div class="pic note" dir="auto">${it.title ? `<b>${esc(it.title)}</b><br>` : ""}${esc(it.body || "")}</div>`;
}
const host = (u) => { try { return new URL(u).host; } catch { return ""; } };
async function fillImages(root) {
  for (const img of $$("img[data-path]", root)) {
    if (!img.dataset.path) continue;
    let url = await S.be.fileUrl(img.dataset.path);
    if (!url && img.dataset.full) url = await S.be.fileUrl(img.dataset.full);
    if (url) { img.src = url; img.onerror = async () => { if (img.dataset.full && img.dataset.path !== img.dataset.full) { img.dataset.path = img.dataset.full; img.src = await S.be.fileUrl(img.dataset.full); } }; }
  }
}

// ── transcript (text from a classmate's Mac) ─────────────────────────────────────────────────────────────────
function renderTranscript(body = $('[data-win="transcript"] .win-body')) {
  if (!body) return;
  const live = S.session?.state === "live";
  const lines = [...S.lines].sort((a, b) => a.t_ms - b.t_ms);
  const L = S.session?.listening;
  body.replaceChildren(h(`<div style="display:flex;flex-direction:column;height:100%">
    <div class="tx-head">${L?.on ? `<span class="rec"></span>Live from ${esc(L.by?.name || "a classmate")}'s Mac · text only` : lines.length ? `${icon("check", "xs")}${lines.length} lines` : "No transcript yet"}</div>
    <div class="tx" role="log" aria-live="polite">${lines.length ? "" : `<p class="empty">${S.sync?.sessionId ? "When someone in the class transcribes this lecture on their Mac, the words appear here. The sound never leaves their Mac." : "Start a lecture to see its transcript here."}</p>`}</div></div>`));
  const tx = $(".tx", body);
  for (const [i, l] of lines.entries()) tx.append(h(`<div class="line ${live && i === lines.length - 1 ? "now" : ""}" data-at="${l.t_ms}"><time>${stamp(l.t_ms)}</time><div><p dir="auto">${esc(l.text)}</p></div></div>`));
  requestAnimationFrame(() => { tx.scrollTop = tx.scrollHeight; });
}

// ── Live drops: the lecture's clock, newest at the right ─────────────────────────────────────────────────────
function renderShelf() {
  const shelf = $(".shelf"); if (!shelf) return;
  const live = S.session?.state === "live" && S.sync?.sessionId;
  const list = [...S.drops].sort((a, b) => a.t_ms - b.t_ms);
  const keep = $(".strip", shelf)?.scrollLeft;
  shelf.replaceChildren(h(`<div class="shelf-head"><h3>${live ? '<span class="live-dot" style="margin:0"></span>Live drops' : "Drops"}</h3>
      <span class="scopeline">${icon("people", "xs")}${live ? `Paste or drop here to share with the class · ${S.cls.member_count} ${S.cls.member_count === 1 ? "person" : "people"}` : "Start a lecture to share drops on its timeline"}</span><span class="grow"></span>
      ${live ? `<label class="btn secondary small">${icon("photo", "s")}Add picture<input type="file" accept="image/*" hidden id="pick"></label>
      <button class="btn secondary small" data-act="note">${icon("note", "s")}Note</button>` : ""}</div>`),
    h(`<div class="strip-wrap"><div class="strip" role="list" aria-label="Drops, oldest to newest"><div class="lane real-lane"></div></div></div>`));
  const lane = $(".lane", shelf);
  for (const d of list) lane.append(dropCard(d));
  for (const p of S.pending) lane.append(h(`<article class="drop pending" role="listitem"><div class="pic">${p.url ? `<img src="${p.url}" alt="" style="width:100%;height:100%;object-fit:cover">` : icon("photo", "l")}</div>
    <div class="by"><span class="av sm ${S.me.tint[1]}">${esc(initial(S.me.name))}</span><b>${esc(S.me.name)}</b><span class="tab">${esc(p.state)}</span></div></article>`));
  if (!list.length && !S.pending.length) lane.append(h(`<p class="empty">${live ? "Nothing dropped yet. Paste a screenshot (⌘V), drop a picture here, or add a note." : "No drops."}</p>`));
  const strip = $(".strip", shelf);
  strip.scrollLeft = keep ?? strip.scrollWidth;
  if (keep != null && strip.scrollWidth - keep - strip.clientWidth < 260) strip.scrollLeft = strip.scrollWidth;
  $("#pick", shelf)?.addEventListener("change", (e) => { const f = e.target.files?.[0]; if (f) dropImage(f); e.target.value = ""; });
  fillImages(shelf);
}
function dropCard(d) {
  const it = d.item, mineD = d.mine;
  const el = h(`<article class="drop" data-drop="${d.drop_id}" tabindex="0" role="listitem" aria-label="${esc(it.title)} by ${esc(d.dropped_by?.name)}, ${stamp(d.t_ms)}">
    <div class="pic">${pic(it)}</div>
    <div class="by"><span class="av sm ${tintOf(d.dropped_by?.user_id)[1]}">${esc(initial(d.dropped_by?.name))}</span><b>${esc(mineD ? "You" : d.dropped_by?.name)}</b><span class="tab">${stamp(d.t_ms)}</span>
      ${d.on_board?.length ? `<span class="chip" title="On the board">${icon("board", "xs")}</span>` : ""}</div></article>`);
  el.addEventListener("pointerdown", (e) => dragToBoard(e, el, d));
  return el;
}
function dragToBoard(e, el, d) {
  if (e.button !== 0) return;
  const sx = e.clientX, sy = e.clientY; let ghost = null;
  const move = (ev) => {
    if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
    if (!ghost) { ghost = el.cloneNode(true); Object.assign(ghost.style, { position: "fixed", left: 0, top: 0, zIndex: 95, pointerEvents: "none", width: "164px", boxShadow: "var(--grab)" }); document.body.append(ghost); }
    ghost.style.transform = `translate(${ev.clientX - 82}px, ${ev.clientY - 40}px) rotate(-1.5deg)`;
  };
  const up = (ev) => {
    removeEventListener("pointermove", move); if (!ghost) return; ghost.remove();
    const r = $(".surface").getBoundingClientRect();
    if (ev.clientX > r.left && ev.clientX < r.right && ev.clientY > r.top && ev.clientY < r.bottom) {
      const p = S.cv.toWorld(ev.clientX, ev.clientY);
      S.cv.add({ id: uuid(), type: "pin", item: d.item, drop_id: d.drop_id, x: Math.round(p.x - 75), y: Math.round(p.y - 60), w: 150, h: 120, scope: "class", by: S.me.name }, "Put on the board");
    }
  };
  addEventListener("pointermove", move); addEventListener("pointerup", up, { once: true });
}

// ── adding: pictures (pipeline: redraw = no EXIF, resize, thumbnail), notes, links ──────────────────────────
async function dropImage(file) {
  if (!S.sync?.sessionId) return toast("Start a lecture first — drops sit on its timeline");
  const pend = { id: uuid(), state: "Sending…", url: URL.createObjectURL(file), item_id: null }; S.pending.push(pend); renderShelf();
  try {
    const img = await prepareImage(file);
    const r = await S.be.call("ch_live_drop", { p_session: S.sync.sessionId, p_scope: "class", p_client_id: uuid(), p_kind: "screenshot", p_title: img.name,
      p_file_name: img.name, p_file_size: img.blob.size, p_file_type: img.type, p_source: "web", p_has_thumb: true });
    if (r.status !== "ok" && r.status !== "duplicate") throw Object.assign(new Error(r.status), { code: r.status });
    pend.item_id = r.drop.item.item_id;
    await S.be.upload(r.upload_path, img.blob, img.type);
    if (r.drop.item.file?.thumb_path) await S.be.upload(r.drop.item.file.thumb_path, img.thumb, "image/jpeg").catch(() => {});
    const ok = await S.be.call("ch_item_ready", { p_item: pend.item_id });
    if (ok.status !== "ok") throw Object.assign(new Error(ok.status), { code: ok.status });
    toast(`Shared with ${S.cls.name}`, async () => { await S.be.call("ch_delete_item", { p_item: pend.item_id }); S.sync.pull(); });
  } catch (e) {
    S.pending = S.pending.filter((p) => p !== pend); renderShelf();
    toast({ too_big: "That picture is too big", bad_type: "That isn't a picture we can share", slow_down: "Slow down a little", ended: "The lecture has ended", quota: "The class is out of space" }[e.code] || "Couldn't share that picture");
  }
}
async function dropText(text) {
  if (!S.sync?.sessionId) return toast("Start a lecture first");
  const isUrl = /^https?:\/\/\S+$/i.test(text.trim());
  const r = await S.be.call("ch_live_drop", { p_session: S.sync.sessionId, p_scope: "class", p_client_id: uuid(), p_kind: isUrl ? "link" : "note",
    ...noteParts(text), p_source: "web" }).catch(() => ({ status: "error" }));
  if (r.status === "ok") toast(`Shared with ${S.cls.name}`, async () => { await S.be.call("ch_delete_item", { p_item: r.drop.item.item_id }); S.sync.pull(); });
  else toast("Couldn't share that");
}
document.addEventListener("paste", (e) => {
  if (!S.cv || e.target.closest?.("input, textarea, [contenteditable=true]")) return;
  const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith("image/"));
  if (file) { e.preventDefault(); return dropImage(file); }
  if (S.cv.hasClip()) { e.preventDefault(); return S.cv.pasteClip(); }
  const t = e.clipboardData?.getData("text/plain"); if (t?.trim()) { e.preventDefault(); dropText(t); }
});

// ── classmates' cursors (broadcast, never stored) ────────────────────────────────────────────────────────────
function onCursor(p) {
  if (!S.cv || !p?.u || p.u === S.be.uid) return;
  let peer = S.peers.get(p.u);
  if (p.gone) { peer?.hide(); unpreview(p.u); return; }
  if (!peer) { peer = S.cv.peer(p.u, String(p.n || "Classmate").slice(0, 30), ["coral", "sky", "butter"].includes(p.t) ? p.t : "sky"); S.peers.set(p.u, peer); peer.at(p.x, p.y); }
  else peer.to(p.x, p.y);
  peer.hold(p.hold ? S.bs?.localOf(p.hold) : null);
  clearTimeout(peer.quiet); peer.quiet = setTimeout(() => { peer.hide(); unpreview(p.u); }, 4000);
}
// A classmate's drag preview moved things on THIS screen only. If their final write never comes (they let go off the
// board, their write was refused, their tab closed), put those objects back where the server has them.
const previews = new Map();   // user → Set(canvas ids moved by their preview)
function unpreview(u) {
  const ids = previews.get(u); previews.delete(u); if (!ids || !S.bs || !S.cv) return;
  const back = [];
  for (const id of ids) {
    const srv = S.bs.server.get(S.bs.idOf(id)), o = S.cv.get(id);
    if (!srv || !o || S.cv.C.sel.has(id) || S.bs.pendingFor.has(id) || (o.x === srv.x && o.y === srv.y)) continue;
    S.cv.move(id, { x: srv.x, y: srv.y }, true);
    const sh = S.bs.shadow.get(id); if (sh) S.bs.shadow.set(id, { ...sh, x: srv.x, y: srv.y });
    back.push(id);
  }
  return back;
}
function onDrag(p) {
  if (!S.cv || !p?.u || p.u === S.be.uid || !Array.isArray(p.objs)) return;
  for (const g of p.objs.slice(0, 50)) {
    const id = S.bs?.localOf(g.id); const o = id && S.cv.get(id); if (!o || S.cv.C.sel.has(id)) continue;
    const f = { x: g.x | 0, y: g.y | 0 }; S.cv.move(id, f, false);
    const sh = S.bs.shadow.get(id); if (sh) S.bs.shadow.set(id, { ...sh, ...f });   // a preview, not a change of yours
    if (!previews.has(p.u)) previews.set(p.u, new Set()); previews.get(p.u).add(id);
  }
}
function wireCursors(surf) {
  // cursorRate is 0 in a big room (CURSOR_MAX_PEOPLE): then nothing is sent at all
  const on = () => cursorRate(1 + S.here.length) > 0;
  const rate = () => 1000 / (cursorRate(1 + S.here.length) || 1);
  let sendCursor = throttle((x) => on() && S.ch?.send("cursor", x), rate()), sendDrag = throttle((x) => on() && S.ch?.send("drag", x), Math.max(66, rate()));
  clearInterval(S.cursorTimer);   // openDesk runs again for every lecture switch: keep one timer, not one per visit
  S.cursorTimer = setInterval(() => { sendCursor.cancel(); sendDrag.cancel(); sendCursor = throttle((x) => on() && S.ch?.send("cursor", x), rate());
    sendDrag = throttle((x) => on() && S.ch?.send("drag", x), Math.max(66, rate())); }, 5000);
  let last = { x: -1e9, y: -1e9 };
  surf.addEventListener("pointermove", (e) => {
    if (!S.cv || document.visibilityState === "hidden") return;
    const p = S.cv.toWorld(e.clientX, e.clientY), C = S.cv.C;
    const held = C.drag?.moving ? [...C.sel].map((id) => C.objs.find((o) => o.id === id)).filter((o) => o && isShared(o) && o.type !== "conn") : [];
    if (Math.hypot(p.x - last.x, p.y - last.y) >= MOVE_MIN || held.length) {
      last = { x: p.x, y: p.y };
      sendCursor({ u: S.be.uid, n: S.me.name, t: S.me.tint[0], x: Math.round(p.x), y: Math.round(p.y), hold: held[0] ? S.bs.idOf(held[0].id) : null });
    }
    if (held.length) sendDrag({ u: S.be.uid, objs: held.slice(0, 50).map((o) => ({ id: S.bs.idOf(o.id), x: o.x, y: o.y })) });
  });
  surf.addEventListener("pointerleave", () => on() && S.ch?.send("cursor", { u: S.be.uid, gone: true }));
}

// ── wiring ───────────────────────────────────────────────────────────────────────────────────────────────────
function wireDesk(main) {
  const root = main.parentElement;
  root.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-act]")?.dataset.act; if (!a) return;
    if (a === "classes") { e.preventDefault(); location.hash = ""; return route(); }
    if (a === "invite") return inviteSheet();
    if (a === "course") { S.past = null; return openDesk(); }
    if (a === "recap") return recapWin();
    if (a === "note") { const t = prompt("A note for the class"); if (t?.trim()) dropText(t); }
    if (a === "listening") return listeningPop(e.target.closest("[data-act]"));
    if (a === "start") {
      const title = prompt("Lecture title", `Lecture ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" })}`); if (title == null) return;
      const r = await S.be.call("ch_live_start", { p_class: S.cls.class_id, p_title: title || null });
      if (r.session) { S.session = r.session; await S.be.call("ch_live_join", { p_session: r.session.session_id }).catch(() => {}); await openDesk(); }
      else toast(r.status === "not_allowed" ? "You can't start a lecture in this class" : "Couldn't start");
    }
    if (a === "end") { if (!confirm("End the lecture for everyone?")) return;
      const r = await S.be.call("ch_live_end", { p_session: S.sync.sessionId }).catch(() => ({ status: "error" }));
      if (r.status === "ok") { S.session = null; await openDesk(); } else toast(r.status === "not_allowed" ? "Only who started it (or the class owner) can end it now" : "Couldn't end it"); }
  });
  const surf = $(".surface", main), shelf = $(".shelf", main);
  for (const zone of [surf, shelf]) {
    zone.addEventListener("dragover", (e) => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); surf.classList.add("dragover"); } });
    zone.addEventListener("dragleave", (e) => { if (!zone.contains(e.relatedTarget)) surf.classList.remove("dragover"); });
    zone.addEventListener("drop", (e) => { if (![...e.dataTransfer.types].includes("Files")) return; e.preventDefault(); surf.classList.remove("dragover");
      const f = [...e.dataTransfer.files].find((x) => x.type.startsWith("image/")); if (f) dropImage(f); else toast("Only pictures for now"); });
  }
  wireCursors(surf);
}
function listeningPop(btn) {
  $$(".pop").forEach((p) => p.remove());
  const r = btn.getBoundingClientRect(), L = S.session?.listening;
  const p = h(`<div class="pop open" role="dialog" style="left:${r.left}px;top:${r.bottom + 8}px">
    ${L?.on ? `<h4><span class="live-dot" style="margin:0"></span>Transcribing this lecture</h4><p>${esc(L.by?.name)} is transcribing on their Mac. The sound stays on that Mac; only the words come to this desk.</p>`
      : `<h4>${icon("transcript", "s")}No transcript yet</h4><p>Anyone in the class can transcribe a lecture from Stash on their Mac. The first time, they confirm the lecturer is OK with it. Everyone sees who is transcribing.</p>`}
    <div class="rowx">${icon("mic", "s")}<span>This browser never listens.</span></div></div>`);
  document.body.append(p);
  setTimeout(() => document.addEventListener("pointerdown", () => p.remove(), { once: true }), 0);
}
async function inviteSheet() {
  const r = await S.be.call("ch_invite", { p_class: S.cls.class_id }).catch(() => ({ status: "error" }));
  if (r.status !== "ok") return toast("Couldn't make an invite");
  const link = `${location.origin}${location.pathname.replace(/[^/]*$/, "")}desk.html?c=${encodeURIComponent(r.link_code || r.code)}${S.cfg.linkParam}`;
  const sc = h(`<div class="scrim open" role="dialog" aria-modal="true"><div class="sheet"><h4>Invite to ${esc(S.cls.name)}</h4>
    <p>Anyone with this link can join with a first name. It opens in the browser; no app needed.</p>
    <div class="preview"><code id="link">${esc(link)}</code></div>${r.code ? `<p class="sec">Or say the code out loud: <b>${esc(r.code)}</b></p>` : ""}
    <div style="display:flex;gap:var(--s-s);justify-content:flex-end"><button class="btn secondary" data-x="no">Done</button><button class="btn primary" data-x="copy">Copy link</button></div></div></div>`);
  document.body.append(sc);
  $('[data-x="no"]', sc).addEventListener("click", () => sc.remove());
  $('[data-x="copy"]', sc).addEventListener("click", async () => { try { await navigator.clipboard.writeText(link); toast("Link copied"); } catch { toast("Select the link and copy it"); } sc.remove(); });
}

let toastEl = null, toastTimer = 0;
function toast(text, undo) {
  toastEl?.remove(); clearTimeout(toastTimer);
  toastEl = h(`<div class="toast" role="status"><span>${esc(text)}</span>${undo ? `<button>${icon("undo", "s")} Undo</button>` : ""}</div>`);
  if (undo) $("button", toastEl).addEventListener("click", () => { undo(); toastEl.remove(); });
  document.body.append(toastEl); requestAnimationFrame(() => toastEl.classList.add("open"));
  toastTimer = setTimeout(() => toastEl?.classList.remove("open"), 5000);
}

// a still sphere in the corner of the bar would go here; the real desk keeps the AI off until Ask is wired (J2)
void sphere; void art;
boot();
