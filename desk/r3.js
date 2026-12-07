// Class Hub desk, round 3 (classhub/DECISIONS.md J13 · J14 · J16 · J20) — the default desk since 22 Nov; ?design=old keeps the earlier one.
//  · the class's whiteboard is a sheet in the middle of the canvas (everyone sees it)
//  · around it, YOUR desktop: windows and desk icons you arrange; where they sit is saved for you only (this browser,
//    and window places through ch_desk_layout_save as before) — never sent to the class
//  · Live drops = the Shelf: newest first, big pictures, a thin lecture clock on top
//  · zoom out with a click: the lectures side by side, then the whole term on one canvas, whose free space early in
//    the term shows what helps now (exams, the study guide, the class's most saved)
//  · Stash = a bar on the canvas (Ask answers with the Mac's built-in AI, ask-ui.js; on the web it says so, J2; Catch me up and Recap work everywhere)
// desk.js calls into this through `createR3(api)`; everything it needs from the desk comes in `api`.
import { glyph } from "./art.js";
import { rowsOf, card as datesOf, upcoming, daysLeft, fromSyllabus, toSave, reminderText, dayLabel, timeLabel } from "../hub/classdates.js";   // build 6: the dates card
import { guideCardState, guideSheet } from "./guide-sheet.js";   // build 7: the exam guide (../hub/examguide.js)
import { createRequests } from "./requests-win.js";   // build 8: "Anyone have Exercise 3?"
import { macCan } from "./realtime/mac-bridge.js";   // J20: inside the Mac app (Transcribe on this Mac)

const TONES = ["coral", "butter", "sky"];
const SHEET_MIN = { x: 0, y: 0, w: 1120, h: 680 };   // the whiteboard's smallest size (world units)
const GAP = 56;                                         // between the whiteboard and your desktop

