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
import { DeskRoom, visiblePeople, cursorName, pullSpread, followRate } from "./realtime/room.js";
import { prepareImage } from "./realtime/images.js";
import { noteParts, invitePreview } from "./realtime/notes.js";
import { createR3 } from "./r3.js";
import { createSmartBoard, lectureMapOn } from "./smart/smart-board.js";   // the lecture map: the whiteboard builds itself from the lecture (J21)
import { weeklySheet, canSendWeekly } from "./weekly-sheet.js";   // build 3: the weekly WhatsApp text for the rep
import { renderTranscriptView } from "./transcript-view.js";   // the transcript as readable paragraphs (22 Nov)
import { createAsk } from "./ask-ui.js";   // Ask Stash: the Mac's built-in AI answers, only for you (22 Nov)
import { ensureRecap } from "./smart/recap-maker.js";
import { createPractice } from "./smart/practice.js";   // "Play a practice lecture" (the Mac app's dev switch only)   // the After Class recap, made here when the lecture ends (J21)
import { pickWriter } from "./smart/ai-writer.js";
import { viewKind, openViewer, fillPdfThumbs, viewerOpen } from "./viewer.js";   // PDFs + pictures: first page on the card, a viewer (23 Nov)
import { PDFThumb } from "../hub/pdfthumb.js";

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
S.act = { dropImage: (f) => dropImage(f), dropText: (t) => dropText(t), dropFiles: (fs, at) => dropFiles(fs, at), toast: (t) => toast(t) };   // + the Mac app (realtime/mac-bridge.js)
// The round-3 desk (classhub/DECISIONS.md J13–J20) is the default since 22 Nov; ?design=old keeps the earlier desk for a while.
// The lecture map is the class whiteboard (J21, on by default since 23 Nov). Off switch: ?board=plain, or the Mac's
// `classhub.lectureMap` = false (DESK_CONFIG.lectureMap). It sits on the r3 whiteboard, so ?board=smart forces r3.
const smartOn = lectureMapOn({ params, config: globalThis.DESK_CONFIG });
const r3 = params.get("design") !== "old" || params.get("board") === "smart" ? createR3({ S, h, $, $$, esc, icon, stamp, tintOf, initial, toast, sphere,
  pic: (it) => pic(it), fillImages: (el) => fillImages(el), dragToBoard: (e, el, d) => dragToBoard(e, el, d), dropImage: (f) => dropImage(f),
  recapWin: () => recapWin(), inviteSheet: () => inviteSheet(), openDesk: () => openDesk(), deskMoved: () => canvasChanged("camera"),
  practiceOn: () => !!S.practice?.on(), practiceItems: () => S.practice?.menuItems() || [] }) : null;
if (r3) document.documentElement.dataset.design = "r3";
// Ask Stash (J2, J11, J12): inside the Mac app its built-in AI answers on this Mac; on the web the bar says where it works
S.askUI = createAsk({ S, h, $, esc, icon, toast, sphere, stamp, bounds: () => r3?.bounds() });
const smart = S.smart = smartOn && r3 ? createSmartBoard({ S, h, $, $$, esc, icon, stamp, toast, sphere, pic: (it) => pic(it), fillImages: (el) => fillImages(el), resheet: (o) => r3.sheet(o) }) : null;
// a practice lecture (smart/practice.js): only in the Mac app with `classhub.practiceLecture` on, for the class owner.
// Its made-up classmates' drops are on this screen only: added to the class's drops here, never sent anywhere.
const practice = S.practice = r3 ? createPractice({ S, h, $, esc, icon, toast }) : null;
const withPractice = (list) => { const x = practice?.extra().drops || []; return x.length || list.some((d) => d.practice) ? [...list.filter((d) => !d.practice), ...x] : list; };
Object.assign(S.act, {
  openLecture: async (s) => { S.past = null; S.session = s; await S.be.call("ch_live_join", { p_session: s.session_id }).catch(() => {}); await openDesk(); },
  openCourse: async () => { S.past = null; const { live } = await S.be.call("ch_live_now").catch(() => ({ live: [] })); S.session = live.find((l) => l.class_id === S.cls?.class_id)?.session || null; await openDesk(); },
  // a practice that ended: stay on it (its map, the recap being made, Ask), like a lecture you look back at
  lectureOver: async (s) => { S.session = null; S.past = s; await openDesk(); afterLecture(s); },
  refreshDrops: () => { S.drops = withPractice(S.drops); renderShelf(); smart?.update(); practice?.paint(); },
});

