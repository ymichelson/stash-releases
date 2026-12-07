// Stash at work on the board (classhub/DECISIONS.md J24; film + research: docs/design/agentic-board-2026-11/).
// Two presences, never at the same time on the same job:
//   · WRITING has no cursor (Jonathan, 23 Nov: a cursor sitting on the text "is pretty dumb"): a short thinking
//     shimmer where the words will be, then the words stream in, a few at a time.
//   · the POINTER (Stash's colours) only when Stash points at, moves, connects or creates something on the shared
//     board: an arrow grows behind it, a highlighter sweeps under it, it carries a drop. A small pill says what it's
//     doing. Everyone sees it, because everyone sees the same board appear.
//   · the SPHERE (the living colour sphere, with eyes) while Stash ANSWERS you ("Hey Stash, …"): it leaves the Stash
//     bar, points at the cards it read, and the answer is written next to them, only for you.
// Calm at rest: one job at a time from a queue; when the queue is empty the pointer leaves and no frame runs.
// Reduced motion, a hidden tab, or a board that isn't live: no travel, no typing — things simply appear.
// Motion: ../motion.js (a hand's arc, minimum-jerk speed, one small overshoot); the camera never moves for it.
import { mover } from "../motion.js";

const mj = (t) => t * t * t * (10 - 15 * t + 6 * t * t);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_QUEUE = 3, STALE_MS = 3000;   // more new things than this at once (a reload, a catch-up): the rest appear without a show

const POINTER = `<svg viewBox="0 0 22 24" aria-hidden="true"><defs><linearGradient id="sb-ag-g" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" style="stop-color:var(--coral)"/><stop offset=".5" style="stop-color:var(--butter)"/><stop offset="1" style="stop-color:var(--sky)"/></linearGradient></defs>
  <path d="M2.2 1.6l16.4 9.4-7.2 1.7 3.9 7.4-3 1.7-3.9-7.4-5.4 5.2z" fill="url(#sb-ag-g)"/></svg>`;

/** Which text nodes of a new thing get written (not its buttons and minute chips). */
function textNodes(el) {
  const out = [], tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) =>
    n.data.trim() && !n.parentElement.closest("button, .sb-acts, footer, .sb-kick, time, .ag-keep") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
  let n; while ((n = tw.nextNode())) out.push(n);
  return out;
}

