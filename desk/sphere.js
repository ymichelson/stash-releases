// Stash's AI symbol on the web: the living colour sphere (docs/brand/BRAND.md "AI sphere"), ported from
// docs/brand/ai-symbol-2026-11/4-living-sphere-CHOSEN.html and Sources/Stash/Views/AISphere.swift.
// Still at rest (frame 4.4, drawn once). While Stash works: three dots melt into the sphere and the colours swirl.
// When done: one glow, then it holds still. No timer runs while it is still.
// Face (proposed, classhub/design/MASCOT.md): while Stash works on the desk it may open two calm eyes — the landing
// page's character, drawn on this sphere. They look where Stash looks, blink now and then, smile (^ ^) when a job
// is done, then close as the sphere settles. No mouth. Closed eyes = the plain brand sphere.

const TAU = Math.PI * 2, W = TAU / 3.4;
const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const seg = (p, a, b) => cl((p - a) / (b - a));
const sm = (t) => t * t * (3 - 2 * t);
const io = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const bump = (t, c, w) => Math.exp(-Math.pow((t - c) / w, 2));

function readColours() {
  const cs = getComputedStyle(document.documentElement);
  const hex = (name) => { const v = cs.getPropertyValue(name).trim().replace("#", "");
    return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)]; };
  return { COL: [hex("--coral"), hex("--butter"), hex("--sky")], WHITE: hex("--white"), EYE: `rgb(${hex("--graphite-bottom").join(" ")})`, HI: `rgb(${hex("--white").join(" ")})` };
}
const mixc = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

function pose(t, mode, startedAt, doneAt, C) {
  // mode: "still" | "work"
  const ROW = [-0.8, 0, 0.8];
  const wait = (i) => ({ x: ROW[i], y: -0.17 * Math.pow(Math.sin(Math.PI * (t * 1.3 - i * 0.22)), 2), r: 0.2, c: C.WHITE });
  const alive = (i) => { const a = W * t + i * TAU / 3, rho = 0.34 + 0.05 * Math.sin(t * 1.7 + i * 2.1);
    return { x: Math.cos(a) * rho, y: Math.sin(a) * rho, r: 0.66 * (1 + 0.035 * Math.sin(TAU * t / 3.6 + i)), c: C.COL[i] }; };
  const melt = (i, p) => { const turns = 2 * TAU * io(p), spread = sm(seg(p, 0, 0.3)), k = io(seg(p, 0.22, 1));
    const a = W * t + i * TAU / 3 + turns, rho = mix(0.9, 0.34 + 0.05 * Math.sin(t * 1.7 + i * 2.1), k);
    const ring = { x: Math.cos(a) * rho, y: Math.sin(a) * rho, r: mix(0.2, 0.66 * (1 + 0.035 * Math.sin(TAU * t / 3.6 + i)), k), c: mixc(C.WHITE, C.COL[i], sm(seg(p, 0.15, 0.8))) };
    const w = wait(i); return { x: mix(w.x, ring.x, spread), y: mix(w.y, ring.y, spread), r: mix(w.r, ring.r, spread), c: mixc(w.c, ring.c, spread) }; };
  const out = []; let glow;
  if (mode === "still") { for (let i = 0; i < 3; i++) out.push(alive(i)); glow = 0.34; }
  else {
    const p = startedAt == null ? 1 : (t - startedAt) / 0.9;
    for (let i = 0; i < 3; i++) out.push(p < 1 ? melt(i, cl(p)) : alive(i));
    const pulse = doneAt != null ? bump(t, doneAt + 0.25, 0.28) : 0;
    for (const b of out) b.r *= 1 + 0.13 * pulse;
    glow = (p < 1 ? sm(cl(p)) : 1) * (0.32 + 0.08 * Math.sin(TAU * t / 3.6)) + 0.7 * pulse;
  }
  return { b: out, glow };
}

