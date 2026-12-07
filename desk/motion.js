// Natural pointer motion for Stash's cursor and classmates' cursors (screen pixels).
// How a hand moves a pointer, roughly (studied from real cursor traces, not copied from any product):
//  · the path bows a little — an arc, never a ruler line; the bow side follows the direction of travel
//  · speed follows a minimum-jerk profile (slow start, fast middle, soft landing); long trips take longer, but
//    not proportionally longer (≈ Fitts: time grows with the log of distance)
//  · the hand slightly overshoots and settles once (a spring chases the planned point, damping ≈ 0.72)
//  · when it stops, the hand isn't frozen: a tiny drift for ~1.5 s, then it is still. Nothing loops.
// Reduced motion: no travel at all; the pointer appears at the target.

const reduce = globalThis.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };   // (node tests import this)
const mj = (t) => t * t * t * (10 - 15 * t + 6 * t * t);           // minimum-jerk position profile
const bez = (a, b, c, d, t) => { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; };
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };   // repeatable: same film every run

/**
 * mover(onFrame, opts) → { to(x, y, o?), jump(x, y), x, y, vx, vy, moving }
 * onFrame({ x, y, vx, vy, speed }) is called every animation frame while the pointer is moving or drifting.
 * opts: { stiffness, damping, drift (px), pace (1 = Stash, <1 faster), fast () => bool }
 */
export function mover(onFrame, opts = {}) {
  const k = opts.stiffness ?? 260, c = opts.damping ?? 2 * Math.sqrt(k) * 0.72;
  const m = { x: 0, y: 0, vx: 0, vy: 0, moving: false };
  let plan = null, raf = 0, last = 0, settle = null, driftUntil = 0, driftT = 0, px = 0, py = 0;

  function frame(now) {
    const dt = Math.min(0.034, (now - last) / 1000 || 0.016); last = now; raf = 0;
    let tx = px, ty = py;
    if (plan) {
      const p = Math.min(1, (now - plan.t0) / plan.dur), e = mj(p);
      tx = bez(plan.ax, plan.c1x, plan.c2x, plan.bx, e); ty = bez(plan.ay, plan.c1y, plan.c2y, plan.by, e);
      if (p >= 1) { px = plan.bx; py = plan.by; plan = null; }
    }
    // spring follower → overshoot and one settle
    for (let i = 0; i < 2; i++) { const h = dt / 2;
      m.vx += (k * (tx - m.x) - c * m.vx) * h; m.vy += (k * (ty - m.y) - c * m.vy) * h; m.x += m.vx * h; m.y += m.vy * h; }
    // idle drift: a hand resting on a trackpad, fading out
    let dx = 0, dy = 0;
    if (!plan && now < driftUntil) { driftT += dt; const a = Math.max(0, (driftUntil - now) / 1500) * 1.1;
      dx = a * Math.sin(driftT * 2.1 + 1) + a * 0.5 * Math.sin(driftT * 3.7); dy = a * Math.cos(driftT * 1.7) * 0.8; }
    const speed = Math.hypot(m.vx, m.vy);
    onFrame({ x: m.x + dx, y: m.y + dy, vx: m.vx, vy: m.vy, speed });
    const still = !plan && speed < 4 && Math.hypot(tx - m.x, ty - m.y) < 0.4;
    if (still && settle) { const s = settle; settle = null; driftUntil = now + 1500; driftT = 0; s(); }
    if (!still || now < driftUntil) raf = requestAnimationFrame(frame);
    else { m.moving = false; onFrame({ x: m.x, y: m.y, vx: 0, vy: 0, speed: 0 }); }
  }
  function kick() { m.moving = true; if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  m.jump = (x, y) => { plan = null; m.x = px = x; m.y = py = y; m.vx = m.vy = 0; onFrame({ x, y, vx: 0, vy: 0, speed: 0 }); };
  m.to = (x, y, o = {}) => new Promise((res) => {
    if (reduce.matches || opts.fast?.()) { m.jump(x, y); res(); return; }
    const ax = m.x, ay = m.y, d = Math.hypot(x - ax, y - ay);
    if (d < 1) { res(); return; }
    // path: a gentle arc. Bow ≈ 8–18 % of the distance, to the left of travel when going right/down (a right hand's arc)
    const ux = (x - ax) / d, uy = (y - ay) / d, nx = -uy, ny = ux;
    const side = o.side ?? (ux >= 0 ? -1 : 1), bow = d * (0.08 + rnd() * 0.1) * side;
    plan = { ax, ay, bx: x, by: y, t0: performance.now(),
      c1x: ax + (x - ax) * 0.28 + nx * bow, c1y: ay + (y - ay) * 0.28 + ny * bow,
      c2x: ax + (x - ax) * 0.78 + nx * bow * 0.45, c2y: ay + (y - ay) * 0.78 + ny * bow * 0.45,
      dur: (o.dur ?? Math.min(1150, 240 + 165 * Math.log2(1 + d / 50))) * (opts.pace ?? 1) };
    if (settle) settle(); settle = res; kick();
  });
  return m;
}

/** A follower with less stiffness: it lags behind and swings a little — used for the mascot riding with the pointer. */
export function follower(onFrame, k = 120, zeta = 0.62) {
  const c = 2 * Math.sqrt(k) * zeta, f = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 };
  let raf = 0, last = 0;
  function frame(now) {
    const dt = Math.min(0.034, (now - last) / 1000 || 0.016); last = now; raf = 0;
    f.vx += (k * (f.tx - f.x) - c * f.vx) * dt; f.vy += (k * (f.ty - f.y) - c * f.vy) * dt; f.x += f.vx * dt; f.y += f.vy * dt;
    onFrame(f);
    if (Math.hypot(f.vx, f.vy) > 2 || Math.hypot(f.tx - f.x, f.ty - f.y) > 0.3) raf = requestAnimationFrame(frame);
  }
  f.set = (x, y, snap = false) => { f.tx = x; f.ty = y; if (snap || reduce.matches) { f.x = x; f.y = y; f.vx = f.vy = 0; onFrame(f); return; }
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  return f;
}