export function createAgent({ layer, sphere, live = () => true }) {
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const show = () => live() && !reduce() && !document.hidden;
  const queue = []; let running = false, el = null, ptr = null, pill = null, restT = 0, z = 1;

  // ── the pointer lives inside the board (layer coordinates), so a camera move never leaves it behind ───────────
  function mount() {
    const L = layer(); if (!L) return null;
    if (el?.isConnected && el.parentElement === L) return el;
    el = document.createElement("div"); el.className = "sb-agent"; el.setAttribute("aria-hidden", "true");
    el.innerHTML = `<div class="sb-ag-ptr">${POINTER}</div><div class="sb-ag-pill"></div>`;
    L.append(el); pill = el.querySelector(".sb-ag-pill");
    const p = el.querySelector(".sb-ag-ptr");
    ptr = mover(({ x, y, vx }) => {
      const tilt = Math.max(-6, Math.min(6, vx * 0.004));
      p.style.transform = `translate(${x}px, ${y}px) scale(${1 / z}) rotate(${tilt}deg)`;
      pill.style.transform = `translate(${x + 20 / z}px, ${y + 22 / z}px) scale(${1 / z})`;
    }, { stiffness: 300 });
    return el;
  }
  const zoom = () => { const L = layer(); const r = L?.getBoundingClientRect(); return r && L.offsetWidth ? r.width / L.offsetWidth : 1; };
  const toLayer = (sx, sy) => { const r = layer().getBoundingClientRect(); return [(sx - r.left) / z, (sy - r.top) / z]; };
  const say = (t) => { if (!pill) return; pill.textContent = t || ""; pill.classList.toggle("on", !!t); };

  async function goTo(sx, sy, o) {
    const [x, y] = toLayer(sx, sy);
    if (!el.classList.contains("on")) { ptr.jump(x - 60 / z, y + 40 / z); el.classList.add("on"); await sleep(30); }
    await ptr.to(x, y, o);
  }
  const at = (node, fx = 0, fy = 0.5) => { const r = node.getBoundingClientRect(); return [r.left + r.width * fx, r.top + r.height * fy]; };

  // ── the kinds of work ─────────────────────────────────────────────────────────────────────────────────────────
  /** Hide a new thing's words now (it keeps its size); `write` brings them back at the pointer. */
  function hold(node) {
    if (node.__agHeld) return node.__agHeld;
    const nodes = textNodes(node), full = nodes.map((n) => n.data);
    node.style.minHeight = `${node.offsetHeight}px`; nodes.forEach((n) => { n.data = ""; });
    node.classList.add("sb-ag-held");
    const held = { nodes, full, done: false, restore() { if (held.done) return; held.done = true; nodes.forEach((n, i) => { n.data = full[i]; }); node.style.minHeight = ""; node.classList.remove("sb-ag-held"); } };
    node.__agHeld = held; return held;
  }
  // Think, then write: the held lines shimmer for a moment, then the words stream in whole (never half a word),
  // ~70 characters a second, never longer than 2.6 s. No cursor. The text changes ~16 times a second, not every frame.
  async function write(node) {
    const held = hold(node), total = held.full.reduce((s, t) => s + t.length, 0);
    if (!total) return held.restore();
    node.classList.add("sb-ag-think"); await sleep(Math.min(700, 320 + total * 2)); node.classList.remove("sb-ag-think");
    if (held.done) return;
    const dur = Math.max(450, Math.min(2600, total * 14)), t0 = performance.now(); let last = -1, lastT = 0;
    node.classList.add("sb-ag-writing"); node.classList.remove("sb-ag-held");
    await new Promise((res) => {
      const f = (now) => {
        if (held.done) return res();
        const k = Math.min(1, (now - t0) / dur);
        if (k < 1 && now - lastT < 60) return requestAnimationFrame(f);
        lastT = now; let left = Math.round(total * k);
        if (left !== last) { last = left;
          for (let i = 0; i < held.nodes.length; i++) { const n = held.nodes[i], full = held.full[i];
            let c = Math.min(full.length, left); if (c < full.length) { const sp = full.lastIndexOf(" ", c); c = sp > 0 ? sp : 0; }   // whole words
            if (n.data.length !== c) n.data = full.slice(0, c); left -= Math.min(full.length, left); if (left <= 0) { for (let j = i + 1; j < held.nodes.length; j++) if (held.nodes[j].data) held.nodes[j].data = ""; break; } } }
        if (k < 1) requestAnimationFrame(f); else res();
      };
      requestAnimationFrame(f);
    });
    held.restore(); node.classList.remove("sb-ag-writing");
  }
  /** An SVG path (inside the board) drawn like a pen stroke, the pointer at its tip. */
  async function stroke(path, ms = 900) {
    const L = path.getTotalLength(); path.style.strokeDasharray = `${L} ${L}`; path.style.strokeDashoffset = `${L}`;
    const p0 = path.getPointAtLength(0), [sx, sy] = svgToScreen(path, p0); await goTo(sx, sy, { dur: 520 });
    const t0 = performance.now();
    await new Promise((res) => { const f = (now) => { const k = Math.min(1, (now - t0) / ms), e = mj(k), q = path.getPointAtLength(L * e);
      path.style.strokeDashoffset = `${L * (1 - e)}`; const [x, y] = toLayer(...svgToScreen(path, q)); ptr.jump(x, y);
      if (k < 1) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    path.style.strokeDasharray = ""; path.style.strokeDashoffset = "";
  }
  const svgToScreen = (path, p) => { const m = path.getScreenCTM(); return m ? [p.x * m.a + p.y * m.c + m.e, p.x * m.b + p.y * m.d + m.f] : [p.x, p.y]; };
  /** A highlighter swept under a phrase (a <mark class="sb-mk">), line by line. */
  async function sweep(mark, ms = 1000) {
    const lines = [...mark.getClientRects()].filter((r) => r.width > 3); if (!lines.length) return mark.classList.add("on");
    const rtl = getComputedStyle(mark).direction === "rtl", total = lines.reduce((s, r) => s + r.width, 0);
    await goTo(rtl ? lines[0].right : lines[0].left, lines[0].top + lines[0].height * 0.7, { dur: 520 });
    mark.animate([{ backgroundSize: "0% 70%" }, { backgroundSize: "100% 70%" }], { duration: ms, easing: "linear" });
    mark.classList.add("on");
    for (const r of lines) { const [x, y] = toLayer(rtl ? r.left : r.right, r.top + r.height * 0.7); await ptr.to(x, y, { dur: ms * r.width / total }); }
  }

  // ── the queue ─────────────────────────────────────────────────────────────────────────────────────────────────
  /** job = { label, target: Element, kind: "write" | "stroke" | "sweep" | "tidy", node?, path?, mark?, after?() } */
  function add(job) {
    if (job.kind === "write") hold(job.node);
    if (!show() || queue.length >= MAX_QUEUE) return instant(job);
    job.at = performance.now(); queue.push(job); if (!running) run();
  }
  function instant(job) {
    job.node?.__agHeld?.restore(); job.mark?.classList.add("on"); job.after?.();
  }
  async function run() {
    running = true; clearTimeout(restT);
    if (!mount()) { running = false; queue.splice(0).forEach(instant); return; }
    while (queue.length) {
      const job = queue.shift();
      // gone, hidden, or waited too long behind other work (a fast lecture): it simply appears
      if (!show() || !job.target?.isConnected || performance.now() - job.at > STALE_MS) { instant(job); continue; }
      z = zoom(); say(job.label);
      try {
        if (job.kind === "write") { el.classList.remove("on"); say(""); await write(job.node); }   // no cursor on writing
        else if (job.kind === "stroke") await stroke(job.path, job.ms);
        else if (job.kind === "sweep") await sweep(job.mark);
        else if (job.kind === "tidy") { const [x, y] = at(job.target, 0.5, 0.5); await goTo(x, y); await sleep(120); }
      } catch { /* the board redrew under it: it simply appears */ }
      instant(job); await sleep(140);
    }
    say(""); running = false;
    restT = setTimeout(() => { if (!running) el?.classList.remove("on"); }, 700);   // it leaves; nothing runs at rest
  }

  // ── answering: the sphere, from the Stash bar to what it read, then the answer is written beside it ─────────────
  let sph = null, sphEl = null, sphMove = null;
  async function answer({ from, read = [], place, label = "Reading" }) {
    if (!show()) { place?.(); return; }
    if (!sphEl?.isConnected) {
      sphEl = document.createElement("div"); sphEl.className = "sb-ag-sphere"; sphEl.setAttribute("aria-hidden", "true");
      sph = sphere(26); sphEl.append(sph.cv); document.body.append(sphEl);
      sphMove = mover(({ x, y }) => { sphEl.style.transform = `translate(${x - 13}px, ${y - 13}px)`; }, { stiffness: 280 });
    }
    const f = from?.getBoundingClientRect(); sphMove.jump(f ? f.left + f.width / 2 : innerWidth / 2, f ? f.top + f.height / 2 : innerHeight - 80);
    sphEl.classList.add("on"); sph.work(); sph.eyes?.(true); await sleep(380);
    for (const r of read.slice(0, 3)) {
      if (!r.isConnected) continue; const b = r.getBoundingClientRect();
      if (b.bottom < 0 || b.top > innerHeight) continue;
      const dx = b.right - 6 - sphMove.x, dy = b.top + 14 - sphMove.y, d = Math.hypot(dx, dy) || 1; sph.look?.(dx / d, dy / d);
      await sphMove.to(b.right - 6, b.top + 14); r.classList.remove("sb-ag-ring"); void r.offsetWidth; r.classList.add("sb-ag-ring"); await sleep(420);
    }
    const node = place?.();
    if (node) {
      const b = node.getBoundingClientRect(); await sphMove.to(b.left + 8, b.top + 10);
      await writeAt(node, (x, y) => sphMove.to(x + 12, y, { dur: 80 }));
    }
    sph.smile?.(700); await sleep(600); sph.eyes?.(false); sph.done();
    const home = from?.getBoundingClientRect(); if (home) await sphMove.to(home.left + home.width / 2, home.top + home.height / 2, { dur: 650 });
    sphEl.classList.remove("on");
  }
  // the same writing as the pointer's, with another nib (the sphere, in screen coordinates)
  async function writeAt(node, nib) {
    const held = hold(node), total = held.full.reduce((s, t) => s + t.length, 0), dur = Math.max(600, Math.min(3200, total * 16)), t0 = performance.now(); let last = 0;
    await new Promise((res) => { const f = (now) => { if (held.done) return res();
      const want = Math.round(total * Math.min(1, (now - t0) / dur)); let left = want, i = 0;
      for (; i < held.nodes.length; i++) { const n = held.nodes[i], full = held.full[i]; const k = Math.min(full.length, left); if (n.data.length !== k) n.data = full.slice(0, k); left -= k; if (left <= 0) break; }
      if (now - last > 50) { last = now; const n = held.nodes[Math.min(i, held.nodes.length - 1)];
        if (n?.data.length) { const r = document.createRange(); r.setStart(n, n.data.length - 1); r.setEnd(n, n.data.length); const b = [...r.getClientRects()].pop(); if (b) nib(b.right, b.top + b.height * 0.5); } }
      if (want < total) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    held.restore();
  }

  return { add, hold, answer, get busy() { return running; } };
}