/** A classmate's link as an address that is safe to open: http(s) only, else null (security pass, 2 Dec 2026). */
export function webLink(raw) {
  const s = String(raw ?? "").trim();
  if (!/^https?:\/\//i.test(s)) return null;
  try { const u = new URL(s); return u.protocol === "https:" || u.protocol === "http:" ? u.href : null; } catch { return null; }
}

export function createR3(api) {
  const { S, h, $, $$, esc, icon, stamp, tintOf, initial, pic, fillImages, toast } = api;
  const R = { seen: null, zoom: 0, sessions: [], extras: null, sheet: { ...SHEET_MIN } };
  const RQ = createRequests({ S, h, esc, icon, toast });
  RQ.onChange = () => {   // the open count on the desk icon and in the sidebar
    const n = RQ.openCount(), el = $("#r3-rq"); if (el) el.textContent = n ? String(n) : "";
    const sub = $('.r3-icon[data-icon="requests"] small'); if (sub) sub.textContent = n ? `${n} open` : "Ask the class";
  };
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ── the frame: a quieter sidebar, a top bar, the stage (canvas + zoom), the Shelf ─────────────────────────────
  function shell(main) {
    const app = $("#app");
    app.replaceChildren(h(`<div class="r3-app ${sideOff() ? "side-off" : ""}"></div>`));
    $(".r3-app").append(side(), main);
    $(".r3-side")?.toggleAttribute("inert", sideOff());
  }
  function deskMain() {
    return h(`<div class="deskwrap r3-main"><header class="deskbar r3-bar"></header>
      <div class="r3-stage" data-zoom="0">
        <div class="surface" aria-label="The class whiteboard in the middle; your own desktop around it"></div>
        <div class="r3-zoom" aria-hidden="true"></div>
        <div class="r3-floats">
          <button type="button" class="r3-plus" data-r3="add" aria-label="Add to the whiteboard" aria-haspopup="menu" title="Add a note, shape or text">${icon("plus", "s")}</button>
          <form class="r3-stash" role="search" aria-label="Stash"><span class="sph" aria-hidden="true"></span>
            ${S.askUI?.on ? `<input aria-label="Ask Stash" title="Stash's AI answers on this Mac. Only you see the question and the answer." placeholder="Ask Stash about this lecture…" autocomplete="off">`
              : `<input aria-label="Ask Stash works in the Stash app on a Mac" readonly tabindex="-1" title="Ask Stash answers on your own Mac, in the Stash app. Here: Catch me up and the recap." placeholder="Ask Stash works in the Mac app">`}<span class="only">${icon("lock", "xs")}Only you</span>
            <button type="button" class="pick" data-r3="catchup">${icon("clock", "s")}Catch me up</button>
            <button type="button" data-r3="recap">${icon("note", "s")}Recap</button></form>
          <div class="r3-stops" role="group" aria-label="Zoom"><i class="thumb" aria-hidden="true"></i>${["Lecture", "Lectures", "Semester"].map((t, i) =>
            `<button type="button" data-zoom="${i}" class="${i === 0 ? "on" : ""}" aria-pressed="${i === 0}">${t}</button>`).join("")}</div>
        </div></div>
      <section class="shelf r3-shelf" aria-label="Live drops"></section></div>`);
  }
  function side() {
    const nav = h(`<nav class="side r3-side" aria-label="${esc(S.cls.name)}"><button class="back" data-act="classes">${icon("back", "s")}Classes</button>
      <div class="course-head"><h1>${esc(S.cls.name)}</h1><p>${S.cls.member_count} ${S.cls.member_count === 1 ? "person" : "people"} · you are ${esc(S.me.name)}</p></div>
      <div class="lectures" id="lectures"></div>
      <div class="r3-gap"></div>
      <button class="r3-row" data-r3="win:transcript">${icon("transcript", "s")}<span>Transcript</span></button>
      <button class="r3-row" data-r3="recap">${icon("note", "s")}<span>Recap</span></button>
      <button class="r3-row" data-r3="win:people">${icon("people", "s")}<span>People</span><span class="r" id="r3-here"></span></button>
      <button class="r3-row" data-r3="win:requests">${icon("chat", "s")}<span>Requests</span><span class="r" id="r3-rq"></span></button>
      <div class="foot r3-foot">${icon("layout", "s")}<span>Your desktop is only yours: move windows and icons anywhere. <button class="linkish" data-r3="tidy">Tidy my desktop</button></span></div></nav>`);
    return nav;
  }
  function bar() {
    const el = $(".deskbar"); if (!el) return;
    const s = S.sync?.view?.session || S.session, live = s && s.state === "live" && S.sync?.sessionId, after = !live && S.sync?.sessionId && s;
    const L = s?.listening, faces = $("#faces", el);   // who's here survives a redraw (presence only fills it on change)
    const off = sideOff();
    el.replaceChildren(h(`<div style="display:contents">
      <button type="button" class="iconbtn r3-sidebtn" data-r3="side" aria-expanded="${!off}" aria-label="${off ? "Show" : "Hide"} the sidebar" title="${off ? "Show" : "Hide"} the sidebar  ⌃⌘S">${icon("sidebar", "s")}</button>
      <i class="r3-sw" style="background:var(--${tone(curIndex())})" aria-hidden="true"></i>
      <h2>${live || after ? esc(s.title || "Lecture") : "Course desk"}</h2>
      <span class="when">${live ? `Live · started by ${esc(s.started_by?.name || "")}` : after ? `After class · ${new Date(s.started_at).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}` : "Between lectures · the class whiteboard"}</span>
      <span class="grow"></span>
      ${after ? `<button class="pill done" data-act="recap">${icon("note", "s")}<b>${S.sync.view?.hasRecap ? "Recap" : "No recap yet"}</b></button>` : ""}
      ${live ? (L?.on ? `<button class="pill" data-act="listening"><span class="rec" aria-hidden="true"></span><b>Transcribing</b><span class="sec">${esc(L.by?.name || "")}'s Mac</span></button>`
        : macCan("transcribe") ? `<button class="pill mac-listen" data-act="mac-transcribe" title="Transcribe the lecture on this Mac (text only)">${icon("mic", "s")}<b>Transcribe</b></button>`
        : `<button class="pill done" data-act="listening">${icon("transcript", "s")}<b>No transcript yet</b></button>`) : ""}
      <span class="conn" id="conn" title="Connection"></span>
      <span class="faces" id="faces" title="Here now"></span>
      <button class="btn secondary" data-act="invite">${icon("people", "s")}Invite</button>
      ${live ? `<button class="btn secondary" data-act="end">End lecture</button>` : after ? `<button class="btn secondary" data-act="course">Course desk</button>` : `<button class="btn primary" data-act="start">Start lecture</button>`}
      ${api.practiceOn?.() ? `<button type="button" class="iconbtn" data-r3="more" aria-label="More" title="More">${icon("more", "s")}</button>` : ""}
    </div>`));
    if (faces?.childNodes.length) $("#faces", el)?.replaceWith(faces);
    const here = $("#r3-here"); if (here) here.textContent = `${1 + (S.here?.length || 0)} here`;
  }
  const tone = (i) => TONES[((i % 3) + 3) % 3];

  // ── the sidebar folds away (the button at the start of the top bar, ⌃⌘S or ⌘\); remembered in this browser ──────
  const SIDE_KEY = "classhub-r3-side-off";
  function sideOff() { try { return localStorage.getItem(SIDE_KEY) === "1"; } catch { return false; } }
  function toggleSide(force) {
    const app = $(".r3-app"); if (!app) return;
    const off = force ?? !app.classList.contains("side-off");
    app.classList.toggle("side-off", off);
    try { localStorage.setItem(SIDE_KEY, off ? "1" : "0"); } catch { /* a private window: not remembered */ }
    $(".r3-side")?.toggleAttribute("inert", off);
    const b = $(".r3-sidebtn");
    if (b) { b.setAttribute("aria-expanded", String(!off)); b.setAttribute("aria-label", `${off ? "Show" : "Hide"} the sidebar`); b.title = `${off ? "Show" : "Hide"} the sidebar  ⌃⌘S`; }
    // when the slide ends, everything that measured the old width measures again (once)
    let fired = false; const done = () => { if (fired) return; fired = true; dispatchEvent(new Event("resize")); };
    if (reduce()) return done();
    app.addEventListener("transitionend", (e) => { if (e.target === app) done(); }, { once: true });
    setTimeout(done, 600);
  }
  function curIndex() { const i = R.sessions.findIndex((x) => x.session_id === S.sync?.sessionId); return i < 0 ? R.sessions.length : i; }

  // ── the whiteboard sheet + your desktop around it ─────────────────────────────────────────────────────────────
  // The sheet is drawn in world space behind the board, sized to what's on the board (never smaller than SHEET_MIN).
  function sheet({ fit = false } = {}) {
    if (!S.cv) return;
    const world = $(".surface .canvas"); if (!world) return;
    const shared = S.cv.C.objs.filter((o) => ["sticky", "shape", "text", "frame", "pin"].includes(o.type) && o.scope !== "me");
    R.sheetAt ||= loadSheet();
    const at = R.sheetAt;
    let x0 = at.x, y0 = at.y, x1 = at.x + at.w, y1 = at.y + at.h;
    for (const o of shared) { x0 = Math.min(x0, o.x - 40); y0 = Math.min(y0, o.y - 40); x1 = Math.max(x1, o.x + o.w + 40); y1 = Math.max(y1, o.y + o.h + 40); }
    // the lecture map's columns (smart-board.js extent): the sheet grows to hold them — to the right, or to the left
    // for a Hebrew lecture whose first part sits on the right
    const m = S.smart?.extent?.();
    if (m && m.w > x1 - x0) { if (m.rtl) x0 = x1 - m.w; else x1 = x0 + m.w; }
    if (m && m.h > y1 - y0) y1 = y0 + m.h;
    const prev = R.sheet; R.sheet = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    if (R.drawnFor !== S.cv) { R.drawnFor = S.cv; R.drawn = false; }   // a newly opened desk: nothing to move from
    const moved = R.drawn ? makeRoom(prev) : false; R.drawn = true;
    if ((fit || moved) && !reduce()) { world.classList.add("r3-fit"); clearTimeout(R.fitT); R.fitT = setTimeout(() => world.classList.remove("r3-fit"), 520); }
    let el = $(".r3-sheet", world);
    if (!el) { el = h(`<div class="r3-sheet"><div class="r3-tab" title="Drag to move the whiteboard (its notes come along)"></div><span class="r3-tabnote">${icon("people", "xs")}Class whiteboard · everyone sees it</span><i class="r3-grip" title="Drag to make the whiteboard bigger or smaller" aria-hidden="true"></i></div>`);
      world.prepend(el); $(".r3-tab", el).addEventListener("pointerdown", (e) => moveSheet(e, el)); $(".r3-grip", el).addEventListener("pointerdown", (e) => sizeSheet(e)); }
    Object.assign(el.style, { left: `${R.sheet.x}px`, top: `${R.sheet.y}px`, width: `${R.sheet.w}px`, height: `${R.sheet.h}px` });
    const s = S.sync?.view?.session || S.session;
    $(".r3-tab", el).textContent = S.sync?.sessionId ? (s?.title || "Lecture") : "Course board";
    el.style.setProperty("--tab", `var(--${tone(curIndex())})`);
  }
  // Your desktop never sits under the whiteboard: as the sheet grows (the lecture map adds parts, Stash writes more)
  // the windows and icons to its right slide out of the way, and back when it shrinks; your notes on the left move
  // away from it too. Together, so your arrangement keeps its shape. Saved like any other move of yours.
  // Only when the sheet itself changed size: what you placed yourself stays where you put it.
  function makeRoom(prev) {
    const pr = prev.x + prev.w, nr = R.sheet.x + R.sheet.w;
    if (pr === nr && prev.x === R.sheet.x) return false;
    const mine = S.cv.C.objs.filter((o) => o.type === "win" || o.type === "icon" || (o.scope === "me" && o.type !== "pin"));
    // right of the sheet: out of the way when it would cover them; back along with it when it shrinks and they hugged it
    const right = mine.filter((o) => o.x >= Math.min(pr, nr) - 8), left = mine.filter((o) => o.x + o.w <= Math.max(prev.x, R.sheet.x) + 8 && !right.includes(o));
    let dx = 0, lx = 0;
    if (right.length) { const minX = Math.min(...right.map((o) => o.x)), want = nr + GAP;
      if (minX < want) dx = want - minX; else if (nr < pr && minX <= pr + GAP + 16) dx = want - minX; }
    if (left.length) { const maxX = Math.max(...left.map((o) => o.x + o.w)), want = R.sheet.x - GAP;
      if (maxX > want) lx = want - maxX; else if (R.sheet.x > prev.x && maxX >= prev.x - GAP - 16) lx = want - maxX; }
    if (!dx && !lx) return false;
    if (!dx) right.length = 0; if (!lx) left.length = 0;
    for (const o of right) { o.x += dx; S.cv.draw(o); } for (const o of left) { o.x += lx; S.cv.draw(o); }
    clearTimeout(R.roomT); R.roomT = setTimeout(() => api.deskMoved?.(), 600);
    return true;
  }
  /** Where a window of yours opens: beside the whiteboard, never on it. */
  const winSpot = (kind) => ({ x: R.sheet.x + R.sheet.w + GAP + 112 + (kind === "recap" ? 400 : 0), y: R.sheet.y });
  // The whiteboard sheet moves (dragging its tab carries every class note on it, for everyone, like a section) and
  // resizes (its corner; the size is yours, and it still grows to hold what's on it).
  const sheetKey = () => `classhub-r3-sheet:${S.cls?.class_id}`;
  function loadSheet() { try { return { ...SHEET_MIN, ...JSON.parse(localStorage.getItem(sheetKey()) || "{}") }; } catch { return { ...SHEET_MIN }; } }
  function saveSheet() { try { localStorage.setItem(sheetKey(), JSON.stringify(R.sheetAt)); } catch { /* a private window: it just isn't remembered */ } }
  const onSheet = () => S.cv.C.objs.filter((o) => ["sticky", "shape", "text", "frame", "pin"].includes(o.type) && o.scope !== "me");
  function moveSheet(e, el) {
    if (e.button !== 0) return; e.stopPropagation(); e.preventDefault();
    const z = S.cv.C.cam.z, sx = e.clientX, sy = e.clientY, list = onSheet().map((o) => [o, o.x, o.y]), a0 = { ...R.sheetAt }, before = S.cv.begin();
    el.classList.add("moving"); el.setPointerCapture?.(e.pointerId);
    const mv = (ev) => { const dx = Math.round((ev.clientX - sx) / z), dy = Math.round((ev.clientY - sy) / z);
      R.sheetAt = { ...a0, x: a0.x + dx, y: a0.y + dy }; for (const [o, ox, oy] of list) { o.x = ox + dx; o.y = oy + dy; S.cv.draw(o); } S.cv.drawConns(); sheet(); };
    const up = () => { removeEventListener("pointermove", mv); el.classList.remove("moving"); saveSheet(); S.cv.commit(before, "Move the whiteboard"); };
    addEventListener("pointermove", mv); addEventListener("pointerup", up, { once: true });
  }
  function sizeSheet(e) {
    if (e.button !== 0) return; e.stopPropagation(); e.preventDefault();
    const z = S.cv.C.cam.z, sx = e.clientX, sy = e.clientY, a0 = { ...R.sheetAt };
    const mv = (ev) => { R.sheetAt = { ...a0, w: Math.max(480, Math.round(a0.w + (ev.clientX - sx) / z)), h: Math.max(320, Math.round(a0.h + (ev.clientY - sy) / z)) }; sheet(); };
    const up = () => { removeEventListener("pointermove", mv); saveSheet();
      const a1 = { ...R.sheetAt }; if (a1.w === a0.w && a1.h === a0.h) return;
      const to = (a) => () => { R.sheetAt = { ...a }; saveSheet(); sheet(); };
      S.cv.pushUndo("Resize the whiteboard", to(a0), to(a1)); };
    addEventListener("pointermove", mv); addEventListener("pointerup", up, { once: true });
  }

  // first visit: your desktop sits to the right of the whiteboard — the transcript window, then your desk icons
  const ICONS = [["transcript", "Transcript", "sheet"], ["recap", "Recap", "sheet"], ["people", "People", "chat"], ["invite", "Invite", "info"], ["semester", "Semester", "folder"], ["requests", "Requests", "chat"]];
  function mine(loadLocal) {
    const right = SHEET_MIN.x + SHEET_MIN.w + GAP;
    const wins = loadLocal("wins") || [{ id: "w-transcript", type: "win", win: "transcript", x: right + 112, y: 0, w: 380, h: 560, z: 1 }];
    const icons = loadLocal("icons") || ICONS.map(([k], i) => ({ id: "i-" + k, type: "icon", icon: k, x: right, y: 8 + i * 104, w: 84, h: 92 }));
    // a desktop arranged before requests existed gets the new icon under the others
    if (!icons.some((o) => o.icon === "requests")) icons.push({ id: "i-requests", type: "icon", icon: "requests", x: right, y: 8 + ICONS.length * 104 - 104, w: 84, h: 92 });
    return [...wins, ...icons, ...(loadLocal("private") || [])];
  }
  function home(ms = 0) {
    const objs = S.cv.C.objs.filter((o) => o.type === "win" || o.type === "icon");
    return S.cv.fitTo([R.sheet, ...objs], { pad: 48, maxZ: 1, ms });
  }
  function iconEl(o) {
    const meta = ICONS.find((i) => i[0] === o.icon) || [o.icon, o.icon, "sheet"];
    const sub = { transcript: S.lines?.length ? `${S.lines.length} lines` : "", people: `${1 + (S.here?.length || 0)} here`, semester: "Zoom out", invite: "Link + code", recap: "",
      requests: RQ.openCount() ? `${RQ.openCount()} open` : "Ask the class" }[meta[0]] || "";
    const el = h(`<button class="icon r3-icon" data-icon="${esc(meta[0])}"><span class="glyph">${glyph(meta[2])}</span><span>${esc(meta[1])}</span>${sub ? `<small>${esc(sub)}</small>` : ""}</button>`);
    el.addEventListener("keydown", (e) => { if (e.key === "Enter") openIcon(meta[0]); });
    return el;
  }
  function openIcon(k) {
    if (k === "recap") return api.recapWin();
    if (k === "invite") return api.inviteSheet();
    if (k === "semester") return setZoom(2);
    openWin(k);
  }
  function openWin(kind) {
    const id = "w-" + kind;
    if (S.cv.get(id)) { const o = S.cv.get(id); o.z = 99; S.cv.draw(o); return S.cv.fitTo([o], { maxZ: 1, pad: 80, ms: reduce() ? 0 : 420 }); }
    const right = R.sheet.x + R.sheet.w + GAP + 112;
    const o = { id, type: "win", win: kind, x: right + (kind === "people" ? 400 : kind === "requests" ? 800 : 0), y: 0, w: kind === "people" ? 300 : 380, h: kind === "people" ? 360 : 560, z: 9 };
    S.cv.add(o, kind === "people" ? "Open People" : kind === "requests" ? "Open Requests" : "Open window");
    S.cv.fitTo([o], { maxZ: 1, pad: 80, ms: reduce() ? 0 : 420 });
  }
  function fillWin(id, body) {
    if (id === "requests") { RQ.fill(body); return true; }
    if (id !== "people") return false;
    const here = new Set((S.here || []).map((p) => p.u));
    body.replaceChildren(h(`<div class="r3-people">${S.cls.members.map((m) => { const on = m.user_id === S.be.uid || here.has(m.user_id);
      return `<div class="person ${on ? "here" : ""}"><span class="av sm ${tintOf(m.user_id)[1]}">${esc(initial(m.name))}</span><span>${esc(m.name)}${m.user_id === S.be.uid ? " (you)" : ""}</span>${on ? '<i class="dot" title="Here now"></i>' : ""}</div>`; }).join("")}
      <p class="fine">Only first names. Nobody sees where your windows and icons sit.</p></div>`));
    return true;
  }
  function tidy() {
    const before = S.cv.begin();
    const right = R.sheet.x + R.sheet.w + GAP;
    let i = 0;
    for (const o of S.cv.C.objs) {
      if (o.type === "icon") { o.x = right; o.y = R.sheet.y + 8 + (ICONS.findIndex((k) => k[0] === o.icon) ?? i++) * 104; }
      if (o.type === "win") { o.x = right + 112 + (o.win === "people" ? 400 : o.win === "recap" ? 800 : o.win === "requests" ? 1200 : 0); o.y = R.sheet.y; }
    }
    // a closed icon comes back
    for (const [k] of ICONS) if (!S.cv.get("i-" + k)) S.cv.C.objs.push({ id: "i-" + k, type: "icon", icon: k, x: right, y: R.sheet.y + 8 + ICONS.findIndex((x) => x[0] === k) * 104, w: 84, h: 92 });
    S.cv.drawAll(); S.cv.commit(before, "Tidy my desktop"); home(reduce() ? 0 : 520);
  }

  // ── the Shelf: newest first, big pictures, a thin lecture clock on top ───────────────────────────────────────
  function shelf() {
    const el = $(".shelf"); if (!el) return;
    const live = (S.sync?.view?.session || S.session)?.state === "live" && S.sync?.sessionId;
    const list = [...S.drops].sort((a, b) => b.t_ms - a.t_ms);
    const known = R.seen; R.seen = new Set(list.map((d) => d.drop_id));
    const keep = $(".r3-cards", el)?.scrollLeft || 0;
    const was = new Map($$(".r3-card[data-drop]", el).map((c) => [c.dataset.drop, c.getBoundingClientRect().left]));
    const span = Math.max(60000, S.session?.ms || 0, ...list.map((d) => d.t_ms + 30000));
    const nowMs = live ? Math.max(S.session?.ms || 0, ...list.map((d) => d.t_ms)) : null;
    const pct = (ms) => `${Math.max(0, Math.min(100, (ms / span) * 100)).toFixed(2)}%`;
    const chaps = (S.recap?.chapters || []).filter((c) => c.t_ms != null);
    el.replaceChildren(h(`<div class="r3-shelf-in">
      <div class="r3-clock" aria-label="The lecture's clock: each dot is a drop">
        <div class="track">${chaps.length ? chaps.map((c, i) => { const next = chaps[i + 1]?.t_ms ?? (nowMs ?? span);
          return `<i style="left:${pct(c.t_ms)};width:calc(${pct(next - c.t_ms)} - 2px);background:var(--${tone(i)})" title="${esc(c.title)}"></i>`; }).join("")
          : `<i style="left:0;width:${pct(nowMs ?? span)};background:var(--${tone(curIndex())})"></i>`}</div>
        ${list.map((d) => `<span class="pin ${d.mine ? "mine" : ""} ${known && !known.has(d.drop_id) ? "fresh" : ""}" style="left:${pct(d.t_ms)}" title="${esc(d.dropped_by?.name || "")} · ${stamp(d.t_ms)}"></span>`).join("")}
        ${nowMs != null ? `<span class="now" style="left:${pct(nowMs)}"><b class="tab">${stamp(nowMs)}</b></span>` : ""}
        <span class="t0 tab">0:00</span></div>
      <div class="r3-shelf-head"><h3>${live ? '<span class="live-dot" aria-hidden="true"></span>' : ""}Live drops <span class="n tab">${list.length}</span></h3>
        <p>Newest first. Everyone in the class sees them.</p>
        ${live ? `<div class="r3-add"><label class="btn secondary small">${icon("photo", "s")}Picture<input type="file" accept="image/*" hidden id="pick"></label>
          <button class="btn secondary small" data-act="note">${icon("note", "s")}Note</button></div>` : ""}</div>
      <div class="r3-cards" role="list" aria-label="Drops, newest first">
        ${live ? `<div class="r3-well" role="listitem">${icon("paste", "l")}<span>Paste or drop</span><span class="kbd">⌘V</span></div>` : ""}
      </div></div>`));
    const cards = $(".r3-cards", el);
    for (const p of S.pending) cards.append(h(`<article class="r3-card pending" role="listitem"><div class="pic">${p.url ? `<img src="${p.url}" alt="">` : icon("photo", "l")}</div>
      <div class="by"><span class="av sm ${S.me.tint[1]}">${esc(initial(S.me.name))}</span><b>${esc(S.me.name)}</b><span class="tab">${esc(p.state)}</span></div></article>`));
    for (const d of list) cards.append(card(d, known && !known.has(d.drop_id)));
    if (!list.length && !S.pending.length) cards.append(h(`<p class="empty">${live ? "Nothing yet. Paste a screenshot (⌘V), drop a picture, or add a note: it lands here for the whole class." : "No drops in this lecture."}</p>`));
    cards.scrollLeft = keep;
    land(cards, was);
    $("#pick", el)?.addEventListener("change", (e) => { const f = e.target.files?.[0]; if (f) api.dropImage(f); e.target.value = ""; });
    fillImages(el);
  }
  // A new drop: the cards already there glide right to make room (FLIP, same spring as the zoom), then the new one
  // settles into the gap, a sky ring fading round it. Only transform and opacity move; all reads happen before writes.
  function land(cards, was) {
    if (!was.size) return;
    const now = $$(".r3-card[data-drop]", cards).map((c) => [c, c.getBoundingClientRect().left]);
    const ms = springMs(0.42);
    for (const [c, x] of now) {
      if (was.has(c.dataset.drop)) {
        const dx = was.get(c.dataset.drop) - x;
        if (Math.abs(dx) > 0.5 && !reduce()) c.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: ms, easing: EASE });
      } else if (c.classList.contains("fresh")) {
        c.animate(reduce() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "translateY(14px) scale(.9)" }, { opacity: 1, transform: "none" }],
          reduce() ? { duration: 200, easing: "ease-out" } : { duration: ms, delay: 70, easing: EASE, fill: "backwards" });
      }
    }
  }
  function card(d, fresh) {
    const it = d.item;
    const el = h(`<article class="r3-card ${d.mine ? "mine" : ""} ${fresh ? "fresh" : ""}" data-drop="${d.drop_id}" tabindex="0" role="listitem" aria-label="${esc(it.title)} by ${esc(d.dropped_by?.name)}, ${stamp(d.t_ms)}">
      <div class="pic">${pic(it)}</div>
      <div class="by"><span class="av sm ${tintOf(d.dropped_by?.user_id)[1]}">${esc(initial(d.dropped_by?.name))}</span><b>${esc(d.mine ? "You" : d.dropped_by?.name)}</b>
        <span class="tab">${stamp(d.t_ms)}</span>${d.on_board?.length ? `<span class="chip" title="On the whiteboard">${icon("board", "xs")}</span>` : ""}</div></article>`);
    el.addEventListener("pointerdown", (e) => api.dragToBoard(e, el, d));
    return el;
  }

  // ── motion: one spring (critically damped by default, Apple's "response" in seconds). Re-targeting keeps the
  //    current value and velocity, so every zoom can be interrupted and reversed mid-flight without a jump.
  function springState(x = 0) { return { x, v: 0, target: x, raf: 0 }; }
  function springTo(st, target, { response = 0.5, damping = 1 } = {}, frame, done) {
    st.target = target;
    if (reduce()) { cancelAnimationFrame(st.raf); st.raf = 0; st.x = target; st.v = 0; frame(st.x); done?.(); return; }
    st.done = done;
    if (st.raf) return;   // already moving: it simply bends toward the new target
    const k = (2 * Math.PI / response) ** 2, c = (4 * Math.PI * damping) / response;
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.034, (now - last) / 1000); last = now;
      for (let i = 0; i < 4; i++) { const h2 = dt / 4, a = -k * (st.x - st.target) - c * st.v; st.v += a * h2; st.x += st.v * h2; }
      if (Math.abs(st.x - st.target) < 4e-4 && Math.abs(st.v) < 4e-3) { st.x = st.target; st.v = 0; st.raf = 0; frame(st.x); st.done?.(); return; }
      frame(st.x); st.raf = requestAnimationFrame(step);
    };
    st.raf = requestAnimationFrame(step);
  }
  // the same spring as a CSS linear() curve, for one-shot animations (a card gliding over, a drop landing)
  const EASE = CSS.supports?.("animation-timing-function", "linear(0, 1)")
    ? `linear(${Array.from({ length: 33 }, (_, i) => { const t = (i / 32) * 6.5; return (1 - (1 + t) * Math.exp(-t)).toFixed(4); }).join(", ")})`
    : "cubic-bezier(.2, .8, .2, 1)";
  const springMs = (response) => Math.round((6.5 * response / (2 * Math.PI)) * 1000);
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const smooth = (v) => { const t = clamp01(v); return t * t * (3 - 2 * t); };

  // ── zoom: 0 the lecture · 1 the lectures side by side · 2 the whole term on one canvas ───────────────────────
  // The picture is a pure function of one continuous value (Z.x), so any frame in between is a real place.
  const Z = springState(0);
  function setZoom(z) {
    R.zoom = z; R.wlock = performance.now() + 700;   // the rest of the pinch that got us here doesn't go one stop further
    const stage = $(".r3-stage"); if (!stage) return;
    stage.dataset.zoom = String(z);   // routing (what takes the clicks) and assistive tech; the picture comes from the spring
    $$(".r3-stops button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.zoom === z)));
    $(".r3-zoom", stage).setAttribute("aria-hidden", String(z === 0));
    const stash = $(".r3-stash input:not([readonly])"); if (stash) stash.placeholder = z === 0 ? "Ask Stash about this lecture…" : "Ask Stash about the course…";
    const go = () => {
      if (reduce()) { springTo(Z, z, {}, zoomFrame); stage.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 200, easing: "ease-out" }); return; }
      stage.classList.add("zooming"); springTo(Z, z, { response: 0.52 }, zoomFrame, () => stage.classList.remove("zooming"));
    };
    if (z > 0 && !R.loaded) loadSessions().then(() => { layoutZoom(); go(); }); else { layoutZoom(); go(); }
    if (z === 2 && !R.extras) loadExtras().then((x) => { R.extras = x; layoutZoom(); zoomFrame(Z.x); });
  }
  // Zoom INTO a lecture (pinch in, ⌘+ or a click on its tile): the one you're in grows back from where it sits; another
  // lecture's tile grows to fill the stage on the same spring, and its desk opens underneath, then the tile fades.
  const tileAt = (cx, cy) => document.elementsFromPoint(cx, cy).map((e) => e.closest?.(".r3-tile[data-tile]")).find(Boolean) || null;
  function zoomInHere(cx, cy) {
    const t = cx == null ? null : tileAt(cx, cy);
    if (R.zoom === 2 && !t) return setZoom(1);
    zoomInto(t && t.dataset.tile !== "next" ? t : $(".r3-tile.on"));
  }
  async function zoomInto(t) {
    const key = t?.dataset.tile, x = key && R.sessions.find((s) => s.session_id === key);
    if (!x || key === S.sync?.sessionId) return setZoom(0);
    if (R.portal) return;
    const go = () => { S.past = x.state === "live" ? null : x; if (x.state === "live") S.session = x;
      cancelAnimationFrame(Z.raf); Object.assign(Z, { x: 0, v: 0, target: 0, raf: 0 }); R.zoom = 0; };
    const stage = $(".r3-stage"), mini = $(".r3-mini", t);
    if (reduce() || !stage || !mini) { go(); return api.openDesk(); }
    const a = mini.getBoundingClientRect(), b = stage.getBoundingClientRect();
    const p = h(`<div class="r3-portal" aria-hidden="true"></div>`); p.append(mini.cloneNode(true));
    Object.assign(p.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` });
    document.body.append(p); R.portal = p;
    const sx = a.width / b.width, sy = a.height / b.height, dx = a.left - b.left, dy = a.top - b.top;
    const frame = (f) => { p.style.transform = `translate3d(${(dx * (1 - f)).toFixed(2)}px, ${(dy * (1 - f)).toFixed(2)}px, 0) scale(${(sx + (1 - sx) * f).toFixed(4)}, ${(sy + (1 - sy) * f).toFixed(4)})`;
      stage.style.opacity = (1 - smooth(f * 1.6)).toFixed(3); };
    frame(0);
    await new Promise((done) => springTo(springState(0), 1, { response: 0.46 }, frame, done));
    try { go(); await api.openDesk(); }
    finally {
      R.portal = null;
      p.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: "ease-out" }).finished.then(() => p.remove(), () => p.remove());
    }
  }
  async function loadSessions() {
    const r = await S.be.call("ch_live_sessions", { p_class: S.cls.class_id, p_limit: 30 }).catch(() => ({ sessions: [] }));
    R.sessions = [...r.sessions].reverse();   // oldest → newest, left to right
    R.loaded = true; R.built = null;
  }
  async function loadExtras() {
    const cid = S.cls.class_id;
    const [ex, top, dt, guide] = await Promise.all([S.be.call("ch_exams", { p_class: cid }).catch(() => null), S.be.call("ch_top_items", { p_class: cid, p_days: 30, p_limit: 3 }).catch(() => null),
      S.be.call("ch_dates", { p_class: cid }).catch(() => null),   // build 6: the class's exams and due dates (1410), Israel days
      guideCardState(S.be.call, cid)]);   // build 7: the real guide state (ch_exam_guide + ch_smart_guide + ch_local_ai_status)
    return { exams: ex?.exams || null, guide, top: top?.items || null, dates: dt ? rowsOf(dt.dates || []) : null, canEditDates: !!dt?.can_edit };
  }
  // where each tile sits in the row (step 1) and on the term canvas (step 2)
  function layoutZoom() {
    const pane = $(".r3-zoom"); if (!pane) return;
    const r = pane.getBoundingClientRect(); R.W = r.width; R.H = r.height;
    const list = [...R.sessions, { next: true }], n = list.length, cur = S.sync?.sessionId;
    const rw = 176, rgap = 16, shown = Math.min(n, 6), rx0 = Math.max(24, (R.W - (shown * (rw + rgap) - rgap)) / 2), first = n - shown;
    const cols = 5, mgap = 22, mw = Math.floor((R.W - 64 - (cols - 1) * mgap) / cols), mh = Math.round(mw * 0.56);
    if (R.built !== list.length) {
      $$(".r3-tile, .r3-tlbl", pane).forEach((x) => x.remove());
      for (const [i, x] of list.entries()) {
        const key = x.next ? "next" : x.session_id;
        const t = h(`<button class="r3-tile ${x.next ? "future" : ""} ${key === cur ? "on" : ""}" data-tile="${esc(key)}" aria-label="${esc(x.next ? "Next lecture: starts when someone presses Start" : `Open the lecture: ${x.title || "Lecture"}`)}" title="${esc(x.next ? "The next lecture starts when someone presses Start lecture" : `Open “${x.title || "Lecture"}”`)}">
          <span class="r3-mini">${x.next ? `<span class="nx">${icon("plus", "s")}Next lecture</span>` : `<i class="m-sheet" style="--tone:var(--${tone(i)})"></i><i class="m-win a"></i><i class="m-win b"></i>
            ${Array.from({ length: Math.min(6, x.drop_count || 0) }, (_, k) => `<i class="m-drop" style="--k:${k};background:var(--${tone(i + k + 1)}-fill)"></i>`).join("")}`}</span></button>`);
        const l = h(`<span class="r3-tlbl" aria-hidden="true"><span class="wk"><i style="background:var(--${tone(i)})"></i>${x.next ? "Next" : `Lecture ${i + 1}`}${x.state === "live" ? ' <span class="live-dot"></span><span class="live-word">Live</span>' : ""}</span>
            <span class="tt" dir="auto">${x.next ? "Starts when someone presses Start" : esc(x.title || "Lecture")}</span>
            <span class="dt">${x.next ? "" : `${new Date(x.started_at).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} · ${x.drop_count} drops`}</span></span>`);
        if (!x.next) t.addEventListener("click", () => zoomInto(t));
        t._lbl = l; pane.append(t, l);
      }
      R.built = list.length;
    }
    R.tiles = $$(".r3-tile", pane).map((t, i) => {
      const map = { x: 32 + (i % cols) * (mw + mgap), y: 116 + Math.floor(i / cols) * (mh + 70), w: mw, h: mh };
      const row = i < first ? { x: rx0 - (first - i) * (rw + rgap), y: 24, w: rw, h: Math.round(rw * 0.59), off: true } : { x: rx0 + (i - first) * (rw + rgap), y: 24, w: rw, h: Math.round(rw * 0.59) };
      Object.assign(t.style, { width: `${map.w}px`, height: `${map.h}px` });
      t._lbl.style.width = `${map.w}px`;
      return { t, map, row, i };
    });
    R.cur = R.tiles.find((x) => x.t.classList.contains("on"))?.map || R.tiles[R.tiles.length - 1]?.map;
    // early in the term, the free space shows what helps now (J14)
    $(".r3-term", pane)?.remove(); $(".r3-termhead", pane)?.remove();
    const rows = Math.ceil(list.length / cols), top = 116 + rows * (mh + 70) - 4;
    pane.append(h(`<div class="r3-termhead"><b class="serif">${esc(S.cls.name)}</b><span>${R.sessions.length} ${R.sessions.length === 1 ? "lecture" : "lectures"} so far · the whole term on one canvas</span></div>`));
    if (R.sessions.length < 8) pane.append(termCards(top));
  }
  function zoomFrame(z) {
    const stage = $(".r3-stage"), surf = $(".r3-stage > .surface"); if (!stage || !surf || !R.W) return;
    const a = clamp01(z), b = clamp01(z - 1), W = R.W;
    // the lecture's desk: steps back under the row, then shrinks into its own tile on the term canvas
    let s, x, y, op = 1;
    if (z <= 1) { s = 1 - 0.38 * a; x = (W - W * s) / 2; y = 176 * a; }
    else { const c = R.cur || { x: W / 2, y: 100, w: 200 }, s1 = 0.62, x1 = (W - W * s1) / 2;
      s = s1 + (c.w / W - s1) * b; x = x1 + (c.x - x1) * b; y = 176 + (c.y - 176) * b; op = 1 - smooth((b - 0.35) / 0.5); }
    surf.style.transform = z > 0.0005 ? `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${s.toFixed(4)})` : "";
    surf.style.opacity = op < 1 ? op.toFixed(3) : "";
    stage.classList.toggle("stepped", z > 0.02);
    for (const T of R.tiles || []) {
      const { t, map, row, i } = T, l = t._lbl;
      let tx, ty, sc, o, lx, ly;
      const stag = (v) => smooth(v * 1.35 - i * 0.06);
      if (z <= 1) { tx = row.x; ty = row.y - 12 * (1 - a); sc = row.w / map.w; o = row.off ? 0 : stag(a); lx = row.x; ly = row.y + row.h + 8; }
      else { const from = row.off ? map : row; tx = from.x + (map.x - from.x) * b; ty = from.y + (map.y - from.y) * b; sc = from.w / map.w + (1 - from.w / map.w) * b;
        o = row.off || i >= 6 ? stag(b) : 1; lx = tx; ly = ty + (row.off ? -64 : (row.h + 8) + (-64 - row.h - 8) * b); }
      t.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(4)})`;
      t.style.opacity = o.toFixed(3); l.style.transform = `translate3d(${lx.toFixed(2)}px, ${ly.toFixed(2)}px, 0)`; l.style.opacity = o.toFixed(3);
      l.classList.toggle("full", b > 0.5);
    }
    const tc = smooth((b - 0.45) / 0.55);
    for (const el of $$(".r3-term, .r3-termhead", stage)) { el.style.opacity = tc.toFixed(3); el.style.transform = `translate3d(0, ${((1 - tc) * 16).toFixed(1)}px, 0)`; el.style.visibility = tc > 0.01 ? "visible" : "hidden"; }
    const dock = $(".r3-stage .dock"); if (dock) dock.style.opacity = (1 - smooth(a * 2)).toFixed(3);
    // the zoom control's thumb rides the same value
    thumbFrame(z);
  }
  // geometry is read once (layoutZoom / resize), never inside a frame, so a frame only writes
  function measureStops() {
    const btns = $$(".r3-stops button"), thumb = $(".r3-stops .thumb"); if (btns.length !== 3 || !thumb) return;
    R.stops = btns.map((b) => [b.offsetLeft, b.offsetWidth]); R.stopsW = R.stops[0][1];
    thumb.style.width = `${R.stopsW}px`; R.stopBtns = btns; R.thumb = thumb; R.thumbOn = null;
  }
  function thumbFrame(z) {
    if (!R.stops) measureStops(); if (!R.stops) return;
    const i0 = Math.max(0, Math.min(1, Math.floor(z))), f = z - i0, A = R.stops[i0], B = R.stops[i0 + 1];
    const bx = A[0] + (B[0] - A[0]) * f, bw = A[1] + (B[1] - A[1]) * f;
    R.thumb.style.transform = `translate3d(${bx.toFixed(2)}px, 0, 0) scaleX(${(bw / R.stopsW).toFixed(4)})`;
    const on = Math.round(z); if (on !== R.thumbOn) { R.thumbOn = on; R.stopBtns.forEach((x, k) => x.classList.toggle("on", on === k)); }
  }
  function termCards(top) {
    const X = R.extras || {};
    const drops = R.sessions.reduce((a, s) => a + (s.drop_count || 0), 0), lines = R.sessions.reduce((a, s) => a + (s.segment_count || 0), 0);
    const el = h(`<div class="r3-term" style="top:${top}px">
      ${datesCard(X)}
      ${guideSoon(X) ? `<section class="tc" data-guide="${esc(X.guide?.kind || "none")}"><h4><span class="sph" aria-hidden="true"></span>Study guide${X.guide?.outdated ? ' <span class="r3-badge">Outdated</span>' : ""}</h4>
        <p>${X.guide?.ready || X.guide?.kind === "empty" ? esc(X.guide.line) : `Stash builds it from what the class saves${drops ? ` (${drops} drops so far)` : ""}. It appears here when it's ready.`}</p>
        <p class="sec">${X.guide?.sub ? esc(X.guide.sub) : "The class's own material, never the web."}</p>
        ${X.guide?.ready ? `<button class="btn secondary small" data-r3="guide">${icon("exam", "s")}Open the ${X.guide.full ? "full" : "quick"} guide</button>` : ""}</section>` : ""}
      <section class="tc wide"><h4>${icon("people", "s")}The class's most saved</h4>
        <div class="tops">${(X.top || []).slice(0, 3).map((it) => `<figure><div class="pic">${pic(it)}</div><figcaption class="tab">Saved by ${it.saved_by_count || 0}</figcaption></figure>`).join("")
          || `<p class="sec">${X.top ? "Nothing saved yet. Save a drop and it counts." : "Not on this server yet."}</p>`}</div></section>
      <section class="tc"><h4>${icon("clock", "s")}So far</h4>
        <div class="row"><span>Lectures</span><b class="tab">${R.sessions.length}</b></div><div class="row"><span>Drops</span><b class="tab">${drops}</b></div><div class="row"><span>Transcript lines</span><b class="tab">${lines}</b></div></section>
    </div>`);
    fillImages(el);
    return el;
  }
  // The study-guide card shows only in the 3 weeks before an exam (Jonathan, 22 Nov): an exam date from the dates card
  // (ch_dates) or the guide's own exam list (ch_exams) between today and 21 days ahead.
  function guideSoon(X) {
    const ats = [...(X.dates || []).filter((r) => r.kind === "exam").map((r) => r.at), ...(X.exams || []).filter((e) => e.exam_date).map((e) => new Date(`${e.exam_date}T12:00:00`))];
    return ats.some((at) => { const d = daysLeft(at); return d >= 0 && d <= 21; });
  }
  // ── Dates (build 6): "Next: Quiz 2 · Mon 14 Dec", a countdown, the day-before line, and the rep's paste ───────────
  const textLang = (t) => (/[֐-׿]/.test(t) ? "he" : "en");
  function datesCard(X) {
    if (!X.dates) return `<section class="tc"><h4>${icon("exam", "s")}Dates</h4><p class="sec">Exam dates aren't on this server yet.</p></section>`;
    const k = datesOf(X.dates, { lang: "en" }), when = (r) => [dayLabel(r.at), timeLabel(r), r.place].filter(Boolean).join(" · ");
    return `<section class="tc r3-dates"><h4>${icon("exam", "s")}Dates</h4>
      ${k.tomorrow.length ? `<div class="r3-rem" role="note"><span>${k.tomorrow.map((r) => `Tomorrow: <bdi>${esc(r.title)}</bdi>`).join("<br>")}</span>
        <button class="btn secondary small" data-r3="dates-copy">${icon("share", "s")}Copy for WhatsApp</button></div>` : ""}
      ${k.next ? `<div class="big"><span class="sec">Next</span><b class="serif" dir="auto">${esc(k.next.title)}</b><span class="tab">${esc(when(k.next))} · <b>${esc(k.count)}</b></span></div>` : ""}
      ${k.later.slice(0, 3).map((r) => `<div class="row${r.quiet ? " quiet" : ""}"><span dir="auto">${esc(r.title)}</span><span class="sec tab">${esc(dayLabel(r.at))}</span></div>`).join("")}
      ${!k.next && !k.later.length ? `<p class="sec">No dates yet. ${X.canEditDates ? "Paste the syllabus once: Stash finds every exam, quiz and due date, Moed A and B too." : "The class rep adds them from the syllabus."}</p>` : ""}
      ${X.canEditDates ? `<button class="btn secondary small" data-r3="dates-paste">${icon("plus", "s")}${k.next ? "Paste the syllabus again" : "Paste the syllabus"}</button>` : ""}</section>`;
  }
  async function copyReminder() {
    const k = datesOf(R.extras?.dates || []); if (!k.tomorrow.length) return;
    const text = reminderText(k.tomorrow, { course: S.cls.name, lang: textLang(S.cls.name + k.tomorrow.map((r) => r.title).join("")) });
    try { await navigator.clipboard.writeText(text); toast("Copied. Paste it into the course group."); } catch { toast(text); }
  }
  function pasteDates() {
    let found = null;
    const sc = h(`<div class="scrim open r3-dates-sheet" role="dialog" aria-modal="true" aria-label="Add the exam dates"><div class="sheet">
      <h4>Add the exam dates</h4><p>Paste the whole syllabus, or just the dates. Nothing is added until you press Add.</p>
      <div class="body"><textarea dir="auto" aria-label="The syllabus" maxlength="60000" placeholder="בוחן 2 — 14.12.2026 בשעה 9:00, אולם 2"></textarea></div>
      <div class="acts"><button class="btn secondary" data-x="no">Cancel</button><button class="btn primary" data-x="find">Find the dates</button></div></div></div>`);
    document.body.append(sc); setTimeout(() => $("textarea", sc)?.focus(), 30);
    const body = $(".body", sc), acts = $(".acts", sc);
    const draw = () => {
      const n = found.filter((r) => r.on).length;
      body.innerHTML = found.map((r, i) => `<label class="r3-drow"><input type="checkbox" data-i="${i}" ${r.on ? "checked" : ""}><span><b dir="auto">${esc(r.title)}</b>
        <small>${r.kind === "deadline" ? "Due" : "Exam"} · ${esc([dayLabel(r.at), timeLabel(r), r.place].filter(Boolean).join(" · "))}</small></span></label>`).join("");
      acts.innerHTML = `<button class="btn secondary" data-x="no">Cancel</button><button class="btn primary" data-x="add" ${n ? "" : "disabled"}>Add ${n}</button>`;
    };
    sc.addEventListener("change", (e) => { const i = e.target.dataset?.i; if (i != null && found) { found[+i].on = e.target.checked; draw(); } });
    sc.addEventListener("click", async (e) => {
      const x = e.target.closest("[data-x]")?.dataset.x;
      if (x === "no" || e.target === sc) return sc.remove();
      if (x === "find") {
        const rows = (await fromSyllabus($("textarea", sc).value).catch(() => [])).filter((r) => upcoming([r]).length);
        if (!rows.length) return toast("No exam or due dates found. Paste the part with the dates.");
        found = rows.map((r) => ({ ...r, on: true })); draw();
      }
      if (x === "add") {
        const picked = found.filter((r) => r.on);
        const r = await S.be.call("ch_dates_save", { p_class: S.cls.class_id, p_dates: toSave(picked) }).catch(() => ({ status: "error" }));
        if (r.status !== "ok") return toast(r.status === "slow_down" ? "Too many changes just now. Try again in a few minutes." : "Couldn't add the dates");
        sc.remove(); R.extras = await loadExtras(); layoutZoom(); zoomFrame(Z.x); toast(`Added ${r.saved} for the whole class`);
      }
    });
  }

  // ── Stash bar: Ask = ask-ui.js (the Mac's AI, J2); Catch me up and Recap work here ────────────────────────────────────
  function bubbleMotion(b, btn, open) {
    const r = b.getBoundingClientRect(), o = btn?.getBoundingClientRect();
    const dx = o ? o.left + o.width / 2 - (r.left + r.width / 2) : 0, dy = o ? o.top + o.height / 2 - (r.top + r.height / 2) : 8;
    const from = reduce() ? { opacity: 0, transform: "translateX(-50%)" } : { opacity: 0, transform: `translate(calc(-50% + ${dx.toFixed(1)}px), ${dy.toFixed(1)}px) scale(.2)` };
    const to = { opacity: 1, transform: "translateX(-50%)" };
    const k = open ? [from, to] : [to, from];
    return b.animate(k, reduce() ? { duration: 160, easing: "ease-out" } : { duration: open ? springMs(0.38) : 220, easing: open ? EASE : "cubic-bezier(.4, 0, 1, 1)" });
  }
  function closeBubble() {
    const b = $(".r3-bubble"); if (!b || b.dataset.open === "0") return;
    b.dataset.open = "0"; bubbleMotion(b, $('[data-r3="catchup"]'), false).finished.then(() => b.remove(), () => b.remove());
  }
  async function catchUp(btn) {
    if ($(".r3-bubble[data-open='1']")) return closeBubble();   // the same button closes it, along the same path
    $(".r3-bubble")?.remove();
    const live = (S.sync?.view?.session || S.session)?.state === "live" && S.sync?.sessionId;
    if (!live) return toast("Catch me up works while a lecture is live. After class, open the Recap.");
    btn?.setAttribute("aria-busy", "true");
    const sph = $(".r3-stash .sph")?.firstChild?._sphere; sph?.work?.();
    const r = await S.be.call("ch_live_catchup", { p_session: S.sync.sessionId, p_since: new Date(Date.now() - 5 * 60000).toISOString() }).catch(() => null);
    btn?.removeAttribute("aria-busy"); sph?.done?.();
    if (!r) return toast("Couldn't catch up just now");
    const who = [...new Set((r.drops || []).map((d) => d.dropped_by?.name).filter(Boolean))];
    const lines = (r.segments || []).slice(-3);
    const b = h(`<div class="r3-bubble" role="dialog" aria-label="While you were away"><div class="hd"><span class="sph" aria-hidden="true"></span><b>While you were away</b>
      <span class="sec tab">${stamp(r.since_ms)} – ${stamp(r.now_ms)}</span><span class="only">${icon("lock", "xs")}Only you</span><button class="iconbtn" aria-label="Close">${icon("close", "s")}</button></div>
      ${lines.length ? `<div class="said">${lines.map((l) => `<p dir="auto"><time class="tab">${stamp(l.t_ms)}</time>${esc(l.text)}</p>`).join("")}</div>` : `<p class="sec">No transcript in these minutes.</p>`}
      <p class="sec">${(r.drops || []).length ? `${r.drops.length} new ${r.drops.length === 1 ? "drop" : "drops"}${who.length ? ` from ${esc(who.slice(0, 3).join(", "))}` : ""}.` : "No new drops."} Nothing here is shared.</p></div>`);
    b.dataset.open = "1";
    $("button", b).addEventListener("click", closeBubble);
    $(".r3-stage").append(b);
    bubbleMotion(b, btn, true);
    $("button", b).focus({ preventScroll: true });
  }

  // ── a big desktop, not an endless canvas (J20): everything you have, plus a margin; canvas.js keeps the camera on it
  function bounds() {
    const objs = (S.cv?.C.objs || []).filter((o) => o.type !== "conn");
    const all = [R.sheet, ...objs]; if (!all.length) return null;
    const x = Math.min(...all.map((o) => o.x)), y = Math.min(...all.map((o) => o.y));
    return { x, y, w: Math.max(...all.map((o) => o.x + o.w)) - x, h: Math.max(...all.map((o) => o.y + o.h)) - y };
  }

  // ── our own menu (right-click, the "+"): opens from the pointer on the shared spring, keyboard-driven, never the
  //    browser's. Text you are typing in keeps the system menu (paste, spelling).
  function menu(x, y, items) {
    closeMenu(true);
    const m = h(`<div class="r3-menu" role="menu">${items.map((it, i) => it === "-" ? `<hr>`
      : it.swatches ? `<div class="sw" role="group" aria-label="Colour">${it.swatches.map((c) => `<button role="menuitemradio" aria-checked="${c === it.on}" data-i="${i}" data-c="${c}" style="--c:var(--${c})" aria-label="Colour: ${({ butter: "yellow", coral: "coral", sky: "blue" })[c] || c}" title="Colour: ${({ butter: "yellow", coral: "coral", sky: "blue" })[c] || c}"></button>`).join("")}</div>`
      : `<button role="menuitem" data-i="${i}">${it.icon ? icon(it.icon, "s") : `<i class="sp"></i>`}<span>${esc(it.label)}</span>${it.kbd ? `<kbd>${it.kbd}</kbd>` : ""}</button>`).join("")}</div>`);
    document.body.append(m);
    const r = m.getBoundingClientRect(), left = Math.max(8, Math.min(x, innerWidth - r.width - 8)), top = y + r.height > innerHeight - 8 ? Math.max(8, y - r.height) : y;
    Object.assign(m.style, { left: `${left}px`, top: `${top}px`, transformOrigin: `${x - left}px ${y - top}px` });
    m.animate(reduce() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "scale(.94)" }, { opacity: 1, transform: "none" }],
      { duration: reduce() ? 120 : springMs(0.28), easing: reduce() ? "ease-out" : EASE });
    m.addEventListener("pointerdown", (e) => e.stopPropagation());
    m.addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (!b) return; const it = items[+b.dataset.i]; closeMenu(); it.swatches ? it.pick(b.dataset.c) : it.run(); });
    m.addEventListener("keydown", (e) => {
      const bs = $$("button", m), i = bs.indexOf(document.activeElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); bs[(i + (e.key === "ArrowDown" ? 1 : -1) + bs.length) % bs.length].focus(); }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeMenu(); }
    });
    $("button", m)?.focus({ preventScroll: true });
    R.menu = m;
  }
  function closeMenu(now) {
    const m = R.menu; if (!m) return; R.menu = null;
    if (now || reduce()) return m.remove();
    m.animate([{ opacity: 1 }, { opacity: 0, transform: "scale(.98)" }], { duration: 110, easing: "ease-in" }).finished.then(() => m.remove(), () => m.remove());
  }
  // a note, shape or text on the class whiteboard, at a point on screen, ready to type in
  function create(kind, cx, cy) {
    const p = S.cv.toWorld(cx, cy), d = { sticky: [160, 140], text: [180, 32], shape: [140, 56] }[kind];
    const o = S.cv.add({ id: crypto.randomUUID(), type: kind, x: Math.round(p.x - d[0] / 2), y: Math.round(p.y - d[1] / 2), w: d[0], h: d[1], text: "",
      ...(kind === "sticky" ? { fill: S.cv.C.lastFill || "butter" } : kind === "shape" ? { fill: "sky", style: "rect" } : {}), scope: "class", by: S.me.name },
      { sticky: "Sticky note", text: "Text", shape: "Shape" }[kind]);
    S.cv.select(o.id); S.cv.edit(o.id);
  }
  const addItems = (cx, cy) => [
    { label: "Note", icon: "note", kbd: "S", run: () => create("sticky", cx, cy) },
    { label: "Shape", icon: "rect", kbd: "R", run: () => create("shape", cx, cy) },
    { label: "Text", icon: "text", kbd: "T", run: () => create("text", cx, cy) }];
  const copy = (text, what = "Copied") => navigator.clipboard?.writeText(text).then(() => toast(what), () => toast("Couldn't copy: your browser didn't allow it"));
  // a line of text as a note on the class whiteboard, in the middle of what you see
  function noteFrom(text) {
    const r = $(".surface").getBoundingClientRect(), p = S.cv.toWorld(r.left + r.width / 2, r.top + r.height / 2);
    S.cv.add({ id: crypto.randomUUID(), type: "sticky", x: Math.round(p.x - 90), y: Math.round(p.y - 70), w: 180, h: 140, text: text.slice(0, 400), fill: "sky", scope: "class", by: S.me.name }, "Sticky note");
    if (R.zoom) setZoom(0); toast("Put on the whiteboard for the class");
  }
  // the top bar's menu (right-click on it, or its "⋯" where there is one)
  function barItems() {
    const b = (a) => $(`.deskbar [data-act="${a}"]`), more = api.practiceItems?.() || [];
    return [...(b("start") ? [{ label: "Start a lecture", icon: "play", run: () => b("start").click() }] : []),
      ...(b("end") ? [{ label: "End this lecture", icon: "close", run: () => b("end").click() }] : []),
      { label: "Invite someone to the class", icon: "people", run: () => api.inviteSheet() }, ...(more.length ? ["-", ...more] : [])];
  }
  // every surface has our own menu (J20): what you can do with the thing under the pointer, said plainly
  function contextItems(e) {
    const t = e.target;
    // the transcript: a line, or the window
    const line = t.closest(".tx .line");
    if (line) { const text = $("p", line)?.textContent || "", at = $("time", line)?.textContent || "";
      return [{ label: "Copy this line", icon: "paste", run: () => copy(`${at}  ${text}`) },
        { label: "Put it on the whiteboard", icon: "board", run: () => noteFrom(text) }, "-",
        { label: "Copy the whole transcript", icon: "transcript", run: () => copy(S.lines.slice().sort((a, b) => a.t_ms - b.t_ms).map((l) => `${stamp(l.t_ms)}  ${l.text}`).join("\n"), "Transcript copied") }]; }
    const recapBody = t.closest('[data-win="recap"] .win-body');
    if (recapBody) return [{ label: "Copy the recap", icon: "paste", run: () => copy(recapBody.innerText.trim(), "Recap copied") },
      { label: "Put the recap on the whiteboard", icon: "board", run: () => noteFrom(recapBody.innerText.trim()) }];
    // the Stash bar
    if (t.closest(".r3-stash")) return [{ label: "Catch me up on the last 5 minutes", icon: "clock", run: () => catchUp($('[data-r3="catchup"]')) },
      { label: "Open the recap", icon: "note", run: () => api.recapWin() }, "-",
      S.askUI?.on ? { label: "Summarize this lecture", icon: "note", run: () => S.askUI.ask("Summarize this lecture") }
        : { label: "Ask Stash: works in Stash on your Mac", icon: "info", run: () => toast("Asking Stash answers on your own Mac, in the Stash app. Catch me up and the recap work here.") }];
    // people (the window, the faces in the bar, the sidebar row)
    if (t.closest('[data-win="people"] .win-body, #faces, [data-r3="win:people"]'))
      return [{ label: "Invite someone to the class", icon: "people", run: () => api.inviteSheet() },
        { label: "Show who's here", icon: "people", run: () => openWin("people") }];
    // the sidebar: lectures, the course, the desk rows
    const lesson = t.closest(".r3-side .lesson");
    if (lesson) return [{ label: "Open this lecture", icon: "board", run: () => lesson.click() }, { label: "See all the lectures side by side", icon: "layout", run: () => setZoom(1) }];
    if (t.closest(".r3-side .course-head")) return [{ label: "Invite someone to the class", icon: "people", run: () => api.inviteSheet() },
      { label: "See the whole term", icon: "calendar", run: () => setZoom(2) }];
    const row = t.closest(".r3-side .r3-row");
    if (row) return [{ label: `Open ${$("span", row)?.textContent.trim() || "it"} on my desktop`, icon: "board", run: () => row.click() }];
    if (t.closest(".r3-side")) return [{ label: "Hide the sidebar", icon: "sidebar", kbd: "⌃⌘S", run: () => toggleSide(true) }, "-", { label: "Tidy my desktop", icon: "layout", run: tidy }, { label: "Back to all classes", icon: "back", run: () => $('.r3-side [data-act="classes"]')?.click() }];
    // the top bar
    if (t.closest(".deskbar")) return barItems();
    // the term view, and the lectures side by side (around the tiles)
    if (t.closest(".r3-term, .r3-termhead") || (t.closest(".r3-zoom") && !t.closest(".r3-tile")))
      return [{ label: "Back to the lecture", icon: "back", run: () => setZoom(0) },
        R.zoom === 2 ? { label: "The lectures side by side", icon: "layout", run: () => setZoom(1) } : { label: "The whole term", icon: "calendar", run: () => setZoom(2) },
        ...(R.zoom === 2 && R.extras?.exams ? ["-", { label: "Add an exam date", icon: "exam", run: addExam }] : [])];
    // the Shelf around the cards
    if (t.closest(".r3-shelf") && !t.closest(".r3-card")) {
      const live = (S.sync?.view?.session || S.session)?.state === "live" && S.sync?.sessionId;
      return live ? [{ label: "Add a picture for the class", icon: "photo", run: () => $("#pick")?.click() },
        { label: "Paste from the clipboard (⌘V)", icon: "paste", run: () => toast("Press ⌘V anywhere on the desk: what you copied lands here for the class") }]
        : [{ label: "Drops land here during a live lecture", icon: "info", run: () => {} }];
    }
    const card = t.closest(".r3-card[data-drop]");
    if (card) { const d = S.drops.find((x) => String(x.drop_id) === card.dataset.drop); if (!d) return null; const it = d.item || {};
      const text = it.url || it.body || it.title || "";
      return [{ label: "Put on the whiteboard", icon: "board", run: () => { const r = $(".surface").getBoundingClientRect(), p = S.cv.toWorld(r.left + r.width / 2, r.top + r.height / 2);
          S.cv.add({ id: crypto.randomUUID(), type: "pin", item: d.item, drop_id: d.drop_id, x: Math.round(p.x - 75), y: Math.round(p.y - 60), w: 150, h: 120, scope: "class", by: S.me.name }, "Put on the board"); } },
        ...(text ? [{ label: it.url ? "Copy link" : "Copy text", icon: "paste", run: () => navigator.clipboard?.writeText(text).then(() => toast("Copied"), () => toast("Couldn't copy")) }] : []),
        // a classmate's link opens only when it is a web address (never javascript:, data: or another app's scheme)
        ...(webLink(it.url) ? [{ label: "Open link", icon: "link", run: () => open(webLink(it.url), "_blank", "noopener,noreferrer") }] : []),
        ...(it.kind === "file" && it.file?.path ? [{ label: "Open the file", icon: "open", run: async () => { const u = await S.be.fileUrl(it.file.path); if (u) open(u, "_blank", "noopener"); else toast("Couldn't open it"); } }] : [])]; }
    const tile = t.closest(".r3-tile[data-tile]");
    if (tile && tile.dataset.tile !== "next") return [{ label: "Open this lecture", icon: "board", run: () => tile.click() }];
    if (!t.closest(".r3-stage > .surface")) return null;
    const hit = t.closest("[data-obj]"), o = hit && S.cv.get(hit.dataset.obj);
    if (o?.type === "icon") return [{ label: "Open", icon: "board", run: () => openIcon(o.icon) }, "-", { label: "Tidy my desktop", icon: "layout", run: tidy }];
    if (o?.type === "win") return [{ label: "Close window", icon: "close", run: () => $(".x", hit)?.click() }, "-", { label: "Tidy my desktop", icon: "layout", run: tidy }];
    if (o && ["sticky", "shape", "text", "pin", "frame"].includes(o.type)) {
      S.cv.select(o.id);
      const recolour = (c) => { const before = S.cv.begin(); o.fill = c; if (o.type === "sticky") S.cv.C.lastFill = c; S.cv.draw(o); S.cv.commit(before, "Colour"); };
      return [...(o.type !== "pin" ? [{ label: "Edit text", icon: "text", kbd: "↵", run: () => S.cv.edit(o.id) }] : []),
        ...(o.type === "sticky" || o.type === "shape" ? [{ swatches: ["butter", "coral", "sky"], on: o.fill, pick: recolour }] : []),
        { label: "Duplicate", icon: "plus", kbd: "⌘D", run: () => S.cv.duplicate([o]) }, "-",
        { label: o.type === "pin" ? "Take off the whiteboard" : "Delete", icon: "trash", kbd: "⌫", run: () => { S.cv.select(o.id); S.cv.del(); } }];
    }
    return [...addItems(e.clientX, e.clientY), "-",
      { label: "Fit the desk", icon: "layout", run: () => home(reduce() ? 0 : 420) },
      { label: "Zoom out to the lectures", icon: "minus", run: () => setZoom(1) },
      ...(sideOff() ? [{ label: "Show the sidebar", icon: "sidebar", kbd: "⌃⌘S", run: () => toggleSide(false) }] : [])];
  }

  let sleepT = 0;
  function wakeTools(holdMs = 0) { clearTimeout(sleepT); $(".r3-stage")?.classList.add("tools-on"); if (holdMs) sleepTools(holdMs); }
  function sleepTools(ms = 700) {
    clearTimeout(sleepT);
    sleepT = setTimeout(() => {
      const st = $(".r3-stage"), dock = $(".r3-stage .dock"); if (!st) return;
      if (dock?.matches(":hover, :focus-within") || (S.cv && S.cv.C.tool !== "select") || (R.px != null && R.px - st.getBoundingClientRect().left < 64 && st.matches(":hover"))) return;
      st.classList.remove("tools-on");
    }, ms);
  }

  // ── wiring ────────────────────────────────────────────────────────────────────────────────────────────────────
  function wire(root) {
    // The canvas captures the pointer while you press, so a double-click lands on the canvas itself (which would make
    // a sticky). Catch it first, on the way down, and open the desk icon under the pointer instead.
    $(".r3-stage", root)?.addEventListener("dblclick", (e) => {
      const ic = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.classList?.contains("r3-icon"));
      if (!ic) return;
      e.stopPropagation(); e.preventDefault(); openIcon(ic.dataset.icon);
    }, true);
    root.addEventListener("click", (e) => {
      const z = e.target.closest("[data-zoom]"); if (z && z.closest(".r3-stops")) return setZoom(+z.dataset.zoom);
      const a = e.target.closest("[data-r3]")?.dataset.r3; if (!a) return;
      if (a === "catchup") return catchUp(e.target.closest("button"));
      if (a === "recap") return api.recapWin();
      if (a === "tidy") return tidy();
      if (a === "side") return toggleSide();
      if (a === "tools") return wakeTools(2400);
      if (a === "more") { const b = e.target.closest("button").getBoundingClientRect(); return menu(b.right - 240, b.bottom + 6, barItems()); }
      if (a === "add") { const b = e.target.closest("button").getBoundingClientRect(); const r = $(".surface").getBoundingClientRect();
        const its = addItems(r.left + r.width / 2, r.top + r.height / 2); return menu(b.left, b.top - 8 - its.length * 34, its); }
      if (a === "dates-paste") return pasteDates();
      if (a === "dates-copy") return copyReminder();
      if (a === "guide") return guideSheet({ S, h, esc, toast, icon });
      if (a.startsWith("win:")) { setZoom(0); return openWin(a.slice(4)); }
    });
    $(".r3-stash", root)?.addEventListener("submit", (e) => { e.preventDefault(); const i = $("input", e.target);
      if (i.value.trim()) S.askUI?.on ? S.askUI.ask(i.value) : toast("Asking Stash works in Stash on the Mac for now: it answers on your own computer."); i.value = ""; });
    measureStops(); thumbFrame(Z.x);
    // right-click: our menu on the desk, the Shelf and the lectures; text you are typing in keeps the system one
    root.addEventListener("contextmenu", (e) => {
      if (e.target.closest("input, textarea, [contenteditable=true]")) return;
      e.preventDefault(); const its = contextItems(e); if (its?.length) menu(e.clientX, e.clientY, its); else closeMenu();
    });
    // pinch on the lectures or the term: in = into the lecture under your fingers (or the one you're in), out = one stop
    // out. One step per pinch: the rest of a pinch that already stepped (here or on the canvas) is ignored.
    const pane = $(".r3-zoom", root);
    let wz = 0, wt = 0, silent = false;
    pane?.addEventListener("wheel", (e) => {
      if (!(e.ctrlKey || e.metaKey) || !R.zoom) return; e.preventDefault();
      const now = performance.now();
      if (now - wt > 250) { wz = 0; silent = now < (R.wlock || 0); } wt = now;
      if (silent || R.portal) return;
      wz += e.deltaY;
      if (wz < -24) { silent = true; zoomInHere(e.clientX, e.clientY); }
      else if (wz > 36) { silent = true; if (R.zoom === 1) setZoom(2); }
    }, { passive: false });
    let gdone = false;
    pane?.addEventListener("gesturestart", (e) => { if (!R.zoom) return; e.preventDefault(); gdone = performance.now() < (R.wlock || 0); });
    pane?.addEventListener("gesturechange", (e) => { if (!R.zoom || gdone) return; e.preventDefault();
      if (e.scale > 1.12) { gdone = true; zoomInHere(e.clientX, e.clientY); } else if (e.scale < 0.88 && R.zoom === 1) { gdone = true; setZoom(2); } });
    // the board tools rest out of sight: they slide in when the pointer comes near the left edge, while a tool other than
    // Select is on, when one of their keys is pressed, or when they have keyboard focus (CSS). Touch: tap the little tab.
    const stage = $(".r3-stage", root), surf = $(".r3-stage > .surface", root);
    if (stage && !$(".r3-toolstab", stage)) stage.append(h(`<button type="button" class="r3-toolstab" data-r3="tools" aria-label="Show the board tools" title="Board tools"></button>`));
    stage?.addEventListener("pointermove", (e) => {
      R.px = e.clientX; R.py = e.clientY;
      if (e.pointerType === "touch" || e.buttons) return;
      const x = e.clientX - stage.getBoundingClientRect().left;
      if (x < 64 && !R.zoom) wakeTools(); else if (stage.classList.contains("tools-on")) sleepTools(700);
    });
    stage?.addEventListener("pointerleave", () => sleepTools(700));
    if (surf) new MutationObserver(() => { if (surf.dataset.tool && surf.dataset.tool !== "select") wakeTools(); else sleepTools(900); })
      .observe(surf, { attributes: true, attributeFilter: ["data-tool"] });
    if (!R.keys) { R.keys = true;
      addEventListener("pointerdown", (e) => { if (R.menu && !e.target.closest?.(".r3-menu")) closeMenu(); }, true);
      addEventListener("blur", () => closeMenu(true));
      let rz = 0; addEventListener("resize", () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { measureStops(); if (Z.x > 0.0005) layoutZoom(); zoomFrame(Z.x); }); });
      addEventListener("keydown", (e) => {
        if (!$(".r3-app") || e.target.closest?.("input, textarea, [contenteditable=true]")) return;
        const cmd = e.metaKey || e.ctrlKey, stop = () => { e.preventDefault(); e.stopPropagation(); };
        if ((e.metaKey && e.ctrlKey && e.code === "KeyS") || (cmd && e.key === "\\")) { stop(); return toggleSide(); }
        if (R.zoom && cmd && !e.altKey) {
          if (e.key === "=" || e.key === "+") { stop(); return zoomInHere(R.px, R.py); }
          if (e.key === "-") { stop(); if (R.zoom === 1) setZoom(2); return; }
          if (e.key === "0") { stop(); return setZoom(0); }
        }
        if (!cmd && !e.altKey && !R.zoom && /^[vhsrtcf?]$/i.test(e.key)) wakeTools(1800);
      }, true);
      addEventListener("keydown", (e) => {
      if (e.target.closest?.("input, textarea, [contenteditable=true]")) return;
      if (e.key === "Escape" && $(".r3-bubble[data-open='1']")) { e.preventDefault(); return closeBubble(); }
      if (e.key === "Escape" && R.zoom) { e.preventDefault(); setZoom(0); }
    }); }
    // one sphere in the Stash bar, one in the study-guide card (still: nothing animates at rest)
    requestAnimationFrame(() => { for (const el of $$(".r3-stash .sph", root)) if (!el.firstChild) { const sp = api.sphere(22); sp.cv._sphere = sp; el.append(sp.cv); } });
  }

  return { shell, deskMain, side, bar, sheet, mine, home, iconEl, fillWin, shelf, wire, setZoom, bounds, toggleSide, zoomInto, winSpot,
    loadSessions: async () => { RQ.follow(); await loadSessions(); bar(); sheet(); }, requests: RQ };
}
