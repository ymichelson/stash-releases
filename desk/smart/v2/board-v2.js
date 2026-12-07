// The class board v2 (classhub/DECISIONS.md J24–J26) — the hand-made "ideal board" film, for real, and quieter.
//
//   left        the story so far: a paragraph per finished part (the Mac's built-in AI summary, else the rules')
//   top         the timeline: every date that comes up, as a dot (prepared from the slides, revealed when it's said)
//   middle      the pieces: prepared from the slides (a comparison, a loop, a bar, a definition…) and revealed when the
//               lecturer gets there; plus the live moments (moments.js) — one thing at a time, with room to breathe
//   right       what to keep: likely on the exam · to do · the class's questions · numbers from today · read at home
//
// Motion (Jonathan, J24/J25): text is thought, then written — a short shimmer, then the words stream in; Stash's
// colourful POINTER appears only when it points, moves, connects or carries something; the living SPHERE only when it
// answers someone. Nothing moves at rest; reduced motion, a hidden tab, or catching up after a reload: things simply
// appear. Everything here is drawn from director.js's actions, so every device shows the same board.
// Same JS on the web and inside the Mac app (WKWebView). Hebrew lectures read right to left.
import { direct, storyParts } from "./director.js";
import { createPreparer } from "./prepare.js";
import { IPHONE_SLIDES } from "./practice-slides.js";
import { fmt } from "../builder.js";
import { mover } from "../../motion.js";
import { createAgent } from "../agent.js";
import { terms } from "./words.js";