// ── boot ─────────────────────────────────────────────────────────────────────────────────────────────────────
async function boot() {
  S.cfg = resolveConfig(location, params);
  app.replaceChildren(h(`<div class="boot">${MARK}<span>Opening…</span></div>`));
  try { S.be = await createBackend(S.cfg); }
  catch (e) { return fatal(S.cfg.backend === "live" ? "The class server isn't switched on yet." : "Couldn't reach the class server.", e); }
  document.documentElement.dataset.backend = S.be.kind;
  // Any answer "members only" while a class is open = you were removed: leave its live channel at once (review R4)
  const raw = S.be.call;
  S.be.call = (name, args) => raw(name, args).catch((e) => { S.room?.check(e); throw e; });
  if (smart && S.be.kind === "mock" && params.has("demo") && !location.hash) await smart.demoClass();   // the smart board prototype's one-link demo
  route();
}
addEventListener("hashchange", () => route());
// Each route() is one visit; an open that's still loading when you've gone elsewhere stops at its next step (found
// 22 Nov in the Mac app: going back to Classes mid-load left half a desk running — "S.cv is null" errors).
let visit = 0;
function route() {
  visit++;
  const code = params.get("c"), m = location.hash.match(/class=([0-9a-f-]{36})/i);
  if (code && !S.joined) return joinPage(code);
  if (m) return openClass(m[1]);
  return classesPage();
}
function fatal(text, e) {
  console.error(e);
  // no inline onclick: the desk's content security policy (the Mac app) runs only the desk's own script files
  const box = h(`<div class="boot err">${MARK}<b>${esc(text)}</b><small>${esc(e?.message || "")}</small><button class="btn secondary" type="button">Try again</button></div>`);
  $("button", box)?.addEventListener("click", () => location.reload());
  app.replaceChildren(box);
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
// one route per open: setting a new hash already routes (hashchange); calling route() too opened the class twice at once, and
// the second open's leaveClass() pulled the board out from under the first (S.cv null errors, found 22 Nov in the Mac app)
const go = (classId) => { const to = `class=${classId}`; if (location.hash.slice(1) === to) route(); else location.hash = to; };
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
  const myVisit = visit;
  let cls;
  try { cls = await S.be.call("ch_class", { p_class: classId }); }
  catch (e) { if (myVisit !== visit) return; location.hash = ""; return toast("You're not in that class"); }
  if (myVisit !== visit) return;
  S.cls = cls; S.me = { user_id: S.be.uid, name: cls.my_name, tint: tintOf(S.be.uid) };
  const { live } = await S.be.call("ch_live_now");
  if (myVisit !== visit) return;
  S.session = live.find((l) => l.class_id === classId)?.session || null;
  // The class's members-only desk topic (its key changes when someone is removed), big-room rules: realtime/room.js
  S.room = S.ch = new DeskRoom({ be: S.be, classId,
    onRoom: () => { S.here = seen(S.rawHere); renderFaces(); follow(S.following); },
    onHere: (r) => { S.hereInfo = r; renderFaces(); presenter(r); },
    onRemoved: () => { leaveClass(); location.hash = ""; route(); toast("You're no longer in this class"); } });
  S.ch.onStatus((s) => { const c = $("#conn"); if (c) { c.dataset.s = s; c.title = s === "SUBSCRIBED" ? "Live" : S.room?.big ? "Catching up every few seconds…" : "Reconnecting…"; } });
  S.ch.onPresence((list) => { S.rawHere = list; S.here = seen(list); renderFaces(); refreshMembers(); for (const [u, p] of S.peers) if (!S.here.some((x) => x.u === u)) { p.hide(); S.peers.delete(u); } });
  S.ch.onBroadcast("cursor", onCursor); S.ch.onBroadcast("drag", onDrag);
  S.ch.track({ u: S.be.uid, n: S.me.name, t: S.me.tint[0], d: "desk" });   // not sent in a big room or while you hide someone
  const room = S.room;
  if (!(await room.start()) || myVisit !== visit || S.room !== room) return;
  await openDesk();
}
// who to show: real members by their own key, never you, never someone you hid (names from the class list)
const seen = (list) => visiblePeople(list || [], { me: S.be.uid, members: S.cls?.members, hidden: S.room?.hidden });
let membersT = 0;
function refreshMembers() {
  if (!S.cls || (S.rawHere || []).every((p) => !p.u || S.cls.members.some((m) => m.user_id === p.u))) return;
  clearTimeout(membersT); membersT = setTimeout(async () => { const c = await S.be.call("ch_class", { p_class: S.cls.class_id }).catch(() => null);
    if (c) { S.cls = c; S.here = seen(S.rawHere); renderFaces(); const p = $(".course-head p"); if (p) p.textContent = `${c.member_count} ${c.member_count === 1 ? "person" : "people"} · you are ${S.me.name}`; renderPeople(); renderShelf(); } }, 300);
}
function leaveClass() {
  S.sync?.stop(); S.ch?.leave(); S.followCh?.leave(); S.presenterCh?.leave();
  S.sync = S.ch = S.room = S.bs = S.cv = S.followCh = S.presenterCh = S.hereInfo = null; S.following = null; S.rawHere = []; S.here = [];
  S.peers.clear(); S.drops = []; S.lines = []; S.recap = null; S.recapFor = null;
}

async function openDesk() {
  S.sync?.stop();
  const live = S.session && S.session.state === "live";
  // a lecture that ended: its After class view (also while another lecture is live: you picked it in the sidebar or zoomed into it)
  const sid = S.past?.session_id || (live ? S.session.session_id : null);
  const main = r3 ? r3.deskMain() : h(`<div class="deskwrap"><header class="deskbar"></header>
    <div class="surface" aria-label="The class board: pan and zoom, everyone sees the same board"></div>
    <section class="shelf" aria-label="Live drops"></section></div>`);
  if (r3) r3.shell(main); else shell(S.cls.name, courseSide(), main);
  smart?.prepare(S.cls.class_id);
  const surf = $(".surface", main);
  S.cv = createCanvas(surf, { render: renderObj, onChange: canvasChanged, onSelect: () => {}, onAsk: (list) => S.askUI.about(list), me: S.me.name,
    ...(r3 ? { bounds: () => r3.bounds(), onPinchOut: () => r3.setZoom(1) } : {}) });
  S.sync = new DeskSync({ call: S.be.call, channel: S.ch, classId: S.cls.class_id, sessionId: sid,
    // a big room spreads its pulls over the server's notice gap, so one change isn't 300 pulls in the same millisecond
    spread: () => pullSpread(S.room?.big ? S.room.people : S.here.length, S.room?.info?.gap_ms),
    onLoad: (v) => loadView(v), onChanges: (c) => changes(c),
    onSession: () => refreshSession() });
  if (!S.room) return;   // the class was left while this desk was being built
  const sync = S.sync;
  S.room.attach(sync, sid);   // big room: the heartbeat ("N here", the trailing change, polling while the channel is down)
  await sync.start();
  if (S.sync !== sync) return;   // left (or another lecture opened) while it loaded
  wireDesk(main);
  if (r3) { r3.wire(main.parentElement); r3.loadSessions(); }
  renderBar(); renderShelf(); lectures();
}
// the course's lectures (sidebar): the live one, then past ones → their After class view
async function lectures() {
  const el = $("#lectures"); if (!el) return;
  const r = await S.be.call("ch_live_sessions", { p_class: S.cls.class_id, p_limit: 20 }).catch(() => ({ sessions: [] }));
  const cur = S.sync?.sessionId;
  if (!r.sessions.length) return el.replaceChildren(h(`<p class="lessons-empty">No lectures yet. Press <b>Start lecture</b> at the top when class begins: each lecture keeps its drops, transcript and recap here.</p>`));
  el.replaceChildren(...r.sessions.map((x) => { const b = h(`<button class="lesson ${x.session_id === cur ? "on" : ""}" ${x.session_id === cur ? 'aria-current="true"' : ""}><b>${esc(x.title || "Lecture")}</b>
    <small>${new Date(x.started_at).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} · ${x.drop_count} drops${x.segment_count ? ` · ${x.segment_count} lines` : ""}</small>
    <span class="state">${x.state === "live" ? '<span class="live-dot"></span><span class="live-word">Live</span>' : x.has_recap ? "Recap" : "Ended"}</span></button>`);
    b.addEventListener("click", () => { S.past = x.state === "live" ? null : x; if (x.state === "live") S.session = x; openDesk(); }); return b; }));
  if (!r.sessions.length) el.append(h(`<p class="empty" style="margin:var(--s-xs) var(--s-s)">No lectures yet.</p>`));
}
async function refreshSession() {
  const { live } = await S.be.call("ch_live_now"); const s = live.find((l) => l.class_id === S.cls.class_id)?.session || null;
  if (S.past) {   // looking back at an ended lecture: stay there, just say when one starts ("Course desk" goes to it)
    const was = S.session?.state === "live" ? S.session.session_id : null; S.session = s;
    if (s && s.session_id !== was) toast(`${s.started_by?.name || "Someone"} started a lecture`);
    return;
  }
  if ((s?.session_id || null) !== (S.sync?.sessionId || null)) { const was = S.sync?.view?.session || S.session; S.session = s;
    if (s) toast(`${s.started_by?.name || "Someone"} started a lecture`); else lectureEnded(false, was); await openDesk(); }
}