function render(o, st) {
  const { N, U, img } = o, d = img.data, B = st.b, n = B.length; let cx = 0, cy = 0, wt = 0, gc = [0, 0, 0];
  for (const b of B) { const w = b.r * b.r; cx += b.x * w; cy += b.y * w; wt += w; gc[0] += b.c[0] * w; gc[1] += b.c[1] * w; gc[2] += b.c[2] * w; }
  cx /= wt; cy /= wt; gc = gc.map((v) => v / wt); const R = Math.sqrt(wt) * 0.95, edge = o.edge, h = N / 2;
  for (let py = 0; py < N; py++) { const y = (py + 0.5 - h) / U; for (let px = 0; px < N; px++) { const x = (px + 0.5 - h) / U;
    let f = 0, r = 0, g = 0, bl = 0, ws = 0;
    for (let k = 0; k < n; k++) { const b = B[k], dx = x - b.x, dy = y - b.y, q = b.r * b.r / (dx * dx + dy * dy + 1e-6); f += q; const w = q * q; r += b.c[0] * w; g += b.c[1] * w; bl += b.c[2] * w; ws += w; }
    const a = cl((f - 1 + edge) / (2 * edge)), i4 = (py * N + px) * 4;
    r /= ws; g /= ws; bl /= ws;
    const sx = (x - cx) / R + 0.38, sy = (y - cy) / R + 0.42, sh = 0.6 * Math.exp(-(sx * sx + sy * sy) / 0.09), dep = 0.86 + 0.14 * cl((f - 1) * 1.6);
    r = mix(r * dep, 255, sh); g = mix(g * dep, 255, sh); bl = mix(bl * dep, 255, sh);
    const dc = Math.hypot(x - cx, y - cy), ga = st.glow * 0.55 * Math.exp(-Math.max(0, dc - R * 0.8) / 0.38) * (1 - a), A = a + ga;
    if (A < 0.003) { d[i4 + 3] = 0; continue; }
    d[i4] = (r * a + gc[0] * ga) / A; d[i4 + 1] = (g * a + gc[1] * ga) / A; d[i4 + 2] = (bl * a + gc[2] * ga) / A; d[i4 + 3] = A * 255; } }
  o.ctx.putImageData(img, 0, 0);
  if (o.f && o.f.open > 0.02) eyes(o, cx * o.U + h, cy * o.U + h, R * o.U);
}

// two vertical ovals (graphite) with a white catch-light; blink squashes them; happy turns them into soft ^ arcs
function eyes(o, X, Y, Rp) {
  const f = o.f, g = o.ctx, open = f.open * f.blink, gap = Rp * 0.33, lx = f.lx * Rp * 0.24, ly = f.ly * Rp * 0.17;
  const w = Rp * 0.135, hh = Rp * 0.235 * Math.max(0.08, open);
  for (const s of [-1, 1]) {
    const ex = X + s * gap + lx, ey = Y - Rp * 0.06 + ly;
    if (f.happy > 0.5) {
      g.beginPath(); g.lineWidth = Math.max(1.2, Rp * 0.07); g.lineCap = "round"; g.strokeStyle = C.EYE;
      g.arc(ex, ey + Rp * 0.06, w * 1.05, Math.PI * 1.12, Math.PI * 1.88); g.stroke(); continue;
    }
    g.beginPath(); g.fillStyle = C.EYE; g.ellipse(ex, ey, w, hh, 0, 0, Math.PI * 2); g.fill();
    if (open > 0.4) { g.beginPath(); g.fillStyle = C.HI; g.arc(ex - w * 0.32, ey - hh * 0.4, w * 0.32, 0, Math.PI * 2); g.fill(); }
  }
}

const all = new Set();
let C = null, clock = 0, last = 0, raf = 0;
const reduce = matchMedia("(prefers-reduced-motion: reduce)");