const W = 1960, PAD = 56, TOP = 300, GAP = 22, TL_Y = 176;
const COLS = { story: { x: 56, w: 500 }, a: { x: 600, w: 420 }, b: { x: 1060, w: 420 }, keep: { x: 1520, w: 384 } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mj = (t) => t * t * t * (10 - 15 * t + 6 * t * t);
const cl = (v, a, b) => Math.min(b, Math.max(a, v));
const POINTER = `<svg viewBox="0 0 22 24" aria-hidden="true"><defs><linearGradient id="v2-pg" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" style="stop-color:var(--coral)"/><stop offset=".5" style="stop-color:var(--butter)"/><stop offset="1" style="stop-color:var(--sky)"/></linearGradient></defs>
  <path d="M2.2 1.6l16.4 9.4-7.2 1.7 3.9 7.4-3 1.7-3.9-7.4-5.4 5.2z" fill="url(#v2-pg)"/></svg>`;

/** Is the class board v2 on? `?board=v2` (or the Mac's `classhub.boardV2`, DESK_CONFIG.boardV2). Off by default until
 *  Jonathan says it replaces the lecture map (docs/classhub/board-v2-2026-11). */
export function boardV2On({ params, config } = {}) {
  const b = params?.get?.("board");
  if (b === "v2") return true;
  if (b) return false;
  return config?.boardV2 === true;
}

export function createBoardV2(api) {
  const { S, h, $, $$, esc, icon, sphere, layer, params, resheet } = api;
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!document.querySelector("link[data-v2]")) { const l = Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL("./board-v2.css", import.meta.url).href });
    l.setAttribute("data-v2", ""); document.head.append(l); }
  document.documentElement.classList.add("v2-on");
  if (params.has("film")) document.documentElement.classList.add("v2-film");   // the review film: no demo controls on screen

  // where the slides come from in the practice lecture (&slides=before|start|photos|none); a real class: course files
  const lang0 = params.get("demo") === "he" ? "he" : "en";
  // the practice's deck: the web demo's (&lecture=iphone&slides=…) or the Mac's practice lecture (smart/practice.js)
  const practice = () => { if (params.get("lecture") === "iphone") return { deck: IPHONE_SLIDES[lang0], mode: params.get("slides") || "before" };
    const p = S.practice?.slides?.(); return p ? { deck: IPHONE_SLIDES[p.lang], mode: p.mode } : null; };

  const V = { root: null, ink: null, els: new Map(), done: new Set(), cols: { story: [], a: [], b: [], keep: [] }, q: [], running: false, status: "Listening",
    prep: null, deckKey: null, photosSeen: new Set(), lastActs: [], follow: true, userAt: 0, lang: "en", tl: [], ptrOn: false, ocr: new Map(), dir: "ltr", stashAt: 0 };
  const agent = createAgent({ layer: () => V.root, sphere, live: () => S.session?.state === "live" });

  // ── the lecture clock and the preparer ───────────────────────────────────────────────────────────────────────
  const clock = () => { const d = S.smart?.state?.demo; if (d && d.clock >= 0) return d.clock;
    return Math.max(0, ...(S.lines || []).map((l) => l.end_ms ?? l.t_ms)); };
  V.prep = createPreparer({ now: clock, lang: lang0, onChange: () => { head(); kick(); }, stepMs: reduce() ? 0 : 180 });

  async function sources(inp) {
    // (a)/(b) a deck: the practice's own, or the course files (smart/course-files.js) — a deck dropped during the
    // lecture counts from the minute it arrived
    const pr = practice(), practiceDeck = pr?.deck, mode = pr?.mode;
    if (practiceDeck && (mode === "before" || mode === "start")) {
      const at = mode === "before" ? 0 : 30_000;
      if (!V.deckKey && clock() >= at) { V.deckKey = "practice"; V.prep.addDeck(practiceDeck.pages, { name: practiceDeck.name, at_ms: at }); }
    } else if (!practiceDeck && api.slides && !V.deckBusy && Date.now() - (V.deckAt || 0) > 15_000) {
      V.deckBusy = true; V.deckAt = Date.now();
      try { const d = await api.slides(); if (d?.pages?.length && d.key !== V.deckKey) { V.deckKey = d.key; V.prep.addDeck(d.pages, { name: d.name, at_ms: d.at_ms ?? 0 }); } }
      catch { /* no slides: the calm board */ } finally { V.deckBusy = false; }
    }
    // (c) photos of slides in Live drops: their words (the dropping Mac's Vision text, this Mac's OCR, or the practice's)
    for (const d of inp.drops || []) {
      if (d.kind !== "slide" || V.photosSeen.has(d.id)) continue;
      V.photosSeen.add(d.id);
      readPhoto(d).then((text) => { if (text) V.prep.addPhoto({ drop_id: d.id, text, who: d.who, t_ms: d.t_ms, img: d.item }); else V.photosSeen.delete(d.id); });
    }

  }
  async function readPhoto(d) {
    const it = d.item || {};
    if (it.ocr || it.text) return it.ocr || it.text;
    const known = api.photoText?.(d); if (known) return known;
    try { const r = await globalThis.stashMac?.ocr?.({ url: await S.be.fileUrl?.(it.file?.path) }); return r?.text || null; } catch { return null; }
  }

  // ── setup ────────────────────────────────────────────────────────────────────────────────────────────────────
  function mount() {
    const L = layer(); if (!L) return false;
    if (V.root?.isConnected && V.root.parentElement === L) return true;
    V.root = h(`<div class="v2" aria-label="The class board: written live by Stash"><svg class="v2-ink" aria-hidden="true"><defs><linearGradient id="v2-ink-g" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" style="stop-color:var(--coral)"/><stop offset=".5" style="stop-color:var(--butter-deep)"/><stop offset="1" style="stop-color:var(--sky)"/></linearGradient></defs></svg>
      <header class="v2-head"><div class="v2-eyebrow"></div><h2 dir="auto"></h2><div class="v2-state"><span class="v2-sph" aria-hidden="true"></span><span class="v2-st"></span><span class="v2-prep"></span></div></header>
      <section class="v2-tl" aria-label="Timeline"><svg class="v2-tl-line" aria-hidden="true"><line/></svg><ol></ol></section>
      <div class="v2-ptr" aria-hidden="true"><div class="v2-pen">${POINTER}</div><div class="v2-lbl"></div></div></div>`);
    L.append(V.root); V.ink = $(".v2-ink", V.root); V.els.clear(); V.done.clear(); V.cols = { story: [], a: [], b: [], keep: [] }; V.tl = [];
    if (sphere) { V.sph = sphere(18); $(".v2-sph", V.root).append(V.sph.cv); }
    const P = $(".v2-ptr", V.root);
    V.ptr = mover(({ x, y, vx }) => { const z = zoom(); P.style.transform = `translate(${x}px, ${y}px) scale(${1 / z}) rotate(${cl(vx * 0.004, -6, 6)}deg)`; }, { stiffness: 300 });
    V.root.addEventListener("click", onClick);
    // you moved the board yourself: Stash stops moving the camera for a while
    const host = $(".surface"); if (host && !host.__v2) { host.__v2 = true; const mine = () => { V.userAt = Date.now(); };
      host.addEventListener("wheel", mine, { passive: true }); host.addEventListener("pointerdown", (e) => { if (!e.target.closest(".v2-b, button")) mine(); }); }
    return true;
  }
  const zoom = () => S.cv?.C?.cam?.z || 1;
  function onClick(e) {
    const c = e.target.closest("[data-t]"); if (c) { api.openAt?.(Number(c.dataset.t)); return; }
  }

  // ── each update: what the director says is on the board now ──────────────────────────────────────────────────
  function update(inp) {
    if (!mount()) return;
    V.lang = inp.lang; V.root.dir = V.dir = inp.lang === "he" ? "rtl" : "ltr"; V.root.dataset.lang = inp.lang;
    V.inp = inp; sources(inp); head();
    if (!V.intro && inp.live && S.cv) { V.intro = true; requestAnimationFrame(() => see({ x: 40, y: 20, w: 1240, h: 640 })); }
    const st = V.prep.state(), now = clock();
    const parts = storyParts({ lines: inp.lines, focus: [], drops: [], ai: inp.ai, live: inp.live, now });
    const r = direct({ lines: inp.lines, lang: inp.lang, pieces: st.pieces, photos: st.photos.filter((p) => st.pieces.some((x) => x.drop === p.drop_id)),
      drops: inp.drops, lost: inp.lostMoments, questions: inp.questions, syllabus: practice()?.deck?.syllabus || api.syllabus?.() || null, parts, now, live: inp.live });
    V.res = r;
    const fresh = r.actions.filter((a) => !V.done.has(a.id));
    if (!fresh.length) return;
    // a reload, a late join, the end of a long pause: what's already there appears at once; only the newest is written
    const show = inp.live && !reduce() && !document.hidden;
    const instant = !show || fresh.length > 4 ? fresh.slice(0, show ? fresh.length - 1 : fresh.length) : [];
    for (const a of fresh) V.done.add(a.id);
    for (const a of instant) run(a, false);
    for (const a of fresh.filter((x) => !instant.includes(x))) V.q.push(a);
    if (instant.length) relayout(false);
    pump();
  }
  function kick() { if (V.inp) update(V.inp); }
  async function pump() {
    if (V.running) return; V.running = true;
    try { while (V.q.length) { const a = V.q.shift(); try { await run(a, true); } catch (e) { console.warn("[v2]", a.id, e); } } }
    finally { V.running = false; setStatus(T("Listening", "מקשיב")); }
  }

  // ── status: one word, like a participant's tile (Listening · Writing · Drawing · Answering) ───────────────────
  function setStatus(t) {
    if (t === V.status) return; V.status = t; const el = $(".v2-st", V.root); if (!el) return;
    el.textContent = t; if (t === "Listening") V.sph?.done(); else V.sph?.work();
  }
  function head() {
    if (!V.root) return;
    const st = V.prep.state(), he = V.lang === "he";
    $(".v2-eyebrow", V.root).textContent = S.cls?.name || "";
    $("h2", V.root).textContent = S.session?.title || "";
    const p = $(".v2-prep", V.root);
    const txt = st.preparing ? (he ? `מכין את השקפים · ${st.done} מתוך ${st.total}` : `Preparing the slides · ${st.done} of ${st.total}`)
      : st.deck ? (he ? `הוכן מ-${st.deck.pages} שקפים` : `Prepared from ${st.deck.pages} slides`) + (st.photos.length ? (he ? ` · ${st.photos.length} צילומים` : ` · ${st.photos.length} photo${st.photos.length > 1 ? "s" : ""}`) : "")
      : st.photos.length ? (he ? `${st.photos.length} צילומי שקפים מהכיתה` : `${st.photos.length} slide photo${st.photos.length > 1 ? "s" : ""} from the class`)
      : (he ? "בלי שקפים · מהמילים של המרצה" : "No slides · from the lecturer's words");
    if (p.textContent !== txt) { p.textContent = txt; p.classList.toggle("busy", !!st.preparing); }
    if (!$(".v2-st", V.root).textContent) $(".v2-st", V.root).textContent = he ? "מקשיב" : "Listening";
  }

  // ── layout: four columns; a block's place is decided once, and blocks below it make room as it grows ─────────
  const colOf = (a) => a.op === "story" ? "story" : a.keep || a.slot === "keep" ? "keep" : (colBottom("a") <= colBottom("b") + 40 ? "a" : "b");
  const colBottom = (c) => { let y = TOP; for (const el of V.cols[c]) y += (el.__h ?? el.offsetHeight) + GAP; return y; };
  const X = (c, w = COLS[c].w) => V.dir === "rtl" ? W - COLS[c].x - w : COLS[c].x;
  function place(el, c) {
    el.style.width = `${COLS[c].w}px`; el.style.left = `${X(c)}px`; el.style.top = `${colBottom(c)}px`; el.__col = c;
    V.cols[c].push(el); V.root.append(el); el.__h = el.offsetHeight;
  }
  function relayout(anim = true) {
    for (const c of Object.keys(V.cols)) { let y = TOP; for (const el of V.cols[c]) { el.__h = el.offsetHeight;
      if (parseFloat(el.style.top) !== y) { el.classList.toggle("v2-slide", anim && !reduce()); el.style.top = `${y}px`; } y += el.__h + GAP; } }
    redrawInk();
    resheet?.({ fit: true });
  }
  function extent() { if (!V.root) return null; const h0 = Math.max(...Object.keys(V.cols).map(colBottom), TOP + 260); return { w: W, h: h0 + 60, rtl: V.dir === "rtl" }; }

  // ── the camera: Stash brings what it writes into view, with the smallest move (never while you're moving it) ──
  function origin() { const L = layer(); return { x: parseFloat(L?.style.left) || 0, y: parseFloat(L?.style.top) || 0 }; }
  async function see(r) {
    if (!S.cv || !V.follow || Date.now() - V.userAt < 25_000 || reduce()) return;
    const host = $(".surface"); if (!host) return;
    const R = host.getBoundingClientRect(), cam = S.cv.C.cam, o = origin();
    let z = cam.z; const want = cl((R.width - 60) / 1440, 0.55, 1); if (Math.abs(z - want) > 0.12 && !V.zoomed) { z = want; V.zoomed = true; }
    const BOT = 132, m = 36;   // the Ask Stash bar floats over the bottom of the board
    const sx = cam.x + (o.x + r.x) * z, sy = cam.y + (o.y + r.y) * z, sw = r.w * z, sh = r.h * z;
    let dx = 0, dy = 0;
    if (sw > R.width - 2 * m) dx = R.width / 2 - (sx + sw / 2); else if (sx < m) dx = m - sx; else if (sx + sw > R.width - m) dx = R.width - m - (sx + sw);
    if (sh > R.height - BOT - 2 * m || sy < m + 10) dy = m + 10 - sy; else if (sy + sh > R.height - BOT - m) dy = R.height - BOT - m - (sy + sh);
    if (z === cam.z && Math.hypot(dx, dy) < 10) return;
    if (z !== cam.z) { // zoom around the block's centre first
      const cx = (o.x + r.x + r.w / 2), cy = (o.y + r.y + r.h / 2);
      return S.cv.glide({ z, x: R.width / 2 - cx * z, y: Math.min(R.height / 2, (R.height - BOT) / 2) - cy * z + Math.max(0, r.h * z / 2 - (R.height - BOT) / 2 + m) }, 700);
    }
    await S.cv.glide({ z, x: cam.x + dx, y: cam.y + dy }, Math.min(620, 260 + Math.hypot(dx, dy) * 0.35));
  }
  const rectOf = (el) => ({ x: parseFloat(el.style.left) || el.offsetLeft, y: parseFloat(el.style.top) || el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });

  // ── think, then write ────────────────────────────────────────────────────────────────────────────────────────
  function wrap(root) {
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) =>
      n.data.trim() && !n.parentElement.closest(".w, svg, .ns, button") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
    const nodes = []; let n; while ((n = tw.nextNode())) nodes.push(n);
    for (const t of nodes) { const f = document.createDocumentFragment();
      for (const part of t.data.split(/(\s+)/)) { if (!part) continue; if (/^\s+$/.test(part)) f.append(part); else { const s = document.createElement("span"); s.className = "w"; s.textContent = part; f.append(s); } }
      t.replaceWith(f); }
    root.querySelectorAll("svg .dr").forEach((p) => { p.style.setProperty("--len", p.getTotalLength ? Math.ceil(p.getTotalLength()) : 300); });
    return [...root.querySelectorAll(".w, .g, .dr")].filter((x) => !x.classList.contains("v"));
  }
  async function stream(el, think = 360) {
    const items = wrap(el); if (!items.length) return;
    let th = null;
    if (think) { th = document.createElement("div"); th.className = "v2-think"; const n = cl(Math.round(el.offsetHeight / 30), 1, 6);
      th.innerHTML = Array.from({ length: n }, (_, i) => `<i style="width:${i === n - 1 && n > 1 ? 45 + (i * 17) % 30 : 72 + (i * 23) % 26}%"></i>`).join("");
      el.append(th); await sleep(think); th.classList.add("out"); }
    const words = items.filter((x) => x.classList.contains("w")).length, step = cl(900 / Math.max(1, words), 7, 22);
    let d = 0; for (const x of items) { x.style.setProperty("--d", `${Math.round(d)}ms`); x.classList.add("v"); d += x.classList.contains("w") ? step : x.classList.contains("dr") ? 140 : 70; }
    await sleep(d + 260); th?.remove();
  }
  const settle = (el) => { for (const x of el.querySelectorAll(".w, .g, .dr")) x.classList.add("v"); };

  // ── the pointer: only while Stash connects, moves, highlights or carries ─────────────────────────────────────
  async function go(x, y) { const P = $(".v2-ptr", V.root); clearTimeout(V.ptrT);
    if (!V.ptrOn) { V.ptr.jump(x - 70, y + 50); P.classList.add("on"); V.ptrOn = true; await sleep(40); } await V.ptr.to(x, y); }
  function say(t) { const l = $(".v2-lbl", V.root); l.textContent = t || ""; l.classList.toggle("on", !!t); if (t) setStatus(t[0].toUpperCase() + t.slice(1)); }
  function rest() { say(""); clearTimeout(V.ptrT); V.ptrT = setTimeout(() => { $(".v2-ptr", V.root)?.classList.remove("on"); V.ptrOn = false; }, 650); }
  async function trace(fn, dur, each) {
    const s = performance.now();
    await new Promise((res) => { const f = (now) => { const p = Math.min(1, (now - s) / dur), e = mj(p); const [x, y] = fn(e); V.ptr.jump(x, y); each?.(e, p); if (p < 1) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  }
  const svgEl = (tag, a) => { const n = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in a) n.setAttribute(k, a[k]); return n; };
  function sizeInk() { const e = extent(); if (!e) return; V.ink.setAttribute("width", W); V.ink.setAttribute("height", e.h); }
  // arrows are kept as data so they follow their blocks when the columns make room
  V.arrows = [];
  function arrowPath(a) {
    const A = V.els.get(a.from), B = V.els.get(a.to); if (!A || !B) return null;
    const ra = rectOf(A), rb = rectOf(B), right = rb.x > ra.x + ra.w / 2;
    const ax = right ? ra.x + ra.w + 4 : ra.x - 4, ay = ra.y + Math.min(40, ra.h / 2), bx = right ? rb.x - 6 : rb.x + rb.w + 6, by = rb.y + Math.min(40, rb.h / 2);
    const same = Math.abs(ra.x - rb.x) < 20;
    const [sx, sy, ex, ey] = same ? [ra.x - 6, ra.y + 28, rb.x - 8, rb.y + 28] : [ax, ay, bx, by];
    const bend = same ? -90 : (ex - sx) * 0.4;
    return { d: `M${sx} ${sy} C${sx + (same ? bend : bend)} ${sy} ${ex - (same ? -bend : bend)} ${ey} ${ex} ${ey}`, ex, ey, ang: same ? 0 : Math.atan2(ey - sy, ex - sx) };
  }
  function redrawInk() { sizeInk(); for (const a of V.arrows) { const p = arrowPath(a); if (!p) continue; a.path.setAttribute("d", p.d); a.head.setAttribute("d", headD(p)); if (a.lab) { const m = a.path.getPointAtLength(a.path.getTotalLength() / 2); a.lab.style.left = `${m.x + 8}px`; a.lab.style.top = `${m.y - 26}px`; } } }
  const headD = (p) => { const back = p.ex - 1 * Math.cos(p.ang), hs = 9, a = p.ang; void back;
    return `M${p.ex - hs * Math.cos(a - 0.45)} ${p.ey - hs * Math.sin(a - 0.45)} L${p.ex} ${p.ey} L${p.ex - hs * Math.cos(a + 0.45)} ${p.ey - hs * Math.sin(a + 0.45)}`; };
  async function arrow(a, show) {
    const p = arrowPath(a); if (!p) return;
    sizeInk();
    const path = svgEl("path", { d: p.d, fill: "none", stroke: "url(#v2-ink-g)", "stroke-width": 2.2, "stroke-linecap": "round" });
    const head = svgEl("path", { d: headD(p), fill: "none", stroke: "var(--sky)", "stroke-width": 2.2, "stroke-linecap": "round", "stroke-linejoin": "round" });
    V.ink.append(path, head); const rec = { ...a, path, head }; V.arrows.push(rec);
    if (a.label) { rec.lab = h(`<div class="v2-ann" dir="auto">${esc(a.label)}</div>`); V.root.append(rec.lab); }
    if (!show) { redrawInk(); return; }
    const len = path.getTotalLength(); path.style.strokeDasharray = len; path.style.strokeDashoffset = len; head.style.opacity = 0; if (rec.lab) rec.lab.style.opacity = 0;
    const s0 = path.getPointAtLength(0), e0 = path.getPointAtLength(len);
    await see({ x: Math.min(s0.x, e0.x) - 30, y: Math.min(s0.y, e0.y) - 30, w: Math.abs(e0.x - s0.x) + 60, h: Math.abs(e0.y - s0.y) + 60 });
    say(V.lang === "he" ? "מחבר" : "connecting"); await go(s0.x, s0.y);
    await trace((e) => { const q = path.getPointAtLength(len * e); return [q.x, q.y]; }, cl(380 + len * 0.6, 460, 900), (e) => { path.style.strokeDashoffset = len * (1 - e); });
    path.style.strokeDasharray = ""; path.style.strokeDashoffset = "";
    head.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, fill: "forwards" }); head.style.opacity = "";
    redrawInk(); if (rec.lab) { rec.lab.style.opacity = ""; await stream(rec.lab, 200); }
    rest();
  }

  // ── the forms: how each kind of piece looks on the board ─────────────────────────────────────────────────────
  const he = () => V.lang === "he";
  const T = (en, hw) => (he() ? hw : en);
  const min = (t) => Number.isFinite(t) ? `<button type="button" class="v2-min ns" data-t="${t}" aria-label="Open the lecture at ${fmt(t)}">${fmt(t)}</button>` : "";
  const src = (a) => a.src === "slide" ? `<span class="v2-src ns">${T("slide", "שקף")} ${a.data.slide}</span>` : a.src === "photo" ? `<span class="v2-src ns">${T("from a photo", "מצילום")}</span>` : "";
  const eb = (a, title) => `<div class="v2-eb"><span dir="auto">${esc(title)}</span>${min(a.minute)}${src(a)}</div>`;
  const yes = /^(had|yes|pros?|היה|יתרונות)$/i, no = /^(didn'?t have|no|cons?|לא היה|חסרונות)$/i;
  function body(a) {
    const d = a.data, f = a.form;
    switch (f) {
      case "term": return `<p dir="auto"><span class="u">${esc(d.term)}</span> — ${esc(d.def)}</p>`;
      case "compare": {
        if (d.cols) return `<div class="v2-cols">${d.cols.map((c) => `<div><div class="v2-h" dir="auto">${esc(c.h)}</div>${c.items.map((x) => `<div class="${yes.test(c.h) ? "yes" : no.test(c.h) ? "no" : ""}" dir="auto">${esc(x)}</div>`).join("")}</div>`).join("")}</div>`;
        return `<div class="v2-cols"><div><div class="v2-h" dir="auto">${esc(d.a.h)}</div><div class="no" dir="auto">${esc(d.a.text)}</div></div><div><div class="v2-h" dir="auto">${esc(d.b.h)}</div><div class="yes" dir="auto">${esc(d.b.text)}</div></div></div>`; }
      case "table": return `<table class="v2-t"><tbody>${d.rows.map((r) => `<tr><td dir="auto">${esc(r.name)}</td>${r.cells.map((c) => `<td dir="auto">${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
      case "list": return `<div class="v2-chips">${d.items.map((x) => `<span class="v2-chip g" dir="auto">${esc(x)}</span>`).join("")}</div>`;
      case "flow": return flowHtml(d);
      case "bar": return `<div class="v2-bar g"><span class="a" style="width:${cl(d.pct, 8, 92)}%" dir="auto">${esc(d.label)} ${d.more ? "&gt; " : "≈ "}${d.pct}%</span><span class="r" dir="auto">${T("everything else", "כל השאר")}</span></div><div class="v2-cap" dir="auto">${esc(d.of)}${d.year ? `, ${esc(d.year)}` : ""}</div>`;
      case "split": return `<div class="v2-bar g">${d.parts.map((p, i) => `<span class="${i ? "r" : "s"}" style="width:${p.pct}%" dir="auto">${esc(p.label)} ${p.pct}%</span>`).join("")}</div>`;
      case "takeaway": return `<p class="v2-take" dir="auto">${esc(d.text)}</p>`;
      case "formula": return `<div class="v2-formula" dir="ltr">${esc(d.expr)}</div>${d.line ? `<p class="v2-note" dir="auto">${esc(d.line)}</p>` : ""}`;
      case "quote": return `<div class="v2-quote" dir="auto">${esc(d.quote)}</div>${d.who ? `<div class="v2-who" dir="auto">${esc(d.who)}</div>` : ""}`;
      case "example": return `${d.bar ? `<div class="v2-bar g"><span class="a" style="width:${cl(d.bar.pct, 8, 92)}%">${d.bar.pct}%</span><span class="r" dir="auto">${esc(d.bar.of || "")}</span></div>` : ""}<p dir="auto">${esc(d.title)}</p>`;
      case "chain": return `<div class="v2-chain">${d.steps.map((s, i) => `${i ? `<span class="v2-to g" aria-hidden="true">${V.dir === "rtl" ? "←" : "→"}</span>` : ""}<span class="v2-step" dir="auto">${esc(s)}</span>`).join("")}</div>`;
      case "plain": return `<p dir="auto">${esc(d.text)}</p>`;
      case "qa": return `<p class="v2-q" dir="auto">“${esc(d.q)}”</p><p dir="auto"><b>${T("The answer:", "התשובה:")}</b> ${esc(d.a)}</p>`;
      case "onething": return `<div class="v2-one" dir="auto"><span class="hl">${esc(d.text)}</span></div>`;
      case "callback": return `<span class="v2-back" dir="auto">↩ ${esc(d.ref)}</span>`;
      case "number": return `<span class="v2-num" dir="auto">${esc(d.split ? d.split.map((s) => `${s.label} ${s.pct}%`).join(" · ") : d.text)}</span>`;
      case "todo": return `<div class="v2-todo" dir="auto"><span class="box" aria-hidden="true"></span><span>${d.when ? `<b>${esc(d.when)}</b> · ` : ""}${esc(d.text)}</span></div>`;
      case "exam": return `<div class="v2-row"><b dir="auto">${esc(d.text)}</b><div class="v2-why" dir="auto">${T("He said", "נאמר")} “${esc(d.said)}” ${min(a.minute)}</div></div>`;
      case "question": return `<p class="v2-q" dir="auto">“${esc(d.q)}”</p>${d.a ? `<p class="v2-ans" dir="auto"><span class="tick" aria-hidden="true"></span><span>${esc(d.a)} ${min(d.a_ms)}</span></p>` : `<p class="v2-note">${T("Not answered yet", "עוד לא נענתה")}</p>`}`;
      case "skipped": return `<div class="v2-todo" dir="auto"><span class="box" aria-hidden="true"></span><span>${esc(d.text)}${d.slide ? ` · ${T("slide", "שקף")} ${d.slide}` : ""}</span></div>`;
      case "photo": return `<figure class="v2-photo ns"><div class="v2-img" role="img" aria-label="${esc(T("A classmate's photo of a slide", "צילום של שקף"))}"></div></figure>`;
      case "emphasis": return "";
      default: return `<p dir="auto">${esc(d.text || d.title || "")}</p>`;
    }
  }
  function flowHtml(d) {
    if (!d.loop || d.nodes.length < 3) return `<div class="v2-chain">${d.nodes.map((s, i) => `${i ? `<span class="v2-to g" aria-hidden="true">${V.dir === "rtl" ? "←" : "→"}</span>` : ""}<span class="v2-step" dir="auto">${esc(s)}</span>`).join("")}</div>`;
    // a loop of three: a triangle of nodes and three arrows drawn like a pen would
    const [a, b, c] = d.nodes;
    return `<div class="v2-loop"><svg viewBox="0 0 380 210" aria-hidden="true"><path class="dr" d="M118 34 Q190 6 262 34"/><path class="dr" d="M300 64 Q300 150 228 176"/><path class="dr" d="M152 176 Q80 150 80 64"/>
      <path class="dr hd" d="M252 26 L262 34 L250 40"/><path class="dr hd" d="M236 168 L228 176 L240 180"/><path class="dr hd" d="M72 74 L80 64 L88 74"/></svg>
      <span class="v2-node g" style="left:0;top:28px" dir="auto">${esc(a)}</span><span class="v2-node g" style="right:0;top:28px" dir="auto">${esc(b)}</span><span class="v2-node g" style="left:50%;translate:-50% 0;bottom:6px" dir="auto">${esc(c)}</span>
      <span class="v2-mid g">${T("network effect", "אפקט רשת")}</span></div>`;
  }
  const TITLE = { term: ["Term", "מושג"], compare: ["Two sides", "שני צדדים"], table: ["Compared", "השוואה"], list: ["", ""], flow: ["How it connects", "איך זה מתחבר"], bar: ["In numbers", "במספרים"],
    split: ["The split", "החלוקה"], takeaway: ["The idea", "הרעיון"], formula: ["Formula", "נוסחה"], quote: ["Said in class", "נאמר"], example: ["Example", "דוגמה"], chain: ["Cause → effect", "סיבה ← תוצאה"],
    plain: ["In plain words", "במילים פשוטות"], qa: ["Asked the room", "שאלה לכיתה"], onething: ["If you remember one thing", "אם תזכרו דבר אחד"], photo: ["", ""] };
  function titleOf(a) {
    const d = a.data;
    if (a.form === "plain") return T(`${d.count} classmates were lost · in plain words`, `${d.count} הלכו לאיבוד · במילים פשוטות`);
    if (a.src !== "live" && d.slideTitle && !["term"].includes(a.form)) return d.slideTitle;
    if (a.form === "list") return d.title;
    if (a.form === "photo") return T(`${d.who}'s photo of the slide`, `הצילום של ${d.who}`);
    return T(...(TITLE[a.form] || ["", ""]));
  }
  const KEEP = { exam: ["Likely on the exam", "כנראה במבחן"], todo: ["To do", "לעשות"], questions: ["Questions from the class", "שאלות מהכיתה"], numbers: ["Numbers from today", "מספרים מהיום"], home: ["Read at home", "לקרוא בבית"] };

  // ── running one action ───────────────────────────────────────────────────────────────────────────────────────
  async function run(a, show) {
    switch (a.op) {
      case "block": return block(a, show);
      case "row": return row(a, show);
      case "into": return into(a, show);
      case "dot": return dot(a, show);
      case "story": return story(a, show);
      case "mark": return mark(a, show);
      case "arrow": return arrow(a, show);
      case "pull": return pull(a, show);
      case "badge": return badge(a, show);
      case "carry": return carry(a, show);
    }
  }
  async function block(a, show) {
    if (a.keep) return row(a, show);
    const cls = a.form === "plain" ? "plain" : a.form === "onething" ? "one" : a.src === "photo" ? "snap" : "";
    const el = h(`<section class="v2-b f-${a.form} ${cls}" data-id="${esc(a.id)}">${eb(a, titleOf(a))}<div class="v2-in">${body(a)}</div></section>`);
    V.els.set(a.id, el);
    if (a.form === "photo") return photo(a, el, show);
    place(el, colOf(a));
    if (!show) { settle(el); return; }
    setStatus(T("Writing", "כותב"));
    wrap(el); await see(rectOf(el)); await stream(el);
    if (a.form === "onething") await mark({ to: a.id, data: { phrase: a.data.text } }, true);
    relayout();
  }
  function keepBlock(k) {
    let el = V.els.get(`keep:${k}`);
    if (!el) { el = h(`<section class="v2-b keep k-${k}" data-id="keep:${k}"><div class="v2-eb"><span>${esc(T(...KEEP[k]))}</span></div><div class="v2-in"></div></section>`); V.els.set(`keep:${k}`, el); place(el, "keep"); el.__new = true; }
    return el;
  }
  async function row(a, show) {
    const k = a.keep || "todo", box = keepBlock(k), fresh = box.__new; box.__new = false;
    const html = k === "numbers" ? body(a) : k === "questions" ? `<div class="v2-row">${body(a)}</div>` : k === "exam" ? body(a) : `<div class="v2-row">${body(a)}</div>`;
    const kid = h(`<div class="v2-kid" data-id="${esc(a.id)}">${html}</div>`); V.els.set(a.id, kid);
    $(".v2-in", box).append(kid);
    if (!show) { settle(box); return; }
    setStatus(T("Writing", "כותב"));
    if (fresh) wrap(box); else wrap(kid);
    await see(rectOf(box));
    if (!fresh && !reduce()) kid.animate([{ height: "0px", opacity: 0 }, { height: `${kid.offsetHeight}px`, opacity: 1 }], { duration: 360, easing: "cubic-bezier(.23,1,.32,1)" });
    await stream(fresh ? box : kid, 320);
    relayout();
  }
  async function into(a, show) {
    const host = V.els.get(a.to) || [...V.els.values()].filter((e) => e.classList?.contains("v2-b") && !e.classList.contains("keep")).at(-1);
    if (!host) return block({ ...a, op: "block" }, show);
    const kid = h(`<div class="v2-kid f-${a.form}">${a.form === "term" ? `<p dir="auto"><span class="u">${esc(a.data.term)}</span> — ${esc(a.data.def)}</p>` : body(a)}</div>`);
    V.els.set(a.id, host); $(".v2-in", host).append(kid);
    if (!show) { settle(kid); return; }
    setStatus(T("Writing", "כותב"));
    wrap(kid); const h0 = kid.offsetHeight; await see(rectOf(host));
    if (!reduce()) kid.animate([{ height: "0px", opacity: 0 }, { height: `${h0}px`, opacity: 1 }], { duration: 380, easing: "cubic-bezier(.23,1,.32,1)" });
    await sleep(140); await stream(kid, 300); relayout();
  }
  async function story(a, show) {
    let el = V.els.get("story");
    if (!el) { el = h(`<section class="v2-b story" data-id="story"><h3 dir="auto">${esc(T("The story so far", "הסיפור עד עכשיו"))}</h3><div class="v2-in"></div></section>`); V.els.set("story", el); place(el, "story"); if (show) wrap(el); else settle(el); }
    const kid = h(`<div class="v2-kid"><div class="v2-part ns">${esc(T("Part", "חלק"))} ${a.n} · <span dir="auto">${esc(a.title)}</span> ${min(a.t_ms)}</div><p dir="auto" class="${a.by === "ai" ? "ai" : ""}">${esc(a.gist)}</p></div>`);
    $(".v2-in", el).append(kid);
    if (!show) { settle(el); return; }
    setStatus(T("Writing", "כותב"));
    wrap(kid); await see(rectOf(el)); await stream(kid, 380); relayout();
  }
  // the timeline: dots in date order; a new date makes room and the line extends
  async function dot(a, show) {
    const d = a.data, key = `${d.year}-${String(d.month + 1).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
    if (V.tl.some((x) => x.key === key)) return;
    const li = h(`<li class="v2-dot"><i></i><div class="t"><b dir="auto">${esc(d.when)}</b><span dir="auto">${esc(d.label)}</span></div></li>`);
    V.tl.push({ key, li }); V.tl.sort((x, y) => x.key.localeCompare(y.key));
    const ol = $(".v2-tl ol", V.root); ol.append(li);
    const x0 = COLS.a.x, x1 = COLS.keep.x + COLS.keep.w, n = V.tl.length, step = n > 1 ? Math.min(200, (x1 - x0 - 190) / (n - 1)) : 0;
    const line = $(".v2-tl-line line", V.root);
    Object.assign($(".v2-tl", V.root).style, { left: `${V.dir === "rtl" ? W - x1 : x0}px`, width: `${x1 - x0}px`, top: `${TL_Y - 90}px` });
    const lw = n > 1 ? step * (n - 1) + 40 : 40;
    line.setAttribute("x1", V.dir === "rtl" ? x1 - x0 - 10 : 10); line.setAttribute("x2", V.dir === "rtl" ? x1 - x0 - 10 - lw : 10 + lw); line.setAttribute("y1", 90); line.setAttribute("y2", 90);
    V.tl.forEach((x, i) => { const px = 10 + i * step; x.li.style[V.dir === "rtl" ? "right" : "left"] = `${px}px`; x.li.classList.toggle("up", i % 2 === 0); });
    if (!show) { settle(li); return; }
    setStatus(T("Writing", "כותב"));
    await see({ x: V.dir === "rtl" ? W - x1 : x0, y: TL_Y - 100, w: Math.min(x1 - x0, lw + 160), h: 200 });
    li.classList.add("pop"); wrap(li); await stream(li, 200);
  }
  // a highlighter sweep under the words that matter, the pointer at the end of the stroke
  async function mark(a, show) {
    const host = V.els.get(a.to); if (!host) return;
    const want = String(a.data.phrase || "").toLowerCase().replace(/[.…]+$/, "");
    let target = host.querySelector(".hl:not(.done)");
    if (!target) {
      // find the phrase in the block's words and wrap it
      const ws = [...host.querySelectorAll(".v2-in .w")]; const toks = want.split(/\s+/).filter(Boolean);
      for (let i = 0; i < ws.length && !target; i++) { const seq = ws.slice(i, i + toks.length); if (seq.length === toks.length && seq.every((w, k) => w.textContent.toLowerCase().replace(/[,.;:“”"]/g, "") === toks[k].replace(/[,.;:“”"]/g, ""))) {
        const span = document.createElement("span"); span.className = "hl"; seq[0].before(span); for (const w of seq) { const sp = w.nextSibling; span.append(w); if (sp?.nodeType === 3 && w !== seq.at(-1)) span.append(sp); } target = span; } }
    }
    if (!target) return;
    if (!show) { target.classList.add("done"); return; }
    const L = V.root.getBoundingClientRect(), z = zoom();
    const rs = [...target.getClientRects()].map((r) => [(r.left - L.left) / z, (r.bottom - L.top) / z - 3, r.width / z]); if (!rs.length) return;
    await see(rectOf(host)); say(T("highlighting", "מסמן")); await go(rs[0][0], rs[0][1]);
    const tot = rs.reduce((s, r) => s + r[2], 0);
    target.animate([{ backgroundSize: "0% 78%" }, { backgroundSize: "100% 78%" }], { duration: 620, easing: "cubic-bezier(.77,0,.175,1)", fill: "forwards" });
    await trace((e) => { let d = e * tot; for (const [x, y, w] of rs) { if (d <= w) return [V.dir === "rtl" ? x + w - d : x + d, y]; d -= w; } const l = rs.at(-1); return [l[0] + l[2], l[1]]; }, 620);
    target.classList.add("done"); target.getAnimations().forEach((x) => x.cancel()); rest();
  }
  // a classmate's drop goes next to the idea it is about: the pointer fetches it from Live drops
  async function pull(a, show) {
    const host = V.els.get(a.to); if (!host) return;
    const card = $(`.r3-card[data-drop="${CSS.escape(a.drop)}"]`);
    const d = (V.inp?.drops || []).find((x) => x.id === a.drop); if (!d) return;
    const r = rectOf(host), c = host.__col || "a";
    const pin = h(`<div class="v2-pin" data-to="${esc(a.to)}"><div class="by"><span class="av">${esc([...String(d.who)][0] || "")}</span>${esc(d.who)} ${T(d.kind === "note" ? "dropped a note" : "dropped a link", d.kind === "note" ? "השאיר/ה פתק" : "השאיר/ה קישור")}</div><div class="ttl" dir="auto">${esc(d.title)}</div></div>`);
    // it hangs just under the idea it belongs to, a little in from the edge (the column makes room for it)
    const k = V.cols[c].indexOf(host); V.cols[c].splice(k + 1, 0, pin); pin.__col = c;
    pin.style.left = `${V.dir === "rtl" ? X(c) + 28 : X(c) + COLS[c].w - 258}px`; pin.style.top = `${r.y + r.h + GAP}px`;
    V.root.append(pin); relayout(show);
    if (!show || !card) return;
    pin.style.visibility = "hidden";
    await see({ x: r.x, y: r.y, w: r.w + 240, h: 140 });
    const cr = card.getBoundingClientRect(), L = V.root.getBoundingClientRect(), z = zoom();
    say(T(`placing ${d.who}'s ${d.kind === "note" ? "note" : "link"}`, "מצמיד את ההדבקה")); await go((cr.left - L.left) / z + 24, (cr.top - L.top) / z + 18);
    const fl = pin.cloneNode(true); fl.classList.add("v2-flyer"); fl.style.visibility = ""; document.body.append(fl);
    await see(rectOf(pin));
    const pr = { x: parseFloat(pin.style.left), y: parseFloat(pin.style.top) }, s0 = cr.width / (230 * z);
    await trace((e) => { const x = (cr.left - L.left) / z + (pr.x - (cr.left - L.left) / z) * e, y = (cr.top - L.top) / z + (pr.y - (cr.top - L.top) / z) * e - Math.sin(e * Math.PI) * 50;
      const sc = (s0 + (1 - s0) * e) * z; fl.style.transform = `translate(${L.left + x * z}px, ${L.top + y * z}px) scale(${sc})`; return [x + 24, y + 18]; }, 820);
    pin.style.visibility = ""; fl.remove(); rest();
  }
  async function badge(a, show) {
    const host = V.els.get(a.to); if (!host) return;
    const kid = host.classList?.contains("v2-kid") ? host : $(".v2-kid:last-child", host) || host;
    const b = h(`<div class="v2-badge"><span class="av">${esc([...String(a.who)][0] || "")}</span>${esc(T(`${a.who} noted this too`, `${a.who} רשמ/ה את זה גם`))}</div>`);
    (kid.querySelector(".v2-row") || kid).append(b);
    if (show && !reduce()) b.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: "cubic-bezier(.23,1,.32,1)" });
    relayout(show);
  }
  // homework: the numbers you'll need are carried over from "Numbers from today"
  async function carry(a, show) {
    const to = V.els.get(a.to), box = V.els.get("keep:numbers"); if (!to || !box) return;
    const nums = a.from.map((id) => V.els.get(id)).filter(Boolean);
    const tgt = to.classList.contains("v2-kid") ? to : to;
    const wrapEl = h(`<div class="v2-carry"><div class="v2-h">${esc(T("Numbers from today you can use", "מספרים מהיום שאפשר להשתמש בהם"))}</div></div>`); tgt.append(wrapEl);
    for (const n of nums) {
      const chip = h(`<span class="v2-num">${esc(n.textContent.trim())}</span>`); wrapEl.append(chip);
      if (!show) continue;
      chip.style.visibility = "hidden"; relayout(false);
      const L = V.root.getBoundingClientRect(), z = zoom(), from = n.getBoundingClientRect(), dest = chip.getBoundingClientRect();
      await see(rectOf(box.__col === tgt.closest(".v2-b")?.__col ? box : tgt.closest(".v2-b") || box));
      say(T("bringing the numbers", "מביא את המספרים")); await go((from.left - L.left) / z + 8, (from.top - L.top) / z + from.height / 2 / z);
      n.animate([{ background: "var(--butter-fill)" }, { background: "transparent" }], { duration: 1200 });
      const fl = chip.cloneNode(true); fl.classList.add("v2-flyer"); fl.style.visibility = ""; document.body.append(fl);
      const f0 = { x: (from.left - L.left) / z, y: (from.top - L.top) / z }, f1 = { x: (dest.left - L.left) / z, y: (dest.top - L.top) / z };
      await trace((e) => { const x = f0.x + (f1.x - f0.x) * e, y = f0.y + (f1.y - f0.y) * e - Math.sin(e * Math.PI) * 40; fl.style.transform = `translate(${L.left + x * z}px, ${L.top + y * z}px) scale(${z})`; return [x + 8, y + 12]; }, 720);
      chip.style.visibility = ""; fl.remove();
    }
    rest(); relayout();
  }
  // a classmate's photo of a slide: it flies out of Live drops, lands where the next piece goes, and grows into it
  async function photo(a, el, show) {
    const d = (V.inp?.drops || []).find((x) => x.id === a.data.drop_id);
    const box = $(".v2-img", el), img = document.createElement("img"); img.alt = ""; box?.append(img);
    const path = d?.item?.file?.thumb_path || d?.item?.file?.path;
    if (d?.item?.src) img.src = d.item.src; else if (path) S.be.fileUrl?.(path).then((u) => { if (u) img.src = u; }).catch(() => {});
    const main = a.data.main;
    if (main) { const kid = h(`<div class="v2-kid">${body({ form: main.kind, data: main, src: "photo" })}</div>`); $(".v2-in", el).append(kid); V.els.set(main.id, el); }
    img.addEventListener("load", () => relayout(false), { once: true });
    place(el, colOf(a));
    if (!show) { settle(el); return; }
    const card = $(`.r3-card[data-drop="${CSS.escape(a.data.drop_id)}"]`);
    const kid = $(".v2-kid", el); if (kid) kid.style.display = "none";
    await see(rectOf(el));
    if (card && !reduce()) {
      const L = V.root.getBoundingClientRect(), z = zoom(), cr = card.getBoundingClientRect(), er = el.getBoundingClientRect();
      el.style.visibility = "hidden";
      say(T(`placing ${a.data.who}'s photo`, "מצמיד את הצילום")); await go((cr.left - L.left) / z + 24, (cr.top - L.top) / z + 20);
      const fl = el.cloneNode(true); fl.classList.add("v2-flyer"); fl.style.visibility = ""; fl.style.width = `${el.offsetWidth}px`; fl.style.left = "0"; fl.style.top = "0"; document.body.append(fl);
      const s0 = cr.width / er.width * z;
      await trace((e) => { const x = cr.left + (er.left - cr.left) * e, y = cr.top + (er.top - cr.top) * e - Math.sin(e * Math.PI) * 70, sc = s0 + (z - s0) * e;
        fl.style.transform = `translate(${x}px, ${y}px) scale(${sc})`; return [(x - L.left) / z + 24, (y - L.top) / z + 20]; }, 900);
      el.style.visibility = ""; fl.remove(); rest();
    }
    // it grows into the piece
    if (kid) { kid.style.display = ""; setStatus(T("Reading the photo", "קורא את הצילום")); wrap(kid); const h0 = kid.offsetHeight;
      if (!reduce()) kid.animate([{ height: "0px", opacity: 0 }, { height: `${h0}px`, opacity: 1 }], { duration: 520, easing: "cubic-bezier(.23,1,.32,1)" });
      await sleep(200); await stream(kid, 520); }
    relayout();
  }
  
  // ── Hey Stash: a private answer, written beside what it read; the sphere points at it (agent.js) ───────────────
  async function answer({ q, text }) {
    if (!mount()) return false;
    const want = new Set(terms(`${q} ${text}`));
    const read = [...V.els.entries()].filter(([k, e]) => e.classList?.contains("v2-b") && !k.startsWith("keep:")).map(([, e]) => e)
      .filter((e, i, all) => all.indexOf(e) === i).map((el) => ({ el, k: terms(el.innerText).filter((w) => want.has(w)).length })).filter((x) => x.k >= 2).sort((a, b) => b.k - a.k).slice(0, 2).map((x) => x.el);
    const shown = q.replace(/^\s*(hey|hi|ok)\s+stash[,:!.]?\s*/i, "").replace(/^היי\s+סטאש[,:]?\s*/, "");
    const near = read[0];
    await agent.answer({ from: $(".r3-stash .sph") || $(".r3-ask .sph"), read, place: () => {
      const el = h(`<section class="v2-b answer" data-id="ans:${Date.now()}"><div class="v2-eb"><span>${esc(T(`You asked · “${shown || q}”`, `שאלת · „${shown || q}”`))}</span></div><div class="v2-in"><p dir="auto">${esc(text)}</p></div>
        <footer><span class="v2-only">${esc(T("Only you", "רק את/ה"))}</span><button type="button" class="v2-share">${esc(T("Share with the class", "שיתוף עם הכיתה"))}</button></footer></section>`);
      const c = near?.__col && near.__col !== "story" ? near.__col : colOf({});
      if (near && V.cols[c].includes(near)) { V.cols[c].splice(V.cols[c].indexOf(near) + 1, 0, el); el.style.width = `${COLS[c].w}px`; el.style.left = `${X(c)}px`; el.__col = c; V.root.append(el); relayout(); }
      else place(el, c);
      requestAnimationFrame(() => see(rectOf(el)));   // the answer is never left under the Ask bar
      $(".v2-share", el).addEventListener("click", () => { if (S.askUI?.share?.(`${shown || q}\n${text}`)) { el.classList.add("shared"); $(".v2-only", el).textContent = T("Shared with the class", "שותף עם הכיתה"); $(".v2-share", el).remove(); } });
      return el; } });
    return true;
  }

  return { update, extent, answer, state: V, kick, relayout };
}