function loadView(v) {
  if (!S.cv) return;   // the desk was left before its first load arrived
  noteMine(v.session);
  if (!S.past) S.session = v.session || S.session;   // looking back at an ended lecture keeps the live one in S.session
  S.drops = withPractice([...v.drops.values()]); S.lines = [...v.segments.values()];
  S.bs = new BoardSync({ call: S.be.call, boardId: v.boardId, hint: (t) => S.cv.hint(t), busy: (id) => (S.cv.C.drag?.moving && S.cv.C.sel.has(id)) || S.cv.C.editing?.id === id,
    onApply: (c) => applyBoard(c) });
  const board = S.bs.load(v.board).map((o) => S.bs.local(o));
  S.cv.load([...board, ...mine()], null);
  const cam = loadLocal("cam") || { x: 72, y: 0, z: 1 }; Object.assign(S.cv.C.cam, cam); S.cv.applyCam();
  if (r3) { r3.sheet(); if (!loadLocal("cam")) r3.home(0); }
  S.ready = true;
  renderBar(); renderShelf(); renderTranscript(); smart?.ready(); practice?.paint();
}
function changes(c) {
  noteMine(c.session);
  if (c.session && S.past) renderBar();   // the ended lecture you're looking back at (the live one stays in S.session)
  else if (c.session) { const ended = S.session?.state === "live" && c.session.state === "ended"; S.session = c.session; renderBar(); if (ended) lectureEnded(false, c.session); }
  if (c.drops.length || c.segments.length) { clearTimeout(S.lecT); S.lecT = setTimeout(lectures, 1500); }
  if (c.drops.length) { S.drops = withPractice(S.sync.drops()); S.pending = S.pending.filter((p) => !S.drops.some((d) => d.item.item_id === p.item_id)); renderShelf(); }
  if (c.segments.length) { S.lines = S.sync.transcript(); renderTranscript(); }
  if (c.board.length) S.bs.apply(c.board);
  if (c.recap) { renderBar(); if (S.cv.get("w-recap")) recapWin(); S.recapFor = null; renderTranscript(); }   // a new recap: its summary on top of the transcript
  if (c.session || c.drops.length || c.segments.length) smart?.update();
  if (c.session) practice?.paint();
}
function applyBoard({ upsert, remove }) {
  const C = S.cv.C;
  for (const id of remove) C.objs = C.objs.filter((o) => o.id !== id && !(o.type === "conn" && (o.from === id || o.to === id)));
  for (const o of upsert) { const i = C.objs.findIndex((x) => x.id === o.id); if (i >= 0) C.objs[i] = { ...C.objs[i], ...o }; else C.objs.push(o); }
  S.cv.drawAll(); r3?.sheet(); smart?.update();
  for (const o of upsert) if (o._lastBy === "person" && o._last && o._last !== S.me.name) flashPeer(o.id);
}
function flashPeer(id) { const el = S.cv.el(id); if (!el) return; el.classList.remove("remote"); void el.offsetWidth; el.classList.add("remote"); }

