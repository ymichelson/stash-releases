// The desk as a whiteboard canvas — pan and zoom, move anything, select many, snap with smart guides, align and
// distribute, sticky notes, shapes, text, sections, connectors that follow, undo/redo, shortcuts, a minimap and
// classmates' cursors. Behaviour studied from FigJam, Miro, tldraw and Apple Freeform (no code or assets copied).
//
// Two kinds of thing live on it (DESKTOP-DIRECTION.md "the desk is the class's, the arrangement is yours"):
//   · yours  — windows and desk icons: where they sit is personal (saved per person, never shared)
//   · class  — board objects (sections, stickies, shapes, text, pinned drops, connectors): everyone sees the same
//              board. A board object can be made "Only you" (a private note); it then always shows a lock.
// The app gives `render(obj)` for windows, icons and pins; this file draws the rest.

import { icon } from "./art.js";
import { mover } from "./motion.js";

const $ = (s, r = document) => r.querySelector(s);
const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const BOARD = new Set(["frame", "sticky", "shape", "text", "pin"]);
const RESIZABLE = new Set(["frame", "sticky", "shape", "text", "pin", "win"]);
const FILLS = ["butter", "coral", "sky", "well"];
const MINZ = 0.2, MAXZ = 4;
const FILL_NAMES = { butter: "yellow", coral: "coral", sky: "blue", well: "grey", white: "white" };