/** A sphere of `css` px. `.work()` starts the swirl; `.done()` glows once and holds still. */
export function sphere(css) {
  C ||= readColours();
  const dpr = Math.min(2, devicePixelRatio || 1), N = Math.round(css * 1.25 * dpr), cv = document.createElement("canvas");
  cv.width = cv.height = N; cv.style.width = cv.style.height = css + "px"; cv.style.margin = `-${css * 0.125}px`; cv.setAttribute("aria-hidden", "true");
  const ctx = cv.getContext("2d");
  const o = { cv, ctx, N, U: css * 0.36 * dpr, img: ctx.createImageData(N, N), edge: css < 30 ? 0.35 : 0.12, mode: "still", startedAt: null, doneAt: null };
  render(o, pose(4.4, "still", null, null, C));
  o.work = () => { if (reduce.matches) return o; o.mode = "work"; o.startedAt = clock; o.doneAt = null; all.add(o); tick(); return o; };
  o.done = () => { if (o.mode !== "work") return o; o.doneAt = clock; return o; };
  // face: eyes(true) opens them (and keeps the sphere drawing while they are open), eyes(false) closes them
  o.f = null;
  o.eyes = (on) => { o.f ||= { open: 0, want: 0, blink: 1, blinkAt: 0, nextBlink: 0, lx: 0, ly: 0, wlx: 0, wly: 0, happy: 0, happyUntil: 0 };
    o.f.want = on ? 1 : 0; if (on) o.f.nextBlink = clock + 1.4; if (reduce.matches) { o.f.open = o.f.want; redraw(o); return o; } all.add(o); tick(); return o; };
  o.look = (x, y) => { if (!o.f) return o; const d = Math.hypot(x, y), k = d > 1 ? 1 / d : 1; o.f.wlx = x * k; o.f.wly = y * k; if (reduce.matches) { o.f.lx = o.f.wlx; o.f.ly = o.f.wly; redraw(o); } else { all.add(o); tick(); } return o; };
  o.blink = () => { if (o.f && !reduce.matches) { o.f.blinkAt = clock; all.add(o); tick(); } return o; };
  o.smile = (ms = 800) => { if (o.f) { o.f.happyUntil = clock + ms / 1000; o.f.happy = 1; if (reduce.matches) redraw(o); else { all.add(o); tick(); } } return o; };
  return o;
}
function redraw(o) { if (o.mode === "still") render(o, pose(4.4, "still", null, null, C)); }
function faceStep(o, dt) {
  const f = o.f; if (!f) return false;
  f.open += (f.want - f.open) * Math.min(1, dt * 9);
  if (Math.abs(f.want - f.open) < 0.01) f.open = f.want;
  f.lx += (f.wlx - f.lx) * Math.min(1, dt * 10); f.ly += (f.wly - f.ly) * Math.min(1, dt * 10);
  // a blink is 180 ms: close, open. Next one 2.4–5 s later, only while the eyes are open
  if (f.want && clock > f.nextBlink) { f.blinkAt = clock; f.nextBlink = clock + 2.4 + ((clock * 7.31) % 1) * 2.6; }
  const bt = clock - f.blinkAt; f.blink = bt >= 0 && bt < 0.18 ? Math.abs(bt - 0.09) / 0.09 : 1;
  if (f.happy && clock > f.happyUntil) f.happy = 0;
  const busy = f.open !== f.want || Math.hypot(f.wlx - f.lx, f.wly - f.ly) > 0.01 || (bt >= 0 && bt < 0.2) || f.happy;
  return busy || (f.want && o.mode === "work");
}
function tick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
function frame(now) {
  clock += Math.min(0.05, (now - last) / 1000); last = now; raf = 0;
  const dt = Math.min(0.05, (now - (frame.prev || now)) / 1000 || 0.016); frame.prev = now;
  for (const o of all) {
    const faceBusy = faceStep(o, dt);
    if (o.mode === "work" && o.doneAt != null && clock > o.doneAt + 0.9) o.mode = "still";
    if (o.mode === "still") { render(o, pose(4.4, "still", null, null, C)); if (!faceBusy) all.delete(o); continue; }
    render(o, pose(clock + 4.4, "work", o.startedAt + 4.4, o.doneAt == null ? null : o.doneAt + 4.4, C));
  }
  if (all.size) raf = requestAnimationFrame(frame);
}
/** Redraw every still sphere (after a light/dark switch). */
export function repaintSpheres(list) { C = readColours(); for (const o of list) if (o.mode === "still") render(o, pose(4.4, "still", null, null, C)); }