// your arrangement: windows (synced to you, ch_desk_layout_save), icons, "Only you" notes and the camera (this browser)
const LK = () => `classhub-desk-real:${S.cls.class_id}:${S.be.uid}`;
const loadLocal = (k) => { try { return JSON.parse(localStorage.getItem(`${LK()}:${k}`) || "null"); } catch { return null; } };
const saveLocal = (k, v) => { try { localStorage.setItem(`${LK()}:${k}`, JSON.stringify(v)); } catch {} };
function mine() {
  if (r3) return r3.mine(loadLocal);
  // first visit: the transcript at the right of your view, the board free in the middle (camera starts at 100%)
  const r = $(".surface")?.getBoundingClientRect() || { width: 1200, height: 700 };
  const wins = loadLocal("wins") || [{ id: "w-transcript", type: "win", win: "transcript", x: Math.max(420, Math.round(r.width - 420 - 96)), y: 16, w: 380, h: Math.max(280, Math.min(460, Math.round(r.height - 40))), z: 1 }];
  return [...wins, ...(loadLocal("private") || [])];
}
let layoutT = 0;
function canvasChanged(label) {
  const C = S.cv?.C; if (!C) return;   // a left desk's canvas finishing a camera move after you went back to Classes
  saveLocal("cam", C.cam);
  saveLocal("wins", C.objs.filter((o) => o.type === "win"));
  saveLocal("private", C.objs.filter((o) => o.scope === "me" && o.type !== "win" && o.type !== "icon"));
  if (r3) { saveLocal("icons", C.objs.filter((o) => o.type === "icon")); r3.sheet(); }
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
  if (r3) { r3.bar(); renderFaces(); renderPeople(); return; }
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
    ${canSendWeekly(S.cls) ? `<button class="btn secondary" data-act="weekly" title="What the class missed, to paste into the course WhatsApp">${icon("chat", "s")}This week</button>` : ""}
    <button class="btn secondary" data-act="invite">${icon("people", "s")}Invite</button>
    ${live ? `<button class="btn secondary" data-act="end">End lecture</button>` : after ? `<button class="btn secondary" data-act="course">Course desk</button>` : `<button class="btn primary" data-act="start">Start lecture</button>`}
  </div>`));
  renderFaces(); renderPeople();
}
function renderFaces() {
  const f = $("#faces"); if (!f) return;
  if (S.room?.big) {
    // big room: no Presence. The server counts who's here and names only owners/helpers (never someone you hid);
    // click one to follow their pointer.
    const hid = S.room.hidden, faces = (S.hereInfo?.faces || []).filter((p) => !hid.has(p.user_id));
    const n = S.hereInfo?.here;
    f.innerHTML = faces.slice(0, 4).map((p) => `<button class="av ${tintOf(p.user_id)[1]} ${S.following === p.user_id ? "following" : ""}" data-follow="${esc(p.user_id)}"
      title="${esc(p.name)}${S.following === p.user_id ? " · following their pointer" : " · follow their pointer"}" aria-pressed="${S.following === p.user_id}">${esc(initial(p.name))}</button>`).join("") +
      `<span class="more" data-here="${n ?? ""}">${n == null ? `${S.room.people} in class` : `${n} here`}</span>`;
    $$("[data-follow]", f).forEach((b) => b.addEventListener("click", () => follow(S.following === b.dataset.follow ? null : b.dataset.follow, true)));
    return renderPeople();
  }
  const list = [{ u: S.be.uid, n: S.me.name }, ...S.here];
  f.innerHTML = list.slice(0, 5).map((p) => `<span class="av ${tintOf(p.u)[1]}" title="${esc(p.n)}">${esc(initial(p.n))}</span>`).join("") +
    `<span class="more" data-here="${list.length}">${list.length} here</span>`;
  const side = $("#r3-here"); if (side) side.textContent = `${list.length} here`;
  renderPeople();
}
// Big room: follow an owner's/helper's pointer on their own sub-topic (only they send there, only while followed).
async function follow(pid, ask = false) {
  if (!S.room?.big || !S.sync?.sessionId) return;
  S.followCh?.leave(); S.followCh = null;
  if (ask) { const r = await S.be.call("ch_desk_follow", { p_session: S.sync.sessionId, p_person: pid }).catch(() => null); if (r?.status !== "ok") return toast("Couldn't follow"); }
  S.following = pid || null;
  if (S.following && S.room.topic && !S.room.hidden.has(S.following)) {
    S.followCh = S.be.joinTopic(`${S.room.topic}:u:${S.following}`, { presence: false });
    S.followCh.onBroadcast("cursor", (p) => p?.u === S.following && onCursor(p));
  }
  renderFaces();
}
// …and the other side: an owner/helper with followers sends their pointer there (rate set by how many are here).
function presenter(r) {
  const want = S.room?.big && !S.room.quiet && r.followers > 0 && S.room.topic;
  if (!want) { S.presenterCh?.leave(); S.presenterCh = null; return; }
  const topic = `${S.room.topic}:u:${S.be.uid}`;
  if (S.presenterCh?.topic !== topic) { S.presenterCh?.leave(); S.presenterCh = S.be.joinTopic(topic, { presence: false }); }
}

// ── windows on the desk (yours) and board pins ──────────────────────────────────────────────────────────────
function renderObj(o) {
  if (o.type === "win") return makeWin(o.win);
  if (o.type === "icon" && r3) return r3.iconEl(o);
  if (o.type === "pin") return pinEl(o);
  return h(`<div></div>`);
}
async function recapWin() {
  if (!S.sync?.sessionId) return;
  const r = await S.be.call("ch_live_recap", { p_session: S.sync.sessionId }).catch(() => null);
  S.recap = r?.recap?.recap || null;
  renderTranscript();   // its summary on top of the transcript too
  // beside the whiteboard (r3), never on top of the lecture map
  const at = r3?.winSpot?.("recap") || { x: 24, y: 16 };
  if (!S.cv.get("w-recap")) { const o = { id: "w-recap", type: "win", win: "recap", x: at.x, y: at.y, w: 380, h: 420, z: 9 }; S.cv.add(o, false); S.cv.fitTo?.([o], { maxZ: 1, pad: 80, ms: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 420 }); }
  else S.cv.draw(S.cv.get("w-recap"));
  renderRecap();
}
function renderRecap(body = $('[data-win="recap"] .win-body')) {
  if (!body) return;
  const r = S.recap;
  body.replaceChildren(h(r ? `<div class="recap"><h4 dir="auto">${esc(r.headline || "")}</h4><p class="lead" dir="auto">${esc(r.summary || "")}</p>
    ${(r.chapters || []).map((c) => `<div class="point"><span dir="auto">${esc(c.title)}</span><button class="stamp" data-at="${c.t_ms | 0}">${icon("play", "xs")}${stamp(c.t_ms)}</button></div>`).join("")}
    <div class="made">Made from the transcript${r.made_by === "extractive" ? " (no AI)" : ""}</div></div>`
    : S.lines.length && (S.sync?.view?.session || S.session)?.state !== "live"
      ? `<div class="recap"><p class="lead">No recap yet.</p><p class="sec">It's made from the transcript after the lecture, and everyone sees the same one.</p><button class="btn primary" data-make-recap>${icon("note", "s")}Make the recap</button></div>`
      : `<div class="recap"><p class="lead">No recap yet.</p><p class="sec">It's made after the lecture from the transcript, and everyone sees the same one. To get one: start transcribing in Stash on your Mac during the lecture.</p></div>`));
  for (const b of body.querySelectorAll(".stamp")) b.addEventListener("click", () => jumpTo(+b.dataset.at));
  body.querySelector("[data-make-recap]")?.addEventListener("click", (e) => { e.currentTarget.disabled = true; makeRecap(S.sync.sessionId, { force: true }); });
}
function jumpTo(ms) {
  if (!S.cv.get("w-transcript")) { const at = r3?.winSpot?.("transcript") || { x: 440, y: 16 }; S.cv.add({ id: "w-transcript", type: "win", win: "transcript", x: at.x, y: at.y, w: 380, h: 420, z: 10 }, false); }
  const tx = $('[data-win="transcript"] .tx'); if (!tx) return;
  const lines = [...tx.querySelectorAll(".tv-p")]; let best = null;
  for (const l of lines) if (+l.dataset.at <= ms + 500) best = l;
  lines.forEach((l) => l.classList.toggle("chosen", l === best));
  if (best) tx.scrollTo({ top: best.offsetTop - 40, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
function makeWin(id) {
  const title = { transcript: "Transcript", info: "Course info", recap: "Lecture recap", people: "People", requests: "Requests" }[id] || id;
  const el = h(`<section class="win" data-win="${id}" aria-label="${esc(title)}"><div class="win-bar">${icon(id === "transcript" ? "transcript" : "info", "s")}<span class="t">${esc(title)}</span>
    <span class="scope">${icon("people", "xs")}Class</span><span class="sp"></span><button class="iconbtn x" aria-label="Close this window" title="Close this window">${icon("close", "s")}</button></div><div class="win-body"></div></section>`);
  $(".x", el).addEventListener("click", (e) => { e.stopPropagation(); const b = S.cv.begin(); S.cv.remove("w-" + id); S.cv.commit(b, "Close window"); });
  if (id === "transcript") requestAnimationFrame(() => renderTranscript($(".win-body", el)));
  if (id === "recap") requestAnimationFrame(() => renderRecap($(".win-body", el)));
  if (r3) requestAnimationFrame(() => r3.fillWin(id, $(".win-body", el)));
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
    if (it.src && /^data:image\//.test(it.src)) return `<img alt="${esc(it.title)}" src="${esc(it.src)}">`;   // a practice classmate's photo (made on this Mac, never uploaded)
    return it.ready === false ? `<div class="pending-pic">${icon("photo", "l")}</div>` : `<img alt="${esc(it.title)}" data-path="${esc(path || "")}" data-full="${esc(it.file?.path || "")}">`;
  }
  if (viewKind(it) === "pdf") {   // its first page: the thumbnail saved with it, else drawn here from the file (fillImages)
    const name = `<span class="pdf-name"><span class="fx">PDF</span><b dir="auto">${esc(it.title || it.file?.name || "PDF")}</b></span>`;
    return it.file?.thumb_path ? `<div class="pic pdfp" data-view><img alt="" data-path="${esc(it.file.thumb_path)}">${name}</div>`
      : `<div class="pic pdfp" data-view data-pdf="${esc(it.file.path)}">${name}</div>`;
  }
  if (it.kind === "file") return `<div class="pic filep"><span class="fx">${esc(fileExt(it))}</span><b dir="auto">${esc(it.title || it.file?.name || "File")}</b>${it.file?.size ? `<span class="sz tab">${esc(fileSize(it.file.size))}</span>` : ""}</div>`;
  if (it.kind === "link") return `<div class="pic linkp"><span class="host">${icon("link", "xs")}${esc(host(it.url))}</span><b dir="auto">${esc(it.title || it.url)}</b></div>`;
  return `<div class="pic note" dir="auto">${it.title ? `<b>${esc(it.title)}</b><br>` : ""}${esc(it.body || "")}</div>`;
}
const host = (u) => { try { return new URL(u).host; } catch { return ""; } };
const fileExt = (it) => ((it.title || it.file?.path || "").match(/\.([a-z0-9]{1,5})$/i)?.[1] || "File").toUpperCase();
const fileSize = (n) => n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`;
async function fillImages(root) {
  if (root) fillPdfThumbs(root, (p) => S.be.fileUrl(p));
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
  const live = S.session?.state === "live", L = S.session?.listening, n = S.lines.length;
  // the recap's chapters become headings in the transcript (fetched once per lecture, when it has one)
  if (S.sync?.view?.hasRecap && S.sync.sessionId && S.recapFor !== S.sync.sessionId) { const sid = S.recapFor = S.sync.sessionId;
    S.be.call("ch_live_recap", { p_session: sid }).then((r) => { if (S.sync?.sessionId === sid) { S.recap = r?.recap?.recap || null; renderTranscript(); } }, () => {}); }
  const mins = n ? Math.max(1, Math.round((Math.max(...S.lines.map((l) => l.end_ms ?? l.t_ms)) - Math.min(...S.lines.map((l) => l.t_ms))) / 60e3)) : 0;
  renderTranscriptView(body, {
    lines: S.lines, live: live && !!L?.on, chapters: S.recap?.chapters, recap: S.recap, drops: S.drops, stamp, icon, pic, toast,
    header: L?.on ? `<span class="rec"></span>Live from ${esc(L.by?.name || "a classmate")}'s Mac · text only` : n ? `${icon("check", "xs")}${mins} min transcript` : "No transcript yet",
    empty: S.sync?.sessionId ? "No one is transcribing yet. To start: open this class in Stash on your Mac and press Start transcribing. The sound never leaves that Mac; only the words come here, for everyone." : "Start a lecture to see its transcript here.",
    // a paragraph chosen: the drops shared at that moment light up on the shelf
    onMoment: (from, to) => {
      for (const c of $$("[data-drop]:not(.tv-drop)")) { const d = S.drops.find((x) => String(x.drop_id) === c.dataset.drop);
        c.classList.toggle("tv-lit", from != null && !!d && d.t_ms >= from - 2000 && d.t_ms <= to + 2000); }
      $(".tv-lit")?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    },
    onDrop: (id) => { const c = $(`[data-drop="${CSS.escape(id)}"]:not(.tv-drop)`); if (!c) return;
      c.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" }); c.classList.add("tv-lit"); setTimeout(() => c.classList.remove("tv-lit"), 1600); },
    quote: (text, at) => {
      const r = ($(".surface") || document.body).getBoundingClientRect(), p = S.cv.toWorld(r.left + r.width / 2, r.top + r.height / 2);
      S.cv.add({ id: crypto.randomUUID(), type: "sticky", x: Math.round(p.x - 110), y: Math.round(p.y - 80), w: 220, h: 160,
        text: `“${text.length > 280 ? text.slice(0, 279) + "…" : text}” · ${stamp(at)}`, fill: "sky", scope: "class", by: S.me.name }, "Quote on the whiteboard");
      toast("Quoted on the whiteboard");
    },
    ask: (text) => S.askUI.ask("Explain this simply", { focus: text }),
  });
}

// ── Live drops: the lecture's clock, newest at the right ─────────────────────────────────────────────────────
function renderShelf() {
  const shelf = $(".shelf"); if (!shelf) return;
  if (r3) return r3.shelf();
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
const MAX_FILE = 50 * 1024 * 1024;   // the server's limit per file (space_materials.file_size)
const isPicture = (f) => /^image\//.test(f.type || "") && f.type !== "image/svg+xml";
const SHARE_ERR = { too_big: "That file is too big (50 MB at most)", bad_type: "That kind of file can't be shared (programs and scripts are blocked)", slow_down: "Slow down a little",
  ended: "The lecture has ended", quota: "You've shared a lot today: try again tomorrow", class_full: "The class is out of space", not_allowed: "Only teachers can add here" };
// One file to the class: a picture is redrawn first (no EXIF, resized, a thumbnail); any other file goes as it is.
// live → a Live drop on the lecture's timeline; otherwise → a class item (ch_add_item). Upload, then "ready".
async function sendFile(file, live) {
  let blob = file, thumb = null, type = file.type || "application/octet-stream", name = file.name || "File";
  const pictured = isPicture(file);
  if (pictured) { const img = await prepareImage(file); blob = img.blob; thumb = img.thumb; type = img.type; name = img.name; }
  else if (type === "application/pdf" || /\.pdf$/i.test(name)) { type = "application/pdf"; thumb = await PDFThumb.make(file).catch(() => null); }   // its first page, for every card
  if (blob.size > MAX_FILE) throw Object.assign(new Error("too big"), { code: "too_big" });
  const args = { p_client_id: uuid(), p_kind: pictured ? "screenshot" : "file", p_title: name, p_file_name: name, p_file_size: blob.size, p_file_type: type, p_source: "web", p_has_thumb: !!thumb };
  const r = live ? await S.be.call("ch_live_drop", { p_session: S.sync.sessionId, p_scope: "class", ...args }) : await S.be.call("ch_add_item", { p_class: S.cls.class_id, ...args });
  if (r.status !== "ok" && r.status !== "duplicate") throw Object.assign(new Error(r.status), { code: r.status });
  const item = live ? r.drop.item : r.item;
  return { item, upload: async () => {
    await S.be.upload(r.upload_path, blob, type);
    if (thumb && item.file?.thumb_path) await S.be.upload(item.file.thumb_path, thumb, "image/jpeg").catch(() => {});
    const ok = await S.be.call("ch_item_ready", { p_item: item.item_id });
    if (ok.status !== "ok") throw Object.assign(new Error(ok.status), { code: ok.status });
    return ok.item || { ...item, ready: true };
  } };
}
const isLive = () => !!(S.sync?.sessionId && (S.sync?.view?.session || S.session)?.state === "live");
async function dropImage(file) { return dropFile(file); }
// during a lecture: a Live drop (the Shelf shows it "Sending…" until it's ready); ⌘Z takes it back
async function dropFile(file) {
  if (!S.sync?.sessionId) return toast("Start a lecture first — drops sit on its timeline");
  const pend = { id: uuid(), state: "Sending…", url: isPicture(file) ? URL.createObjectURL(file) : null, item_id: null }; S.pending.push(pend); renderShelf();
  try {
    const x = await sendFile(file, true);
    pend.item_id = x.item.item_id;
    await x.upload();
    const take = async () => { await S.be.call("ch_delete_item", { p_item: pend.item_id }); S.sync.pull(); };
    S.cv?.pushUndo(`Share ${x.item.title || "it"}`, take);
    toast(`Shared with ${S.cls.name}`, take);
    return true;
  } catch (e) {
    S.pending = S.pending.filter((p) => p !== pend); renderShelf();
    if (e.code === "ended") { lectureEnded(true); return false; }
    toast(SHARE_ERR[e.code] || `Couldn't share ${file.name || "that file"}`); return false;
  }
}
// between lectures: the file becomes the class's, pinned on the whiteboard where you let go (⌘Z takes the pin off)
async function boardFile(file, at) {
  try {
    const x = await sendFile(file, false);
    const item = await x.upload();
    const big = isPicture(file), w = big ? 220 : 170, hh = big ? 160 : 120;
    S.cv.add({ id: uuid(), type: "pin", item, drop_id: null, x: Math.round(at.x - w / 2), y: Math.round(at.y - hh / 2), w, h: hh, scope: "class", by: S.me.name }, "Put on the board");
    return true;
  } catch (e) { toast(SHARE_ERR[e.code] || `Couldn't share ${file.name || "that file"}`); return false; }
}
// Files dropped from the Finder / desktop (or handed over by the Mac app): up to 10 at once. `at` = where you let go.
// Where they go (bug 23 Nov: a drop on the Live drops strip became a whiteboard pin):
//   while a lecture is live → Live drops on the lecture's timeline, wherever you let go (22 Nov list, item 6)
//   the Live drops strip, no lecture live → says so (Start), never the whiteboard
//   between lectures, anywhere else → pinned on the class whiteboard where you let go
let dragDepth = 0;
function dragReset() { dragDepth = 0; $$(".dragover").forEach((el) => el.classList.toggle("dragover", false)); }
/** "strip" | "board" | null for the element under a drag or drop. */
const dropTargetOf = (el) => el?.closest?.(".shelf") ? "strip" : el?.closest?.(".surface") ? "board" : null;
const zoomedOut = () => !!(r3 && $(".r3-stage")?.dataset.zoom && $(".r3-stage").dataset.zoom !== "0");
const dropWhere = (at) => at ? dropTargetOf(document.elementFromPoint(at.x, at.y)) : null;
async function dropFiles(list, at, target = dropWhere(at)) {
  dragReset();
  if (!S.cv) return;
  const files = [...(list || [])].filter((f) => f && f.size > 0).slice(0, 10);
  if (!files.length) return toast("Nothing to share there (folders and empty files can't be shared)");
  const live = isLive();
  if (target === "strip" && !live) {
    return S.sync?.sessionId ? toast("This lecture has ended — Live drops go on a live lecture")
      : toast("Start a lecture first — Live drops sit on its timeline", null, { label: "Start", run: startLecture });
  }
  const toLive = live;
  const surf = $(".surface").getBoundingClientRect();
  const c = target === "board" && !zoomedOut() ? at : { x: surf.left + surf.width / 2, y: surf.top + surf.height / 2 };
  let n = 0;
  for (const [i, f] of files.entries()) {
    const p = S.cv.toWorld(c.x, c.y);
    if (await (toLive ? dropFile(f) : boardFile(f, { x: p.x + i * 28, y: p.y + i * 28 }))) n++;
  }
  if (!toLive && n) { r3?.setZoom?.(0); toast(n === 1 ? "On the class whiteboard" : `${n} on the class whiteboard`); }
  else if (toLive && n > 1) toast(`Shared ${n} with ${S.cls.name}`);
}
async function dropText(text) {
  if (!S.sync?.sessionId) return toast("Start a lecture first");
  const isUrl = /^https?:\/\/\S+$/i.test(text.trim());
  const r = await S.be.call("ch_live_drop", { p_session: S.sync.sessionId, p_scope: "class", p_client_id: uuid(), p_kind: isUrl ? "link" : "note",
    ...noteParts(text), p_source: "web" }).catch(() => ({ status: "error" }));
  if (r.status === "ok") toast(`Shared with ${S.cls.name}`, async () => { await S.be.call("ch_delete_item", { p_item: r.drop.item.item_id }); S.sync.pull(); });
  else if (r.status === "ended") lectureEnded(true);
  else toast("Couldn't share that");
}
document.addEventListener("paste", (e) => {
  if (!S.cv || e.target.closest?.("input, textarea, [contenteditable=true]")) return;
  const fs = [...(e.clipboardData?.files || [])];
  if (fs.length) { e.preventDefault(); return dropFiles(fs, null); }
  if (S.cv.hasClip()) { e.preventDefault(); return S.cv.pasteClip(); }
  const t = e.clipboardData?.getData("text/plain"); if (t?.trim()) { e.preventDefault(); dropText(t); }
});

// ── classmates' cursors (broadcast, never stored) ────────────────────────────────────────────────────────────
function onCursor(p) {
  if (!S.cv || !p?.u || p.u === S.be.uid) return;
  let peer = S.peers.get(p.u);
  if (p.gone) { peer?.hide(); unpreview(p.u); return; }
  // the name comes from the class list, never the packet; unknown people and people you hid are not drawn
  const name = cursorName(p, { me: S.be.uid, members: S.cls?.members, hidden: S.room?.hidden }); if (!name) return;
  if (!peer) { peer = S.cv.peer(p.u, name, ["coral", "sky", "butter"].includes(p.t) ? p.t : "sky"); S.peers.set(p.u, peer); peer.at(p.x, p.y); }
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
  if (!S.cv || !p?.u || p.u === S.be.uid || !Array.isArray(p.objs) || !cursorName(p, { me: S.be.uid, members: S.cls?.members, hidden: S.room?.hidden })) return;
  for (const g of p.objs.slice(0, 50)) {
    const id = S.bs?.localOf(g.id); const o = id && S.cv.get(id); if (!o || S.cv.C.sel.has(id)) continue;
    const f = { x: g.x | 0, y: g.y | 0 }; S.cv.move(id, f, false);
    const sh = S.bs.shadow.get(id); if (sh) S.bs.shadow.set(id, { ...sh, ...f });   // a preview, not a change of yours
    if (!previews.has(p.u)) previews.set(p.u, new Set()); previews.get(p.u).add(id);
  }
}
function wireCursors(surf) {
  // small room: cursorRate (0 above 20 here). Big room: only an owner/helper someone follows, on their sub-topic.
  // While you hide anyone, nothing is sent (DeskRoom.quiet).
  const big = () => !!S.room?.big;
  const on = () => !S.room?.quiet && (big() ? !!S.presenterCh : cursorRate(1 + S.here.length) > 0);
  const rate = () => 1000 / ((big() ? followRate(S.hereInfo?.here || S.room.people) : cursorRate(1 + S.here.length)) || 1);
  const out = (ev, x) => on() && (big() ? (ev === "cursor" && S.presenterCh?.send(ev, x)) : S.ch?.send(ev, x));
  let sendCursor = throttle((x) => out("cursor", x), rate()), sendDrag = throttle((x) => out("drag", x), Math.max(66, rate()));
  clearInterval(S.cursorTimer);   // openDesk runs again for every lecture switch: keep one timer, not one per visit
  S.cursorTimer = setInterval(() => { sendCursor.cancel(); sendDrag.cancel(); sendCursor = throttle((x) => out("cursor", x), rate());
    sendDrag = throttle((x) => out("drag", x), Math.max(66, rate())); }, 5000);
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
  surf.addEventListener("pointerleave", () => out("cursor", { u: S.be.uid, gone: true }));
}

// ── wiring ───────────────────────────────────────────────────────────────────────────────────────────────────
function wireDesk(main) {
  const root = main.parentElement;
  root.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-act]")?.dataset.act; if (!a) return;
    if (a === "classes") { e.preventDefault(); location.hash = ""; return route(); }
    if (a === "invite") return inviteSheet();
    if (a === "weekly") return weeklySheet({ S, h, esc, toast });
    if (a === "course") { S.past = null; return openDesk(); }
    if (a === "recap") return recapWin();
    if (a === "note") { const t = prompt("A note for the class"); if (t?.trim()) dropText(t); }
    if (a === "listening") return listeningPop(e.target.closest("[data-act]"));
    if (a === "start") return startLecture();
    if (a === "end") { if (!confirm("End the lecture for everyone?")) return;
      const r = await S.be.call("ch_live_end", { p_session: S.sync.sessionId }).catch(() => ({ status: "error" }));
      if (r.status === "ok") { const was = S.sync.view?.session || S.session; S.session = null; await openDesk(); afterLecture(was); } else toast(r.status === "not_allowed" ? "Only who started it (or the class owner) can end it now" : "Couldn't end it"); }
  });
  const surf = $(".surface", main), shelf = $(".shelf", main);
  // Files from the Finder or the desktop, anywhere on the desk (the whole stage, its floating bars, the Shelf). A count of
  // enters and leaves keeps the message steady while you move over windows and notes (Safari gives no relatedTarget).
  const files = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  // The highlight sits on what you'd drop on: the Live drops strip, or the whiteboard (each says where it goes).
  const light = (e) => {
    const t = dropTargetOf(e.target), live = isLive();
    const on = t === "strip" ? shelf : surf, other = t === "strip" ? surf : shelf;
    other?.classList.toggle("dragover", false);
    if (!on) return;
    on.dataset.dropMsg = t === "strip" ? (live ? "Drop to add to Live drops" : "Live drops need a live lecture")
      : live ? "Drop to share with the class" : "Drop to put it on the class whiteboard";
    on.classList.add("dragover");
  };
  for (const zone of [r3 ? $(".r3-stage", main) : surf, shelf].filter(Boolean)) {
    zone.addEventListener("dragenter", (e) => { if (!files(e)) return; e.preventDefault(); dragDepth++; light(e); });
    zone.addEventListener("dragover", (e) => { if (!files(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; light(e); });
    zone.addEventListener("dragleave", (e) => { if (!files(e)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) dragReset(); });
    zone.addEventListener("drop", (e) => { if (!files(e)) return; e.preventDefault(); e.stopPropagation();
      dropFiles(e.dataTransfer.files, { x: e.clientX, y: e.clientY }, dropTargetOf(e.target) || (zone === shelf ? "strip" : null)); });
  }
  wireCursors(surf);
  wireViewer(root, surf, shelf);
}

// ── looking at a picture or PDF: double-click it (whiteboard or Live drops), or select it and press Space ──────
const viewOpts = () => ({ fileUrl: (p) => S.be.fileUrl(p), icon, esc, toast });
function itemAt(el) {
  const card = el?.closest?.("[data-drop]");
  if (card) return S.drops.find((d) => String(d.drop_id) === card.dataset.drop)?.item || null;
  const obj = el?.closest?.("[data-obj]"), o = obj && S.cv?.get(obj.dataset.obj);
  return o?.type === "pin" ? o.item : null;
}
function view(it) { return !!it && !!viewKind(it) && openViewer(it, viewOpts()); }
function wireViewer(root, surf, shelf) {
  // the canvas captures the pointer while you press, so look at what's really under the double-click (first, on the way down)
  const dbl = (e) => {
    const it = document.elementsFromPoint(e.clientX, e.clientY).map(itemAt).find(Boolean);
    if (it && viewKind(it)) { e.stopPropagation(); e.preventDefault(); view(it); }
  };
  (r3 ? $(".r3-stage", root) : surf)?.addEventListener("dblclick", dbl, true);
  shelf?.addEventListener("dblclick", dbl, true);
}
// Space opens the selected picture/PDF (or the focused Live drop) — before the canvas takes Space for panning
addEventListener("keydown", (e) => {
  if (e.code !== "Space" || e.repeat || viewerOpen() || !S.cv || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target.closest?.("input, textarea, select, [contenteditable=true]") || S.cv.C.editing) return;
  const focused = document.activeElement?.closest?.("[data-drop]");
  const sel = S.cv.C.sel.size === 1 ? S.cv.get([...S.cv.C.sel][0]) : null;
  const it = focused ? itemAt(focused) : sel?.type === "pin" ? sel.item : null;
  if (it && viewKind(it)) { e.preventDefault(); e.stopPropagation(); view(it); }
}, true);
function listeningPop(btn) {
  $$(".pop").forEach((p) => p.remove());
  const r = btn.getBoundingClientRect(), L = S.session?.listening;
  const p = h(`<div class="pop open" role="dialog" style="left:${r.left}px;top:${r.bottom + 8}px">
    ${L?.on ? `<h4><span class="live-dot" style="margin:0"></span>Transcribing this lecture</h4><p>${esc(L.by?.name)} is transcribing on their Mac. The sound stays on that Mac; only the words come to this desk.</p>`
      : `<h4>${icon("transcript", "s")}No transcript yet</h4><p>Start transcribing in Stash on your Mac: open this class there and press Start transcribing. Anyone in the class can, after confirming once, and everyone sees who is transcribing.</p>`}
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

async function startLecture() {
  const title = prompt("Lecture title", `Lecture ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" })}`); if (title == null) return;
  const r = await S.be.call("ch_live_start", { p_class: S.cls.class_id, p_title: title || null });
  if (r.session) { S.past = null; S.session = r.session; await S.be.call("ch_live_join", { p_session: r.session.session_id }).catch(() => {}); await openDesk(); }
  else toast(r.status === "not_allowed" ? "You can't start a lecture in this class" : "Couldn't start");
}
// The lecture is over (someone clicked End, or it was quiet for 3 hours and ended by itself on the server).
// fromWrite: a drop just answered "ended" — switch this desk to the after-class view too.
function lectureEnded(fromWrite = false, ended = null) {
  toast("This lecture ended — Start a new one", null, { label: "Start", run: startLecture });
  if (ended) afterLecture(ended);
  if (fromWrite) refreshSession().catch(() => {});
}

// ── the After Class recap (made on this device: smart/recap-maker.js) ─────────────────────────────────────────
// Lectures this device transcribed (the Mac app) or started: when one ends, this device makes its recap. A device that
// only started it waits 20 s, so the transcribing Mac (which has the AI) goes first.
const madeHere = new Set();
function noteMine(s) { if (s?.session_id && (s.listening?.mine || s.started_by_me)) madeHere.add(s.session_id + (s.listening?.mine ? ":t" : "")); }
function afterLecture(s) {
  const sid = s?.session_id; if (!sid) return;
  const transcribed = madeHere.has(sid + ":t") || !!s.listening?.mine, started = madeHere.has(sid) || !!s.started_by_me;
  if (!transcribed && !started) return;
  makeRecap(sid, { waitMs: transcribed ? 0 : 20e3 });
}
async function makeRecap(sid, { force = false, waitMs = 0 } = {}) {
  const writer = pickWriter({ params, sample: null });
  if (force) toast(writer ? "Making the recap with Stash's AI on this Mac…" : "Making the recap…");
  const r = await ensureRecap({ call: S.be.call, sessionId: sid, writer, force, waitMs });
  if (r.status !== "ok" && r.status !== "had") {
    if (force) toast(r.status === "none" ? "This lecture has no transcript to make a recap from" : r.status === "not_allowed" ? "Only members who can add may make the recap in this class" : "Couldn't make the recap — try again");
    return;
  }
  if (S.sync?.sessionId === sid) {   // looking at that lecture: its recap now, on top of the transcript
    S.recap = r.recap; S.recapFor = sid; if (S.sync.view) S.sync.view.hasRecap = true;
    renderBar(); renderTranscript(); if (S.cv?.get("w-recap")) renderRecap();
    if (r.status === "ok" && !force) toast("The lecture's recap is ready");
  } else if (r.status === "ok") {
    toast("The lecture's recap is ready", null, { label: "Open", run: async () => {
      S.past = { session_id: sid }; await openDesk(); recapWin(); } });
  }
  lectures();
}

let toastEl = null, toastTimer = 0;
function toast(text, undo, action) {
  toastEl?.remove(); clearTimeout(toastTimer);
  toastEl = h(`<div class="toast" role="status"><span>${esc(text)}</span>${undo ? `<button>${icon("undo", "s")} Undo</button>` : action ? `<button data-toast="act">${esc(action.label)}</button>` : ""}</div>`);
  if (undo) $("button", toastEl).addEventListener("click", () => { undo(); toastEl.remove(); });
  if (action) $("button", toastEl).addEventListener("click", () => { toastEl.remove(); action.run(); });
  document.body.append(toastEl); requestAnimationFrame(() => toastEl.classList.add("open"));
  toastTimer = setTimeout(() => toastEl?.classList.remove("open"), 5000);
}

// a still sphere in the corner of the bar would go here; the real desk keeps the AI off until Ask is wired (J2)
void sphere; void art;
boot();