export function createCanvas(host, { render, onChange = () => {}, onSelect = () => {}, onAsk = () => {}, fast = () => false, me = "You", history = null, bounds = null, onPinchOut = null }) {
  // bounds: () => {x, y, w, h} in world units — a big desk, bigger than the window, not an endless canvas
  // (classhub/DECISIONS.md J20 + correction): pan and zoom freely inside it; past an edge it gives like a rubber band
  // and springs back when you let go; zoom stops at "all of it, with room" and at 250 %.
  // onPinchOut: called when you pinch out past that (the r3 desk steps out to the lectures side by side).
  // history: no longer used (22 Nov): undo is one stack of per-object patches for everything (see "history" below).
  const world = h(`<div class="canvas"><svg class="conns" aria-hidden="true"><defs>
      <marker id="arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1l8 4-8 4"/></marker>
      <marker id="arrow-s" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1l8 4-8 4"/></marker></defs><g></g></svg></div>`);
  const over = h(`<div class="overlay"><svg class="guides"></svg><div class="marquee"></div><div class="selbox"></div><div class="ports"></div><div class="peers"></div></div>`);
  const ctx = h(`<div class="ctxbar" role="toolbar" aria-label="Selection"></div>`);
  const dock = h(`<div class="dock" role="toolbar" aria-label="Board tools"></div>`);
  const nav = h(`<div class="navi nomap"><div class="minimap" aria-label="Map of the desk"><div class="mm-in"></div><div class="mm-view"></div></div>
    <div class="zoomer"><button class="iconbtn" data-z="map" aria-label="Show or hide the map" title="Map">${icon("layout", "s")}</button><span class="vs"></span>
    <button class="iconbtn" data-z="out" aria-label="Zoom out" title="Zoom out  ⌘−">${icon("minus", "s")}</button>
    <button class="zpct tab" data-z="menu" aria-haspopup="menu" title="Zoom">100%</button>
    <button class="iconbtn" data-z="in" aria-label="Zoom in" title="Zoom in  ⌘+">${icon("plus", "s")}</button></div></div>`);
  host.append(world, over, ctx, dock, nav);
  const conns = $(".conns g", world), guides = $(".guides", over), marquee = $(".marquee", over), selbox = $(".selbox", over), ports = $(".ports", over), peersEl = $(".peers", over);

  const C = { cam: { x: 0, y: 0, z: 1 }, objs: [], sel: new Set(), tool: "select", space: false, clip: null, hist: [], fut: [], editing: null, els: new Map(), hover: null, mapOn: false };
  const get = (id) => C.objs.find((o) => o.id === id);
  const isBoard = (o) => BOARD.has(o.type);

  // ── camera ─────────────────────────────────────────────────────────────────────────────────────────────────
  const PAD = 40;
  function fitZ() { const b = bounds?.(), r = rect(); return b ? Math.min(r.width / (b.w + PAD * 2), r.height / (b.h + PAD * 2)) : MINZ; }
  const zRange = () => { const lo = Math.min(1, fitZ()) * 0.85; return [lo, Math.max(lo, 2.5)]; };
  // how far the camera may go on one axis: the desk's far edge may come to the middle of the window, no further
  function axisRange(size, b0, bs, z) { return [size / 2 - (b0 + bs) * z, size / 2 - b0 * z]; }
  const give = (o, d) => (o * d * 0.55) / (d + 0.55 * o);
  function soft(v, [lo, hi], size) { return v > hi ? hi + give(v - hi, size * 0.3) : v < lo ? lo - give(lo - v, size * 0.3) : v; }
  function hardCam(cam) {
    const b = bounds?.(), r = rect(); if (!b || !r.width) return cam;
    const [zl, zh] = zRange(), z = Math.max(zl, Math.min(zh, cam.z));
    const cl = (v, [lo, hi]) => Math.max(lo, Math.min(hi, v));
    return { z, x: cl(cam.x, axisRange(r.width, b.x, b.w, z)), y: cl(cam.y, axisRange(r.height, b.y, b.h, z)) };
  }
  // a pan in progress: the raw position follows your fingers, what you see gives past the edge
  function panBy(dx, dy) {
    if (!bounds) { C.cam.x += dx; C.cam.y += dy; return; }
    const b = bounds(), r = rect(), z = C.cam.z;
    C.raw ||= { x: C.cam.x, y: C.cam.y }; C.raw.x += dx; C.raw.y += dy;
    C.cam.x = soft(C.raw.x, axisRange(r.width, b.x, b.w, z), r.width); C.cam.y = soft(C.raw.y, axisRange(r.height, b.y, b.h, z), r.height);
  }
  let settleT = 0;
  function settle(ms = 0) {   // let go: spring back inside the desk
    clearTimeout(settleT); settleT = setTimeout(() => { C.raw = null; const to = hardCam(C.cam);
      if (Math.abs(to.x - C.cam.x) + Math.abs(to.y - C.cam.y) + Math.abs(to.z - C.cam.z) > 0.5) glide(to, 380); }, ms);
  }
  function applyCam() {
    if (bounds && !C.raw && !camAnim && !C.loose) Object.assign(C.cam, hardCam(C.cam));
    const { x, y, z } = C.cam;
    world.style.transform = `translate(${x}px, ${y}px) scale(${z})`; world.style.setProperty("--z", z);
    const g = 24 * z; host.style.backgroundSize = `${g}px ${g}px`; host.style.backgroundPosition = `${x + g / 2}px ${y + g / 2}px`;
    $(".zpct", nav).textContent = `${Math.round(z * 100)}%`;
    updateSel(); drawMap(); placePeers(); hidePorts();
  }
  const rect = () => host.getBoundingClientRect();
  const toWorld = (cx, cy) => { const r = rect(); return { x: (cx - r.left - C.cam.x) / C.cam.z, y: (cy - r.top - C.cam.y) / C.cam.z }; };
  const toScreen = (wx, wy) => { const r = rect(); return { x: r.left + C.cam.x + wx * C.cam.z, y: r.top + C.cam.y + wy * C.cam.z }; };
  // Zooming out stops once, gently, at "all of your desk": pinching on gives a little (a rubber band) and springs
  // back with a hint. A second pinch-out after that stop (or ⌘− again) steps out to the lectures side by side.
  const P = { pull: 0, armed: 0, t: 0, done: 0 };
  const PULL_GIVE = 0.1, PULL_GO = 0.16, ARMED_MS = 5000;
  function zoomAt(z, cx, cy) { zoomBy(z / C.cam.z, cx, cy); }
  function zoomBy(k, cx, cy) {
    const now = performance.now(), fresh = now - P.t > 240; P.t = now;
    if (bounds && onPinchOut) {
      const lo = zRange()[0];
      if (P.pull > 0 || (k < 1 && C.cam.z <= lo * 1.001)) {
        if (fresh && P.pull > 0) P.pull = 0;
        if (now < P.done) return;                                // the step out already happened in this gesture
        P.pull = Math.max(0, P.pull - Math.log(k));
        if (P.pull > PULL_GO && P.armed && now - P.armed < ARMED_MS) { P.pull = 0; P.armed = 0; P.done = now + 600; glide(hardCam({ ...C.cam, z: lo }), 0); onPinchOut(); return; }
        const give = lo * Math.exp(-(P.pull * PULL_GIVE) / (PULL_GIVE + P.pull));
        if (P.pull > 0) { setZ(give, cx, cy, true); clearTimeout(P.back); P.back = setTimeout(stopHere, 180); return; }
      }
    }
    setZ(Math.max(MINZ, Math.min(MAXZ, C.cam.z * k)), cx, cy); saveSoon();
  }
  function setZ(z, cx, cy, loose = false) {
    const r = rect(), px = cx - r.left, py = cy - r.top;
    C.cam.x = px - (px - C.cam.x) * (z / C.cam.z); C.cam.y = py - (py - C.cam.y) * (z / C.cam.z); C.cam.z = z;
    C.loose = loose; applyCam(); C.loose = false;
  }
  // let go at the stop: spring back to all-of-it and say what one more pinch does
  function stopHere() {
    P.pull = 0; P.armed = performance.now(); glide(hardCam({ ...C.cam }), 320);
    toastish("All of your desk · pinch out again for the lectures");
  }
  let camAnim = 0;
  function glide(to, ms = 420) {
    cancelAnimationFrame(camAnim);
    if (reduce.matches || fast() || !ms) { Object.assign(C.cam, to); applyCam(); saveSoon(); return Promise.resolve(); }
    const from = { ...C.cam }, t0 = performance.now();
    // zoom moves in log space so it feels even; position follows an ease-out (the camera arrives, it doesn't bounce)
    return new Promise((res) => { const step = (now) => {
      const p = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - p, 3), lz = Math.log(from.z) + (Math.log(to.z) - Math.log(from.z)) * e;
      C.cam.z = Math.exp(lz); C.cam.x = from.x + (to.x - from.x) * e; C.cam.y = from.y + (to.y - from.y) * e; C.loose = p < 1; applyCam(); C.loose = false;
      if (p < 1) camAnim = requestAnimationFrame(step); else { camAnim = 0; saveSoon(); res(); } }; camAnim = requestAnimationFrame(step); });
  }
  // `right`: room taken by a panel over the desk's right side (Ask Stash), so nothing hides under it
  function camFor(b, pad = 48, maxZ = 1, right = 0) {
    const r = rect(), W = r.width - right, zw = (W - pad * 2) / Math.max(1, b.w), zh = (r.height - pad * 2) / Math.max(1, b.h);
    const z = Math.max(MINZ, Math.min(maxZ, zw, zh));
    return { z, x: W / 2 - (b.x + b.w / 2) * z, y: r.height / 2 - (b.y + b.h / 2) * z };
  }
  const fitTo = (list, o = {}) => { const b = bbox(list.filter(Boolean)); return b ? glide(camFor(b, o.pad ?? 40, o.maxZ ?? 1, o.right ?? 0), o.ms ?? 460) : Promise.resolve(); };
  const fitAll = (ms) => fitTo(C.objs.filter((o) => o.type !== "conn"), { ms });

  // ── objects ────────────────────────────────────────────────────────────────────────────────────────────────
  const bbox = (list) => { if (!list.length) return null; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const o of list) { if (o.type === "conn") continue; x0 = Math.min(x0, o.x); y0 = Math.min(y0, o.y); x1 = Math.max(x1, o.x + o.w); y1 = Math.max(y1, o.y + o.h); }
    return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };
  const Z = { icon: 1, frame: 2, text: 4, shape: 5, sticky: 6, pin: 7 };   // your icons sit under the board, windows float above it
  function draw(o) {
    let el = C.els.get(o.id);
    const fresh = !el || (isBoard(o) && el.dataset.v !== ver(o));
    if (fresh) {
      const nel = o.type === "win" || o.type === "icon" || o.type === "pin" ? render(o) : boardEl(o);
      nel.dataset.obj = o.id; nel.dataset.v = ver(o);
      if (o.type === "pin" || isBoard(o)) nel.classList.add("bobj", "b-" + o.type);
      if (isBoard(o)) addScope(nel, o);
      if (el) el.replaceWith(nel); else world.append(nel);
      el = nel; C.els.set(o.id, el);
    }
    const b = C.base?.get(o.id);   // mid-drag: stay put in layout, ride a translate
    Object.assign(el.style, { left: (b ? b[0] : o.x) + "px", top: (b ? b[1] : o.y) + "px", width: o.w + "px", height: o.h + "px",
      translate: b ? `${o.x - b[0]}px ${o.y - b[1]}px` : "", zIndex: o.type === "win" ? 20 + (o.z || 0) : Z[o.type] ?? 3 });
    el.classList.toggle("picked", C.sel.has(o.id)); el.classList.toggle("private", o.scope === "me");
    return el;
  }
  const ver = (o) => JSON.stringify([o.text, o.fill, o.scope, o.html, o.style, o.by]);
  function addScope(el, o) {
    if (o.type === "frame") return;
    el.append(h(o.scope === "me" ? `<span class="oscope me">${icon("lock", "xs")}Only you</span>` : `<span class="oscope">${icon("people", "xs")}Class</span>`));
  }
  function boardEl(o) {
    if (o.type === "frame") return h(`<section class="frame" aria-label="${esc(o.text)}"><header class="frame-title">${icon("board", "s")}<b>${esc(o.text)}</b>
      <span class="scope">${icon("people", "xs")}Class</span>${o.by ? `<span class="by">${esc(o.by)}</span>` : ""}</header></section>`);
    if (o.type === "sticky") return h(`<div class="sticky fill-${o.fill || "butter"}"><div class="txt" dir="auto">${o.html || esc(o.text)}</div>${o.by ? `<span class="who">${esc(o.by)}</span>` : ""}</div>`);
    if (o.type === "shape") return h(`<div class="shape ${o.style || "pill"} fill-${o.fill || "sky"}"><div class="txt" dir="auto">${esc(o.text)}</div></div>`);
    return h(`<div class="text ${o.style || ""}"><div class="txt" dir="auto">${esc(o.text)}</div>${o.style === "headline" ? `<svg class="under" viewBox="0 0 200 10" preserveAspectRatio="none"><path d="M2 5c50 4 120 4 196-2"/></svg>` : ""}</div>`);
  }
  function drawAll() {
    for (const [id, el] of C.els) if (!get(id)) { el.remove(); C.els.delete(id); }
    for (const o of C.objs) if (o.type !== "conn") draw(o);
    drawConns(); updateSel(); drawMap();
  }

  // connectors: from side to side, a soft curve, arrow at the end; they follow whatever they join
  function anchors(a, b, fs, ts) {
    const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    const gx = Math.abs(cb.x - ca.x) - (a.w + b.w) / 2, gy = Math.abs(cb.y - ca.y) - (a.h + b.h) / 2;
    const horiz = gx > gy;
    fs ||= horiz ? (cb.x > ca.x ? "r" : "l") : (cb.y > ca.y ? "b" : "t");
    ts ||= horiz ? (cb.x > ca.x ? "l" : "r") : (cb.y > ca.y ? "t" : "b");
    const pt = (o, s) => ({ l: [o.x, o.y + o.h / 2, -1, 0], r: [o.x + o.w, o.y + o.h / 2, 1, 0], t: [o.x + o.w / 2, o.y, 0, -1], b: [o.x + o.w / 2, o.y + o.h, 0, 1] }[s]);
    return [pt(a, fs), pt(b, ts)];
  }
  function connPath(c) {
    // A free end is a point of two numbers, never text (text here would be joined into the path below).
    const a = liveGet(c.from), b = c.to?.x != null ? { x: Number(c.to.x), y: Number(c.to.y), w: 0, h: 0 } : liveGet(c.to); if (!a || !b) return null;
    if (![a.x, a.y, a.w, a.h, b.x, b.y, b.w, b.h].every(Number.isFinite)) return null;
    const [[x0, y0, nx0, ny0], [x1, y1, nx1, ny1]] = anchors(a, b, c.fs, c.ts);
    const gap = 6, d = Math.hypot(x1 - x0, y1 - y0), same = c.fs && c.fs === c.ts, k = same ? Math.max(40, Math.min(90, d * 0.2)) : Math.max(28, Math.min(160, d * 0.42));
    const sx = x0 + nx0 * gap, sy = y0 + ny0 * gap, ex = x1 + nx1 * (gap + 2), ey = y1 + ny1 * (gap + 2);
    return { d: `M${sx} ${sy} C${sx + nx0 * k} ${sy + ny0 * k} ${ex + nx1 * k} ${ey + ny1 * k} ${ex} ${ey}`, mid: [(sx + ex) / 2 + (nx0 + nx1) * k * 0.37, (sy + ey) / 2 + (ny0 + ny1) * k * 0.37] };
  }
  function drawConns() {
    conns.replaceChildren();
    for (const c of C.objs) { if (c.type !== "conn") continue; const p = connPath(c); if (!p) continue;
      const g = document.createElementNS("http://www.w3.org/2000/svg", "g"); g.dataset.obj = c.id;
      g.setAttribute("class", `conn ${c.style || ""} ${C.sel.has(c.id) ? "picked" : ""}`);
      // Built with setAttribute / textContent, not innerHTML: an arrow's numbers and label come from classmates.
      const svg = (tag, attrs) => { const el = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in attrs) el.setAttribute(k, attrs[k]); return el; };
      g.append(svg("path", { class: "hit", d: p.d }), svg("path", { class: "ln", d: p.d, "marker-end": `url(#${c.style === "stash" ? "arrow-s" : "arrow"})` }));
      if (c.label) { const t = svg("text", { x: p.mid[0], y: p.mid[1] }); t.textContent = c.label; g.append(t); }
      conns.append(g); }
    if (C.temp) { const g = document.createElementNS("http://www.w3.org/2000/svg", "path"); g.setAttribute("class", "temp"); g.setAttribute("d", C.temp); g.setAttribute("marker-end", "url(#arrow)"); conns.append(g); }
  }

  // ── history (your own changes; like Figma, ⌘Z never undoes a classmate's work) ─────────────────────────────
  // Every gesture you make is one entry: the objects it touched, as they were before and after (only those, so ⌘Z
  // never rolls back a classmate's change elsewhere). Undo puts those objects back and the change goes out to the
  // class like any other edit (desk.js → BoardSync). If someone changed one of them since, that one is left alone.
  // `history` (the old server-side undo) is no longer used for this: one stack covers the board AND your desktop.
  const snap = () => JSON.stringify(C.objs);
  function begin() { return snap(); }
  // what an object IS for undo: not the server's bookkeeping (_v…), its stacking (z) or the copy of a pinned item
  const plain = (o) => !o ? null : JSON.stringify(Object.fromEntries(Object.entries(o).filter(([k]) => k[0] !== "_" && k !== "z" && k !== "kind")
    .map(([k, v]) => [k, k === "item" ? v?.item_id ?? null : v]).sort(([a], [b]) => (a < b ? -1 : 1))));
  function patchOf(before, after) {
    const b = new Map(before.map((o, i) => [o.id, [o, i]])), a = new Map(after.map((o, i) => [o.id, [o, i]])), ch = [];
    for (const [id, [o, i]] of b) { const n = a.get(id)?.[0]; if (plain(o) !== plain(n)) ch.push([id, o, n || null, i]); }
    for (const [id, [o, i]] of a) if (!b.has(id)) ch.push([id, null, o, i]);
    return ch;
  }
  function commit(before, label = "") {
    const now = snap(); if (now === before) return false;
    const ch = patchOf(JSON.parse(before), C.objs); if (!ch.length) { onChange(label); return false; }
    push({ label, ch: structuredClone(ch) }); onChange(label); return true;
  }
  function push(e) { C.hist.push(e); if (C.hist.length > 200) C.hist.shift(); C.fut = []; onHistory(); }
  // something done outside the canvas (a Live drop, a whiteboard resize): undo/redo are functions
  function pushUndo(label, undoFn, redoFn = null) { push({ label, fn: [undoFn, redoFn] }); }
  // set each touched object to `to` (null = gone), but only where it still looks like `from`
  function applyPatch(ch, back) {
    let kept = 0, done = 0;
    for (const [id, b, a, i] of back ? [...ch].reverse() : ch) {
      const from = back ? a : b, to = back ? b : a, cur = get(id);
      if (plain(cur) !== plain(from) && !(cur && from && sameButPlace(cur, from))) { kept++; continue; }
      done++;
      if (!to) { C.objs = C.objs.filter((o) => o.id !== id); C.sel.delete(id); continue; }
      const fresh = structuredClone(to); if (cur) for (const k of Object.keys(cur)) if (k[0] === "_") fresh[k] = cur[k];
      const at = C.objs.findIndex((o) => o.id === id);
      if (at >= 0) C.objs[at] = fresh; else C.objs.splice(Math.min(i ?? C.objs.length, C.objs.length), 0, fresh);
    }
    return { kept, done };
  }
  // a window's stacking order (z) changes by just clicking it: not a reason to refuse an undo
  const sameButPlace = () => false;   // (z is already left out of `plain`)
  async function step(back) {
    if (C.editing) stopEdit();
    if (C.nudgeBefore) { clearTimeout(C.nudgeT); commit(C.nudgeBefore, "Nudge"); C.nudgeBefore = null; }
    const from = back ? C.hist : C.fut, to = back ? C.fut : C.hist, e = from.pop();
    if (!e) return toastish(back ? "Nothing to undo" : "Nothing to redo");
    to.push(e); onHistory();
    const word = back ? "Undo" : "Redo";
    if (e.fn) { const f = e.fn[back ? 0 : 1]; if (!f) { from.push(to.pop()); return toastish(`Can't redo ${e.label || "that"}`); }
      await f(); return toastish(`${word}${e.label ? " · " + e.label : ""}`); }
    const { kept, done } = applyPatch(e.ch, back);
    C.sel = new Set([...C.sel].filter(get)); drawAll();
    if (done) onChange(`${word} ${e.label || ""}`.trim());
    toastish(kept && !done ? "Changed by someone since — not undone" : kept ? `${word} · some of it was changed by someone since` : `${word}${e.label ? " · " + e.label : ""}`);
  }
  const undo = () => step(true), redo = () => step(false);
  let onHistory = () => {};
  let hintEl = null, hintT = 0;
  function toastish(t) { hintEl ||= host.appendChild(h(`<div class="hint" role="status"></div>`)); hintEl.textContent = t; hintEl.classList.add("on"); clearTimeout(hintT); hintT = setTimeout(() => hintEl.classList.remove("on"), 1100); }

  // ── selection ──────────────────────────────────────────────────────────────────────────────────────────────
  function select(ids, add = false) {
    if (!add) C.sel.clear(); for (const id of [].concat(ids)) if (id && get(id)) C.sel.add(id);
    for (const [id, el] of C.els) el.classList.toggle("picked", C.sel.has(id)); drawConns(); updateSel(); onSelect([...C.sel].map(get));
  }
  const selected = () => [...C.sel].map(get).filter(Boolean);
  function updateSel() {
    const list = selected().filter((o) => o.type !== "conn");
    const b = bbox(list);
    if (!b || C.drag?.moving) { selbox.className = "selbox"; ctx.classList.remove("on"); if (!b && selected().length) showCtx(null); return; }
    const p = toScreen(b.x, b.y), r = rect(), z = C.cam.z;
    Object.assign(selbox.style, { left: p.x - r.left + "px", top: p.y - r.top + "px", width: b.w * z + "px", height: b.h * z + "px" });
    const one = list.length === 1 ? list[0] : null;
    selbox.className = `selbox on ${list.length > 1 ? "multi" : ""} ${one && RESIZABLE.has(one.type) && !C.editing ? "handles" : ""}`;
    if (!selbox.children.length) for (const k of ["nw", "n", "ne", "e", "se", "s", "sw", "w"]) selbox.append(h(`<i class="handle" data-h="${k}"></i>`));
    showCtx(b);
  }
  function showCtx(b) {
    const list = selected(); if (!list.length || C.editing) { ctx.classList.remove("on"); return; }
    const r = rect(); let p;
    if (b) { const s = toScreen(b.x + b.w / 2, b.y); p = { x: s.x - r.left, y: s.y - r.top }; }
    else { const c = list[0], pp = connPath(c); if (!pp) return; const s = toScreen(pp.mid[0], pp.mid[1]); p = { x: s.x - r.left, y: s.y - r.top - 14 }; }
    const board = list.filter((o) => isBoard(o) || o.type === "conn"), mine = list.filter((o) => !isBoard(o) && o.type !== "conn");
    const fillable = list.every((o) => o.type === "sticky" || o.type === "shape");
    const scopeable = board.length && list.every((o) => ["sticky", "shape", "text", "pin"].includes(o.type));
    const allMe = scopeable && list.every((o) => o.scope === "me");
    let html = "";
    if (fillable) html += `<span class="sw">${FILLS.map((f) => `<button class="swatch fill-${f} ${list[0].fill === f ? "on" : ""}" data-c="fill" data-v="${f}" aria-label="Colour: ${FILL_NAMES[f] || f}" title="Colour: ${FILL_NAMES[f] || f}"></button>`).join("")}</span><span class="vs"></span>`;
    if (list.length > 1 && list.some((o) => o.type !== "conn")) html += `${[["al", "alignL", "Align left  ⌥A"], ["ac", "alignC", "Align centres  ⌥H"], ["ar", "alignR", "Align right  ⌥D"], ["at", "alignT", "Align top  ⌥W"], ["am", "alignM", "Align middles  ⌥V"], ["ab", "alignB", "Align bottom  ⌥S"]]
      .map(([v, ic, t]) => `<button class="iconbtn" data-c="align" data-v="${v}" title="${t}" aria-label="${t}">${icon(ic, "s")}</button>`).join("")}
      ${list.length > 2 ? `<span class="vs"></span><button class="iconbtn" data-c="dist" data-v="h" title="Space evenly across  ⌥⇧H" aria-label="Distribute horizontally">${icon("distH", "s")}</button><button class="iconbtn" data-c="dist" data-v="v" title="Space evenly down  ⌥⇧V" aria-label="Distribute vertically">${icon("distV", "s")}</button>` : ""}<span class="vs"></span>`;
    if (scopeable) html += `<span class="seg scope-seg"><button class="${allMe ? "" : "on"}" data-c="scope" data-v="class">${icon("people", "xs")}Class</button><button class="${allMe ? "on" : ""}" data-c="scope" data-v="me">${icon("lock", "xs")}Only you</button></span><span class="vs"></span>`;
    else if (mine.length && !board.length) html += `<span class="note">${icon("lock", "xs")}${list.length > 1 ? "Placement" : list[0].type === "icon" ? "Where this sits" : "Window placement"} is only yours</span><span class="vs"></span>`;
    if (list.length === 1 && list[0].type === "conn") html += `<span class="note">${list[0].style === "stash" ? "Linked by Stash" : "Connector"}</span><span class="vs"></span>`;
    html += `<button class="ask-it" data-c="ask" title="Ask Stash about this (only you)"><span class="sph"></span>Ask</button>`;
    html += `<button class="iconbtn" data-c="del" title="${mine.length && !board.length ? "Close" : "Delete  ⌫"}" aria-label="Delete">${icon(mine.length && !board.length ? "close" : "trash", "s")}</button>`;
    ctx.innerHTML = html; onAsk.mount?.(ctx.querySelector(".sph"));
    ctx.classList.add("on");
    const w = ctx.offsetWidth; ctx.style.left = Math.max(8, Math.min(r.width - w - 8, p.x - w / 2)) + "px";
    ctx.style.top = (p.y - 52 < 8 ? p.y + (b ? b.h * C.cam.z : 0) + 14 : p.y - 50) + "px";
  }
  ctx.addEventListener("pointerdown", (e) => e.stopPropagation());
  ctx.addEventListener("click", (e) => {
    const b = e.target.closest("[data-c]"); if (!b) return; const c = b.dataset.c, v = b.dataset.v, before = begin(), list = selected();
    if (c === "fill") { list.forEach((o) => (o.fill = v)); drawAll(); commit(before, "Colour"); }
    if (c === "scope") { list.forEach((o) => (o.scope = v)); drawAll(); commit(before, v === "me" ? "Only you" : "Shared with the class"); toastish(v === "me" ? "Only you can see this now" : "The class can see this now"); }
    if (c === "align") align(v); if (c === "dist") distribute(v);
    if (c === "del") del();
    if (c === "ask") onAsk(list);
  });

  // align + distribute (whole selection's box is the reference, as in Figma)
  function align(v) {
    const list = selected().filter((o) => o.type !== "conn"), b = bbox(list); if (!b || list.length < 2) return; const before = begin();
    for (const o of list) {
      if (v === "al") o.x = b.x; if (v === "ar") o.x = b.x + b.w - o.w; if (v === "ac") o.x = Math.round(b.x + b.w / 2 - o.w / 2);
      if (v === "at") o.y = b.y; if (v === "ab") o.y = b.y + b.h - o.h; if (v === "am") o.y = Math.round(b.y + b.h / 2 - o.h / 2);
    }
    animateTo(list); commit(before, "Align");
  }
  function distribute(v) {
    const list = selected().filter((o) => o.type !== "conn"); if (list.length < 3) return; const before = begin();
    const H = v === "h", key = H ? "x" : "y", size = H ? "w" : "h"; list.sort((a, b) => a[key] - b[key]);
    const first = list[0], last = list[list.length - 1], total = list.reduce((s, o) => s + o[size], 0);
    const gap = (last[key] + last[size] - first[key] - total) / (list.length - 1); let at = first[key];
    for (const o of list) { o[key] = Math.round(at); at += o[size] + gap; }
    animateTo(list); commit(before, "Space evenly");
  }
  function animateTo(list) {
    for (const o of list) { const el = C.els.get(o.id); el?.classList.add("glide"); setTimeout(() => el?.classList.remove("glide"), 340); }
    drawAll(); followConns(340);
  }
  function followConns(ms) { if (reduce.matches || fast()) return drawConns(); const t0 = performance.now();
    const step = (n) => { readLive(); drawConns(); if (n - t0 < ms) requestAnimationFrame(step); else { C.live = null; drawConns(); } }; requestAnimationFrame(step); }
  // while CSS glides an element, connectors read its on-screen box so they stay attached
  function readLive() { C.live = new Map(); for (const o of C.objs) { const el = C.els.get(o.id); if (el?.classList.contains("glide")) C.live.set(o.id, { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }); } }
  const _get = get; // connectors use live boxes during a glide
  function liveGet(id) { const o = _get(id); const l = C.live?.get(id); return l ? { ...o, ...l } : o; }

  function del() {
    const list = selected(); if (!list.length) return; const before = begin(), ids = new Set(list.map((o) => o.id));
    C.objs = C.objs.filter((o) => !ids.has(o.id) && !(o.type === "conn" && (ids.has(o.from) || ids.has(o.to))));
    C.sel.clear(); drawAll(); commit(before, list.some(isBoard) ? "Delete" : "Close"); onSelect([]);
  }
  function duplicate(list = selected(), dx = 24, dy = 24) {
    list = list.filter((o) => isBoard(o) || o.type === "conn"); if (!list.length) return; const before = begin(), map = {};
    const copies = list.filter((o) => o.type !== "conn").map((o) => { const n = { ...structuredClone(o), id: uid(o.type), x: o.x + dx, y: o.y + dy, by: me }; map[o.id] = n.id; return n; });
    const cc = list.filter((o) => o.type === "conn" && map[o.from] && map[o.to]).map((c) => ({ ...c, id: uid("conn"), from: map[c.from], to: map[c.to] }));
    C.objs.push(...copies, ...cc); drawAll(); select([...copies, ...cc].map((o) => o.id)); commit(before, "Duplicate");
  }
  let n = 0; const uid = (t) => `${t}-${Date.now().toString(36)}-${n++}`;

  // ── pointer: select, move (with smart guides), marquee, pan, resize, connect, create ───────────────────────
  host.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".ctxbar, .dock, .navi, .hint")) return;
    const r = rect(); if (e.clientY > r.bottom || e.clientX > r.right) return;
    if (C.editing && !e.target.closest("[contenteditable]")) stopEdit();
    const handle = e.target.closest(".handle"), port = e.target.closest(".port");
    if (handle) return startResize(e, handle.dataset.h);
    if (port) return startConnect(e, port.dataset.from, port.dataset.side);
    if (e.button === 1 || C.space || C.tool === "hand") return startPan(e);
    if (e.button !== 0) return;
    if (["sticky", "text", "shape", "frame"].includes(C.tool)) return startCreate(e, C.tool);
    const hit = e.target.closest("[data-obj]");
    const o = hit && get(hit.dataset.obj);
    if (o?.type === "win") {
      bringFront(o);
      if (!e.target.closest(".win-bar") || e.target.closest("button")) return;   // the window's own content stays interactive
    }
    if (o?.type === "frame" && !e.target.closest(".frame-title")) return startMarquee(e);
    if (o && C.tool === "connect" && o.type !== "win" && o.type !== "icon") return startConnect(e, o.id, null);
    if (o) { if (e.target.closest("[contenteditable=true]")) return; return startMove(e, o); }
    return startMarquee(e);
  });
  function bringFront(o) { const top = Math.max(0, ...C.objs.filter((x) => x.type === "win").map((x) => x.z || 0)); if ((o.z || 0) < top) { o.z = top + 1; draw(o); } }

  function track(e, move, up) {
    const id = e.pointerId; host.setPointerCapture?.(id);
    const mv = (ev) => { if (ev.pointerId === id) move(ev); }, end = (ev) => { if (ev.pointerId !== id) return; removeEventListener("pointermove", mv); removeEventListener("pointerup", end); removeEventListener("pointercancel", end); up(ev); };
    addEventListener("pointermove", mv); addEventListener("pointerup", end); addEventListener("pointercancel", end);
  }
  function startPan(e) {
    e.preventDefault(); const sx = e.clientX, sy = e.clientY, ox = C.cam.x, oy = C.cam.y; host.classList.add("panning");
    let lx = sx, ly = sy;
    track(e, (ev) => { panBy(ev.clientX - lx, ev.clientY - ly); lx = ev.clientX; ly = ev.clientY; applyCam(); peekMap(); }, () => { host.classList.remove("panning"); settle(0); saveSoon(); });
  }
  function startMove(e, o) {
    const wasSel = C.sel.has(o.id);
    if (e.shiftKey) { if (wasSel) { C.sel.delete(o.id); select([...C.sel]); return; } select(o.id, true); }
    else if (!wasSel) select(o.id);
    hidePorts(); const before = begin(), start = toWorld(e.clientX, e.clientY);
    let moving = selected().filter((x) => x.type !== "conn");
    // a section carries what sits inside it (FigJam/Miro behaviour)
    for (const f of moving.filter((x) => x.type === "frame")) for (const c of C.objs) if (isBoard(c) && c.type !== "frame" && inside(c, f) && !moving.includes(c)) moving.push(c);
    const orig = moving.map((x) => [x, x.x, x.y]); const others = C.objs.filter((x) => x.type !== "conn" && !moving.includes(x) && visible(x));
    let moved = false;
    C.drag = { moving: false };
    track(e, (ev) => {
      const p = toWorld(ev.clientX, ev.clientY); let dx = p.x - start.x, dy = p.y - start.y;
      if (!moved && Math.hypot(dx, dy) * C.cam.z < 3) return;
      if (!moved) { moved = true; C.drag.moving = true; host.classList.add("dragging"); C.base = new Map(orig.map(([x, ox, oy]) => [x.id, [ox, oy]]));
        moving.forEach((x) => C.els.get(x.id)?.classList.add("lifting")); ctx.classList.remove("on"); selbox.className = "selbox"; }
      if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }        // shift: straight lines only
      const b0 = bbox(orig.map(([x, ox, oy]) => ({ ...x, x: ox, y: oy })));
      const s = ev.metaKey || ev.ctrlKey ? { dx: 0, dy: 0, lines: [] } : snapTo({ ...b0, x: b0.x + dx, y: b0.y + dy }, others);
      dx += s.dx; dy += s.dy;
      for (const [x, ox, oy] of orig) { x.x = Math.round(ox + dx); x.y = Math.round(oy + dy); draw(x); }
      drawGuides(s.lines); drawConns(); drawMap();
    }, () => {
      C.drag = null; host.classList.remove("dragging"); drawGuides([]);
      if (C.base) { C.base = null; moving.forEach(draw); }
      moving.forEach((x) => C.els.get(x.id)?.classList.remove("lifting"));
      if (!moved && !e.shiftKey && wasSel && C.sel.size > 1) select(o.id);
      updateSel(); if (moved) commit(before, moving.some(isBoard) ? "Move" : "Move window");
    });
  }
  const inside = (a, f) => a.x >= f.x && a.y >= f.y && a.x + a.w <= f.x + f.w && a.y + a.h <= f.y + f.h;
  function visible(o) { const r = rect(), a = toWorld(r.left, r.top), b = toWorld(r.right, r.bottom); return o.x < b.x && o.x + o.w > a.x && o.y < b.y && o.y + o.h > a.y; }

  // smart guides: edges and centres line up within 6 screen px; the guide is drawn across both objects
  function snapTo(b, others) {
    const t = 6 / C.cam.z, xs = [b.x, b.x + b.w / 2, b.x + b.w], ys = [b.y, b.y + b.h / 2, b.y + b.h];
    let bx = null, by = null;
    for (const o of others) {
      const oxs = [o.x, o.x + o.w / 2, o.x + o.w], oys = [o.y, o.y + o.h / 2, o.y + o.h];
      for (const a of xs) for (const c of oxs) { const d = c - a; if (Math.abs(d) <= t && (!bx || Math.abs(d) < Math.abs(bx.d))) bx = { d, at: c, o }; }
      for (const a of ys) for (const c of oys) { const d = c - a; if (Math.abs(d) <= t && (!by || Math.abs(d) < Math.abs(by.d))) by = { d, at: c, o }; }
    }
    const lines = [];
    if (bx) { const y0 = Math.min(b.y, bx.o.y), y1 = Math.max(b.y + b.h, bx.o.y + bx.o.h); lines.push([bx.at, y0 - 8, bx.at, y1 + 8]); }
    if (by) { const x0 = Math.min(b.x, by.o.x), x1 = Math.max(b.x + b.w, by.o.x + by.o.w); lines.push([x0 - 8, by.at, x1 + 8, by.at]); }
    return { dx: bx?.d || 0, dy: by?.d || 0, lines };
  }
  function drawGuides(lines) {
    const r = rect(); guides.setAttribute("viewBox", `0 0 ${r.width} ${r.height}`);
    guides.innerHTML = lines.map(([x0, y0, x1, y1]) => { const a = toScreen(x0, y0), b = toScreen(x1, y1);
      return `<line x1="${a.x - r.left}" y1="${a.y - r.top}" x2="${b.x - r.left}" y2="${b.y - r.top}"/><circle cx="${a.x - r.left}" cy="${a.y - r.top}" r="2"/><circle cx="${b.x - r.left}" cy="${b.y - r.top}" r="2"/>`; }).join("");
  }
  function startMarquee(e) {
    const r = rect(), sx = e.clientX, sy = e.clientY, base = e.shiftKey ? new Set(C.sel) : new Set();
    if (!e.shiftKey) select([]);
    let on = false;
    track(e, (ev) => {
      const x = Math.min(sx, ev.clientX), y = Math.min(sy, ev.clientY), w = Math.abs(ev.clientX - sx), hh = Math.abs(ev.clientY - sy);
      if (!on && w + hh < 4) return; on = true;
      Object.assign(marquee.style, { left: x - r.left + "px", top: y - r.top + "px", width: w + "px", height: hh + "px" }); marquee.classList.add("on");
      const a = toWorld(x, y), b = toWorld(x + w, y + hh), m = { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
      const hit = C.objs.filter((o) => o.type !== "conn" && (o.type === "frame" ? inside(o, m) : o.x < m.x + m.w && o.x + o.w > m.x && o.y < m.y + m.h && o.y + o.h > m.y)).map((o) => o.id);
      select([...base, ...hit]);
    }, () => { marquee.classList.remove("on"); });
  }
  // past a limit things give a little and resist more the further you pull (Apple's rubber band), never a hard wall
  const rubber = (over, dim, c = 0.55) => (over * dim * c) / (dim + c * Math.abs(over));
  function startResize(e, k) {
    e.stopPropagation(); const o = selected()[0]; if (!o) return; const before = begin(), s = toWorld(e.clientX, e.clientY), f = { x: o.x, y: o.y, w: o.w, h: o.h };
    const min = o.type === "win" ? [220, 160] : o.type === "frame" ? [160, 120] : [40, 28];
    const others = C.objs.filter((x) => x.type !== "conn" && x !== o && visible(x));
    const tag = over.appendChild(h(`<div class="sizetag tab" aria-hidden="true"></div>`));
    host.classList.add("resizing"); C.els.get(o.id)?.classList.add("resizing");
    let under = false;
    track(e, (ev) => {
      const p = toWorld(ev.clientX, ev.clientY), dx = p.x - s.x, dy = p.y - s.y; let { x, y, w, h: hh } = f;
      if (k.includes("e")) w = f.w + dx; if (k.includes("s")) hh = f.h + dy;
      if (k.includes("w")) { w = f.w - dx; x = f.x + dx; } if (k.includes("n")) { hh = f.h - dy; y = f.y + dy; }
      if (ev.shiftKey && k.length === 2) { const ratio = f.w / f.h; if (w / hh > ratio) w = hh * ratio; else hh = w / ratio; if (k.includes("w")) x = f.x + f.w - w; if (k.includes("n")) y = f.y + f.h - hh; }
      let lines = [];
      if (!(ev.metaKey || ev.ctrlKey) && !(ev.shiftKey && k.length === 2)) {
        const sn = snapEdges({ x, y, w, h: hh }, k, others);
        if (k.includes("e")) w += sn.dx; if (k.includes("w")) { x += sn.dx; w -= sn.dx; }
        if (k.includes("s")) hh += sn.dy; if (k.includes("n")) { y += sn.dy; hh -= sn.dy; }
        lines = sn.lines;
      }
      under = false;
      if (w < min[0]) { const nw = min[0] - rubber(min[0] - w, min[0] * 0.35); if (k.includes("w")) x -= nw - w; w = nw; under = true; }
      if (hh < min[1]) { const nh = min[1] - rubber(min[1] - hh, min[1] * 0.35); if (k.includes("n")) y -= nh - hh; hh = nh; under = true; }
      Object.assign(o, { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(hh) }); draw(o); drawConns(); updateSel(); onResize(o);
      drawGuides(lines);
      const r = rect(), c = toScreen(o.x + o.w / 2, o.y + o.h);
      tag.textContent = `${Math.max(min[0], o.w)} × ${Math.max(min[1], o.h)}`;
      tag.style.transform = `translate(${(c.x - r.left).toFixed(1)}px, ${(c.y - r.top + 10).toFixed(1)}px) translateX(-50%)`; tag.classList.add("on");
    }, () => {
      tag.remove(); drawGuides([]); host.classList.remove("resizing"); C.els.get(o.id)?.classList.remove("resizing");
      if (under) {   // let go below the smallest size: it springs back out to it
        const w = Math.max(min[0], o.w), hh = Math.max(min[1], o.h);
        if (k.includes("w")) o.x -= w - o.w; if (k.includes("n")) o.y -= hh - o.h;
        o.w = w; o.h = hh; animateTo([o]); updateSel(); setTimeout(() => onResize(o), 340);
      }
      commit(before, "Resize");
    });
  }
  // the edges you are dragging line up with other things' edges and centres (same 6 screen px as moving)
  function snapEdges(b, k, others) {
    const t = 6 / C.cam.z, ex = k.includes("e") ? b.x + b.w : k.includes("w") ? b.x : null, ey = k.includes("s") ? b.y + b.h : k.includes("n") ? b.y : null;
    let bx = null, by = null;
    for (const o of others) {
      if (ex != null) for (const c of [o.x, o.x + o.w / 2, o.x + o.w]) { const d = c - ex; if (Math.abs(d) <= t && (!bx || Math.abs(d) < Math.abs(bx.d))) bx = { d, at: c, o }; }
      if (ey != null) for (const c of [o.y, o.y + o.h / 2, o.y + o.h]) { const d = c - ey; if (Math.abs(d) <= t && (!by || Math.abs(d) < Math.abs(by.d))) by = { d, at: c, o }; }
    }
    const lines = [];
    if (bx) { const y0 = Math.min(b.y, bx.o.y), y1 = Math.max(b.y + b.h, bx.o.y + bx.o.h); lines.push([bx.at, y0 - 8, bx.at, y1 + 8]); }
    if (by) { const x0 = Math.min(b.x, by.o.x), x1 = Math.max(b.x + b.w, by.o.x + by.o.w); lines.push([x0 - 8, by.at, x1 + 8, by.at]); }
    return { dx: bx?.d || 0, dy: by?.d || 0, lines };
  }
  const onResize = (o) => { const el = C.els.get(o.id); el?.dispatchEvent(new CustomEvent("resized", { bubbles: false })); };

  // connectors: drag from a side dot (or with the Connector tool) to another object. Let go on empty board and a new
  // sticky appears there, already joined (Miro's quick-create).
  function startConnect(e, from, side) {
    e.stopPropagation(); e.preventDefault(); const a = get(from); if (!a) return; hidePorts();
    track(e, (ev) => {
      const p = toWorld(ev.clientX, ev.clientY), tgt = pick(ev.clientX, ev.clientY, from);
      const c = { from, fs: side, to: tgt ? tgt.id : { x: p.x, y: p.y } };
      C.temp = connPath(c)?.d; C.hover = tgt?.id; for (const [id, el] of C.els) el.classList.toggle("target", id === tgt?.id); drawConns();
    }, (ev) => {
      C.temp = null; for (const el of C.els.values()) el.classList.remove("target");
      const p = toWorld(ev.clientX, ev.clientY), tgt = pick(ev.clientX, ev.clientY, from), before = begin();
      if (Math.hypot(p.x - (a.x + a.w / 2), p.y - (a.y + a.h / 2)) < Math.max(a.w, a.h) / 2 + 10 && !tgt) { drawConns(); return; }
      let to = tgt?.id;
      if (!to) { const s = { id: uid("sticky"), type: "sticky", x: Math.round(p.x - 70), y: Math.round(p.y - 50), w: 140, h: 100, text: "", fill: a.fill || "butter", scope: a.scope || "class", by: me }; C.objs.push(s); to = s.id; draw(s); setTimeout(() => edit(s.id), 30); }
      const c = { id: uid("conn"), type: "conn", from, to, fs: side || undefined, scope: "class", by: me };
      C.objs.push(c); drawConns(); commit(before, "Connect"); if (C.tool === "connect") setTool("select");
    });
  }
  function pick(cx, cy, not) { const p = toWorld(cx, cy);
    return [...C.objs].reverse().find((o) => o.id !== not && (isBoard(o) && o.type !== "frame") && p.x >= o.x && p.x <= o.x + o.w && p.y >= o.y && p.y <= o.y + o.h); }
  function hidePorts() { ports.replaceChildren(); C.portFor = null; }
  host.addEventListener("pointermove", (e) => {
    if (e.buttons || C.tool !== "select" || C.space || C.editing) return;
    const p = toWorld(e.clientX, e.clientY), pad = 18 / C.cam.z;
    const o = [...C.objs].reverse().find((x) => ["sticky", "shape", "pin", "text"].includes(x.type) && p.x >= x.x - pad && p.x <= x.x + x.w + pad && p.y >= x.y - pad && p.y <= x.y + x.h + pad);
    if (!o) return hidePorts(); if (C.portFor === o.id) return; C.portFor = o.id; ports.replaceChildren();
    const r = rect();
    for (const [s, wx, wy] of [["t", o.x + o.w / 2, o.y], ["r", o.x + o.w, o.y + o.h / 2], ["b", o.x + o.w / 2, o.y + o.h], ["l", o.x, o.y + o.h / 2]]) {
      const q = toScreen(wx, wy), off = { t: [0, -12], r: [12, 0], b: [0, 12], l: [-12, 0] }[s];
      ports.append(h(`<button class="port" data-from="${o.id}" data-side="${s}" style="left:${q.x - r.left + off[0]}px;top:${q.y - r.top + off[1]}px" aria-label="Connect" title="Drag to connect"></button>`));
    }
  });

  // creating: click for a default size, or drag to draw it (sections and shapes)
  function startCreate(e, tool) {
    const s = toWorld(e.clientX, e.clientY), before = begin();
    const def = { sticky: [160, 140], text: [180, 32], shape: [140, 56], frame: [480, 320] }[tool];
    const o = { id: uid(tool), type: tool, x: Math.round(s.x - (tool === "frame" ? 0 : def[0] / 2)), y: Math.round(s.y - (tool === "frame" ? 0 : def[1] / 2)), w: def[0], h: def[1],
      text: tool === "frame" ? "Section" : "", fill: tool === "sticky" ? C.lastFill || "butter" : tool === "shape" ? "sky" : undefined, style: tool === "shape" ? "rect" : undefined, scope: "class", by: me };
    let dragged = false;
    track(e, (ev) => { if (tool !== "frame" && tool !== "shape") return; const p = toWorld(ev.clientX, ev.clientY);
      if (!dragged && Math.hypot(p.x - s.x, p.y - s.y) * C.cam.z < 6) return;
      if (!dragged) { dragged = true; C.objs.push(o); }
      Object.assign(o, { x: Math.round(Math.min(s.x, p.x)), y: Math.round(Math.min(s.y, p.y)), w: Math.round(Math.max(24, Math.abs(p.x - s.x))), h: Math.round(Math.max(24, Math.abs(p.y - s.y))) }); draw(o); },
    () => { if (!dragged) { C.objs.push(o); }
      // a new section takes the objects it now surrounds to the back of it
      if (tool === "frame") { C.objs = [o, ...C.objs.filter((x) => x !== o)]; }
      drawAll(); select(o.id); commit(before, { sticky: "Sticky note", text: "Text", shape: "Shape", frame: "Section" }[tool]); setTool("select");
      if (tool !== "frame") edit(o.id); });
  }

  // editing text in place (double-click, Enter, or right after creating)
  function edit(id) {
    const o = get(id), el = C.els.get(id); if (!o || !el) return; const t = el.querySelector(".txt, .frame-title b"); if (!t) return;
    stopEdit(); C.editing = { id, before: begin() }; t.contentEditable = "true"; t.spellcheck = false; el.classList.add("editing"); t.focus();
    const range = document.createRange(); range.selectNodeContents(t); if (!t.textContent) range.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(range);
    updateSel();
    const start = t.innerHTML;
    t.addEventListener("keydown", (ev) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "z" && !ev.shiftKey && t.innerHTML === start) { ev.preventDefault(); ev.stopPropagation(); stopEdit(); return undo(); }
      if (ev.key === "Escape" || (ev.key === "Enter" && (ev.metaKey || o.type !== "sticky"))) { ev.preventDefault(); stopEdit(); } ev.stopPropagation(); });
  }
  function stopEdit() {
    const e = C.editing; if (!e) return; C.editing = null; const o = get(e.id), el = C.els.get(e.id); if (!o || !el) return;
    const t = el.querySelector("[contenteditable=true]"); if (t) { t.contentEditable = "false";
      if (o.html) o.html = t.innerHTML; else o.text = t.innerText.trim(); }
    el.classList.remove("editing"); getSelection()?.removeAllRanges(); draw(o); commit(e.before, "Edit text"); updateSel();
  }
  host.addEventListener("dblclick", (e) => {
    // the press captured the pointer, so the double-click is aimed at the canvas itself: look at what's really there
    const under = (e.target === host ? document.elementsFromPoint(e.clientX, e.clientY).find((x) => x !== host && host.contains(x)) : null) || e.target;
    if (under.closest(".ctxbar, .dock, .navi, .win-body, .win-bar")) return;
    const hit = under.closest("[data-obj]"), o = hit && get(hit.dataset.obj);
    if (o && ["sticky", "shape", "text"].includes(o.type)) return edit(o.id);
    if (o?.type === "frame" && e.target.closest(".frame-title")) return edit(o.id);
    if (!o || o.type === "frame") { const before = begin(), p = toWorld(e.clientX, e.clientY);
      const s = { id: uid("sticky"), type: "sticky", x: Math.round(p.x - 80), y: Math.round(p.y - 70), w: 160, h: 140, text: "", fill: C.lastFill || "butter", scope: "class", by: me };
      C.objs.push(s); drawAll(); select(s.id); commit(before, "Sticky note"); edit(s.id); }
  });
  // sticky checkboxes stay clickable
  world.addEventListener("click", (e) => { const box = e.target.closest(".box"); if (!box || C.editing) return; const el = box.closest("[data-obj]"), o = get(el.dataset.obj); if (!o?.html) return;
    const before = begin(); box.classList.toggle("ok"); o.html = el.querySelector(".txt").innerHTML; el.dataset.v = ver(o); commit(before, "Tick"); });

  // ── wheel: two-finger scroll pans, pinch (or ⌘/ctrl-scroll) zooms around the pointer ───────────────────────
  host.addEventListener("wheel", (e) => {
    if (e.target.closest(".tx, .recap, .msgs, .ask-body, .navi")) { if (!e.ctrlKey && !e.metaKey) return; }
    e.preventDefault(); peekMap();
    if (e.ctrlKey || e.metaKey) { cancelAnimationFrame(camAnim); camAnim = 0; zoomBy(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0065)), e.clientX, e.clientY); }
    else { const f = e.deltaMode ? 16 : 1; cancelAnimationFrame(camAnim); camAnim = 0;
      panBy(-(e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * f, -(e.shiftKey && !e.deltaX ? 0 : e.deltaY) * f); applyCam(); settle(140); saveSoon(); }
  }, { passive: false });
  // Safari trackpad pinch
  let gs = 1; host.addEventListener("gesturestart", (e) => { e.preventDefault(); gs = 1; P.t = 0; });
  host.addEventListener("gesturechange", (e) => { e.preventDefault(); const k = e.scale / gs; gs = e.scale; zoomBy(k, e.clientX, e.clientY); });

  // ── tools dock ─────────────────────────────────────────────────────────────────────────────────────────────
  const TOOLS = [["select", "pointer", "Select", "V"], ["hand", "hand", "Hand", "H"], "|", ["sticky", "stickyT", "Sticky note", "S"], ["shape", "rect", "Shape", "R"], ["text", "text", "Text", "T"], ["connect", "connector", "Connector", "C"], ["frame", "section", "Section", "F"], "|", ["undo", "undo", "Undo", "⌘Z"], ["redo", "redo", "Redo", "⇧⌘Z"], ["keys", "keyboard", "Keyboard shortcuts", "?"]];
  dock.innerHTML = TOOLS.map((t) => t === "|" ? `<span class="vs"></span>` : `<button class="tool" data-t="${t[0]}" aria-label="${t[2]}" title="${t[2]}  ${t[3]}">${t[0] === "sticky" ? `<span class="stk"></span>` : icon(t[1], "l")}<kbd>${t[3].length === 1 ? t[3] : ""}</kbd></button>`).join("");
  dock.addEventListener("pointerdown", (e) => e.stopPropagation());
  dock.addEventListener("click", (e) => { const t = e.target.closest("[data-t]")?.dataset.t; if (!t) return;
    if (t === "undo") return undo(); if (t === "redo") return redo(); if (t === "keys") return keysSheet(); setTool(t); });
  function setTool(t) { C.tool = t; host.dataset.tool = t; dock.querySelectorAll(".tool").forEach((b) => b.classList.toggle("on", b.dataset.t === t)); if (t !== "select") hidePorts(); }

  // ── zoom control + minimap ─────────────────────────────────────────────────────────────────────────────────
  nav.addEventListener("pointerdown", (e) => e.stopPropagation());
  nav.addEventListener("click", (e) => { const z = e.target.closest("[data-z]")?.dataset.z; if (!z) return; const r = rect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (z === "in") zoomStep(1, cx, cy); if (z === "out") zoomStep(-1, cx, cy); if (z === "map") { C.mapOn = !C.mapOn; nav.classList.toggle("nomap", !C.mapOn); e.target.closest("[data-z]").classList.toggle("on", C.mapOn); drawMap(); }
    if (z === "menu") zoomMenu(e.target.closest("[data-z]")); });
  const STEPS = [0.25, 0.33, 0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 3, 4];
  function zoomStep(dir, cx, cy) {
    if (dir < 0 && bounds && onPinchOut && C.cam.z <= zRange()[0] * 1.001) {
      if (P.armed && performance.now() - P.armed < ARMED_MS) { P.armed = 0; return onPinchOut(); }
      const lo = zRange()[0];
      glide(hardCam({ ...C.cam }), 0); P.armed = performance.now();
      C.loose = true; setZ(lo * 0.96, cx, cy, true); C.loose = false; setTimeout(() => glide(hardCam({ ...C.cam, z: lo }), 260), 90);
      return toastish("All of your desk · ⌘− again for the lectures");
    }
    peekMap(); const z = C.cam.z, nz = dir > 0 ? STEPS.find((s) => s > z + 0.01) ?? MAXZ : [...STEPS].reverse().find((s) => s < z - 0.01) ?? MINZ;
    const r = rect(), px = cx - r.left, py = cy - r.top; glide({ z: nz, x: px - (px - C.cam.x) * (nz / z), y: py - (py - C.cam.y) * (nz / z) }, 220); }
  function zoomMenu(btn) {
    document.querySelectorAll(".menu").forEach((m) => m.remove());
    const r = btn.getBoundingClientRect(), m = h(`<div class="menu open" role="menu" style="left:${r.left - 60}px;top:${r.top - 214}px">
      ${[["fit", "Zoom to fit", "⇧1"], ["sel", "Zoom to selection", "⇧2"], "-", ["0.5", "50%", ""], ["1", "100%", "⌘0"], ["2", "200%", ""]].map((x) => x === "-" ? "<hr>" : `<button role="menuitem" data-zz="${x[0]}"><span>${x[1]}</span><span class="k">${x[2]}</span></button>`).join("")}</div>`);
    m.addEventListener("click", (e) => { const v = e.target.closest("[data-zz]")?.dataset.zz; if (!v) return; m.remove(); if (v === "fit") fitAll(); else if (v === "sel") zoomSel(); else zoomTo(+v); });
    document.body.append(m);
  }
  const zoomTo = (z) => { const r = rect(); zoomStep(0, 0, 0); glide({ z, x: r.width / 2 - (r.width / 2 - C.cam.x) * (z / C.cam.z), y: r.height / 2 - (r.height / 2 - C.cam.y) * (z / C.cam.z) }, 240); };
  const zoomSel = () => fitTo(selected().filter((o) => o.type !== "conn"), { maxZ: 2, pad: 80 });
  const mm = $(".minimap", nav), mmIn = $(".mm-in", nav), mmView = $(".mm-view", nav);
  function mapGeom() {
    const all = bbox(C.objs.filter((o) => o.type !== "conn")) || { x: 0, y: 0, w: 1, h: 1 }, r = rect(), a = toWorld(r.left, r.top), b = toWorld(r.right, r.bottom);
    const u = { x: Math.min(all.x, a.x), y: Math.min(all.y, a.y) }; u.w = Math.max(all.x + all.w, b.x) - u.x; u.h = Math.max(all.y + all.h, b.y) - u.y;
    const W = 168, H = 100, k = Math.min(W / u.w, H / u.h); return { u, k, ox: (W - u.w * k) / 2, oy: (H - u.h * k) / 2, a, b };
  }
  // the map shows while you move around and fades a moment later (pin it with the map button)
  let peekT = 0; function peekMap() { if (C.mapOn) return; nav.classList.remove("nomap"); drawMap(); clearTimeout(peekT); peekT = setTimeout(() => { if (!C.mapOn) nav.classList.add("nomap"); }, 1400); }
  let mapRaf = 0;
  function drawMap() { if (mapRaf) return; mapRaf = requestAnimationFrame(() => { mapRaf = 0; if (nav.classList.contains("nomap")) return;
    const g = mapGeom(), X = (x) => g.ox + (x - g.u.x) * g.k, Y = (y) => g.oy + (y - g.u.y) * g.k;
    mmIn.innerHTML = C.objs.filter((o) => o.type !== "conn").map((o) => `<i class="mm-${o.type} ${o.fill ? "fill-" + o.fill : ""}" style="left:${X(o.x)}px;top:${Y(o.y)}px;width:${Math.max(2, o.w * g.k)}px;height:${Math.max(2, o.h * g.k)}px"></i>`).join("");
    Object.assign(mmView.style, { left: X(g.a.x) + "px", top: Y(g.a.y) + "px", width: (g.b.x - g.a.x) * g.k + "px", height: (g.b.y - g.a.y) * g.k + "px" }); }); }
  mm.addEventListener("pointerdown", (e) => { e.stopPropagation(); const g = mapGeom(), mr = mm.getBoundingClientRect(), r = rect();
    const go = (ev) => { const wx = g.u.x + (ev.clientX - mr.left - g.ox) / g.k, wy = g.u.y + (ev.clientY - mr.top - g.oy) / g.k; C.cam.x = r.width / 2 - wx * C.cam.z; C.cam.y = r.height / 2 - wy * C.cam.z; applyCam(); };
    go(e); track(e, (ev) => { go(ev); peekMap(); }, () => saveSoon()); });
  mm.addEventListener("pointerenter", () => clearTimeout(peekT)); mm.addEventListener("pointerleave", () => peekMap());

  // ── keyboard ───────────────────────────────────────────────────────────────────────────────────────────────
  addEventListener("keydown", (e) => {
    if (!host.isConnected) return;
    const typing = e.target.closest?.("input, textarea, [contenteditable=true]"); if (typing) return;
    if (C.editing && !e.metaKey && !e.ctrlKey && (e.key.length === 1 || e.key === "Backspace" || e.key === "Enter")) {
      const t = C.els.get(C.editing.id)?.querySelector("[contenteditable=true]");
      if (t) { t.focus(); const r = document.createRange(); r.selectNodeContents(t); r.collapse(false); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); return; }
    }
    const cmd = e.metaKey || e.ctrlKey, k = e.key.toLowerCase(), r = rect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (e.code === "Space" && !C.space) { C.space = true; host.classList.add("hand"); e.preventDefault(); return; }
    if (cmd && k === "z") { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
    if (cmd && k === "y") { e.preventDefault(); return redo(); }
    if (cmd && (k === "=" || k === "+")) { e.preventDefault(); return zoomStep(1, cx, cy); }
    if (cmd && k === "-") { e.preventDefault(); return zoomStep(-1, cx, cy); }
    if (cmd && k === "0") { e.preventDefault(); return zoomTo(1); }
    if (cmd && k === "a") { e.preventDefault(); return select(C.objs.filter(isBoard).map((o) => o.id)); }
    if (cmd && k === "d") { e.preventDefault(); return duplicate(); }
    if (cmd && k === "c" && selected().some(isBoard)) { C.clip = JSON.stringify(selected().filter((o) => isBoard(o) || o.type === "conn")); return toastish("Copied"); }
    if (e.shiftKey && e.code === "Digit1") return fitAll();
    if (e.shiftKey && e.code === "Digit2") return zoomSel();
    if (e.altKey && !cmd) { const m = { KeyA: "al", KeyD: "ar", KeyH: "ac", KeyW: "at", KeyS: "ab", KeyV: "am" }[e.code];
      if (e.shiftKey && (e.code === "KeyH" || e.code === "KeyV")) { e.preventDefault(); return distribute(e.code === "KeyH" ? "h" : "v"); }
      if (m) { e.preventDefault(); return align(m); } }
    if (cmd || e.altKey) return;
    if (k === "escape") { if (C.tool !== "select") return setTool("select"); return select([]); }
    if (k === "backspace" || k === "delete") { if (selected().length) { e.preventDefault(); del(); } return; }
    if (k === "enter") { const o = selected()[0]; if (o && C.sel.size === 1) { e.preventDefault(); edit(o.id); } return; }
    if (k.startsWith("arrow") && selected().length) { e.preventDefault(); const d = e.shiftKey ? 10 : 1, before = begin();
      for (const o of selected()) { if (o.type === "conn") continue; if (k === "arrowleft") o.x -= d; if (k === "arrowright") o.x += d; if (k === "arrowup") o.y -= d; if (k === "arrowdown") o.y += d; draw(o); }
      drawConns(); updateSel(); clearTimeout(C.nudgeT); C.nudgeBefore ||= before; C.nudgeT = setTimeout(() => { commit(C.nudgeBefore, "Nudge"); C.nudgeBefore = null; }, 500); return; }
    const t = { v: "select", h: "hand", s: "sticky", r: "shape", t: "text", c: "connect", f: "frame" }[k]; if (t) return setTool(t);
    if (e.key === "?") return keysSheet();
  });
  addEventListener("keyup", (e) => { if (e.code === "Space") { C.space = false; host.classList.remove("hand"); } });

  function keysSheet() {
    document.querySelector(".keys")?.remove();
    const rows = [["Move around", [["Scroll / drag with Space", "Pan"], ["Pinch or ⌘ scroll", "Zoom"], ["⌘ +  ⌘ −  ⌘0", "Zoom in / out / 100%"], ["⇧1  ⇧2", "Fit everything / selection"]]],
      ["Make", [["S", "Sticky note"], ["R", "Shape"], ["T", "Text"], ["C", "Connector"], ["F", "Section"], ["Double-click", "New sticky"]]],
      ["Arrange", [["Shift-click, drag a box", "Select many"], ["⌥A ⌥H ⌥D", "Align left, centre, right"], ["⌥W ⌥V ⌥S", "Align top, middle, bottom"], ["⌥⇧H  ⌥⇧V", "Space evenly"], ["⌘ while dragging", "No snapping"]]],
      ["Edit", [["⌘Z  ⇧⌘Z", "Undo / redo (only your own changes)"], ["⌘D", "Duplicate"], ["Arrows (⇧ = 10)", "Nudge"], ["Enter", "Edit text"], ["⌫", "Delete"]]]];
    const s = h(`<div class="scrim open keys" role="dialog" aria-label="Keyboard shortcuts"><div class="sheet wide"><h4>Board shortcuts</h4><div class="kcols">${rows.map(([t, l]) => `<div><h5>${t}</h5>${l.map(([a, b]) => `<p><kbd>${esc(a)}</kbd><span>${esc(b)}</span></p>`).join("")}</div>`).join("")}</div>
      <div style="display:flex;justify-content:flex-end;margin-top:var(--s-l)"><button class="btn primary">Done</button></div></div></div>`);
    s.addEventListener("click", (e) => { if (e.target === s || e.target.closest(".btn")) s.remove(); }); document.body.append(s);
  }

  // ── classmates' cursors (live): a name, their colour, the object they hold ─────────────────────────────────
  const peers = new Map();
  function peer(id, name, tint) {
    if (peers.has(id)) return peers.get(id);
    const el = h(`<div class="peer t-${tint}"><svg viewBox="0 0 20 22"><path d="M2 1.5l15 8.6-6.6 1.5 3.6 6.8-2.8 1.6-3.6-6.8L2.6 18z"/></svg><span>${esc(name)}</span><em></em></div>`);
    peersEl.append(el);
    const p = { id, name, tint, el, wx: 0, wy: 0, holding: null };
    p.mv = mover((f) => { p.wx = f.x; p.wy = f.y; place(p); }, { stiffness: 300, pace: 0.8, fast });
    p.at = (x, y) => { p.mv.jump(x, y); el.classList.add("on"); };
    p.to = (x, y, o) => { el.classList.add("on"); return p.mv.to(x, y, o); };
    p.say = (t) => { const em = $("em", el); em.textContent = t || ""; em.classList.toggle("on", !!t); };
    p.hold = (oid) => { if (p.holding) C.els.get(p.holding)?.removeAttribute("data-peer"); p.holding = oid; const e2 = oid && C.els.get(oid); if (e2) { e2.dataset.peer = name; e2.style.setProperty("--peer", `var(--${tint})`); } };
    p.hide = () => { el.classList.remove("on"); p.hold(null); };
    peers.set(id, p); return p;
  }
  function place(p) { const r = rect(), s = toScreen(p.wx, p.wy); p.el.style.transform = `translate(${s.x - r.left}px, ${s.y - r.top}px)`; }
  function placePeers() { for (const p of peers.values()) place(p); }

  // ── persistence of YOUR arrangement (windows, icons, camera) ───────────────────────────────────────────────
  let saveT = 0; function saveSoon() { clearTimeout(saveT); saveT = setTimeout(() => onChange("camera"), 300); }
  addEventListener("resize", () => { if (host.isConnected) applyCam(); });

  const api = {
    C, get, select, selected, draw, drawAll, drawConns, begin, commit, undo, redo, setTool, edit, glide, fitTo, fitAll, camFor, toWorld, toScreen, peer,
    duplicate, align, distribute, bringFront, pushUndo, set onHistory(f) { onHistory = f; }, canUndo: () => C.hist.length > 0, canRedo: () => C.fut.length > 0,
    load(objs, cam) { C.objs = objs; C.hist = []; C.fut = []; C.sel.clear(); drawAll(); if (cam) { Object.assign(C.cam, cam); applyCam(); } },
    add(o, label) { const before = begin(); C.objs.push(o); drawAll(); if (label !== false) commit(before, label || "Add"); return o; },
    remove(id) { C.objs = C.objs.filter((o) => o.id !== id && !(o.type === "conn" && (o.from === id || o.to === id))); drawAll(); },
    move(id, f, animate = true) { const o = get(id); if (!o) return; Object.assign(o, f); const el = C.els.get(id);
      if (animate && el && !fast() && !reduce.matches) { el.classList.add("glide"); setTimeout(() => el.classList.remove("glide"), 360); followConns(360); } draw(o); drawConns(); updateSel(); drawMap(); onResize(o); },
    el: (id) => C.els.get(id), screenBox(id) { const o = get(id); if (!o) return null; const a = toScreen(o.x, o.y); return { left: a.x, top: a.y, width: o.w * C.cam.z, height: o.h * C.cam.z }; },
    hasClip: () => !!C.clip,
    pasteClip() { if (!C.clip) return; const list = JSON.parse(C.clip); const p = toWorld(lastPointer.x, lastPointer.y), b = bbox(list);
      duplicate(list.map((o) => ({ ...o })), b ? Math.round(p.x - b.x - b.w / 2) : 24, b ? Math.round(p.y - b.y - b.h / 2) : 24); },
    applyCam, isBoard, del, hint: (t) => toastish(t), showMap(on) { C.mapOn = on; nav.classList.toggle("nomap", !on); drawMap(); },
  };
  // clicking anywhere outside the note you're typing in (the Shelf, the sidebar, a bar) finishes it, like on paper
  addEventListener("pointerdown", (e) => { if (C.editing && host.isConnected && !e.target.closest?.("[contenteditable=true]")) stopEdit(); }, true);
  const lastPointer = { x: 0, y: 0 }; host.addEventListener("pointermove", (e) => { lastPointer.x = e.clientX; lastPointer.y = e.clientY; });
  setTool("select"); applyCam();
  return api;
}
