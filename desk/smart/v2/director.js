// The board's director (board v2, classhub/DECISIONS.md J26): what appears on the class board, WHEN, and what is left
// out. It joins three sources —
//   · the prepared pieces from the slides (prepare.js): each is REVEALED when the lecturer starts talking about it
//     (its cue words in what was just said; a date when the year is said), never before it is ready
//   · the live moments (moments.js): a definition, "on the exam", a contrast, the room got lost…
//   · the class: a photo of a slide flies onto the board and grows into its piece; a classmate's link goes next to the
//     idea it is about (rarely); an "on the exam" note joins the exam card
// — and keeps the board QUIET (J25: the only complaint about the ideal film was "a little noisy at times"):
//   · a new block needs GAP of lecture time since the last one, unless it matters most (prio ≥ 4: exam, lost, the
//     takeaway, homework, a classmate's question, a photo); otherwise it waits (≤ WAIT) or is left out
//   · a prepared piece wins over the live moment that says the same thing (it is richer, and it was ready)
//   · the pointer's work (an arrow, a pulled drop, carried numbers) is rare: at most one every 3 minutes
// Pure and deterministic: the same transcript + slides + class → the same board on every device.
import { sentences, buildBoard } from "../builder.js";
import { findMoments } from "./moments.js";
import { terms, words, shared, overlap } from "./words.js";

export const GAP = 30_000, WAIT = 45_000, LIGHT_GAP = 5_000, WORK_GAP = 180_000, MAX_PULLS = 3, LATE = 4 * 60_000;
const MAIN = ["compare", "table", "flow", "split", "bar", "list", "term", "takeaway", "formula", "quote", "number"];
const SLOT = { term: "flow", compare: "flow", table: "flow", flow: "flow", split: "flow", bar: "flow", list: "flow", takeaway: "flow", formula: "flow", quote: "flow", number: "keep", todo: "keep", date: "timeline" };

/** Which slide is the lecturer on, sentence by sentence? The words just said vs each slide's words (rare words count
 *  more); the position moves forward a few slides at a time, never jumps across the deck on one shared word. */
export function followSlides(S, pieces) {
  const deck = pieces.filter((p) => p.slide < 100), by = new Map();
  const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  for (const p of deck) { const set = by.get(p.slide) || new Set(); for (const w of [...terms(p.slideTitle || ""), ...p.cues]) set.add(w);
    if (p.kind === "date" && p.month >= 0) set.add(MONTHS[p.month]); by.set(p.slide, set); }
  if (by.size < 3) return null;
  const df = new Map(); for (const set of by.values()) for (const w of set) df.set(w, (df.get(w) || 0) + 1);
  const N = by.size, idf = (w) => Math.log((N + 1) / (df.get(w) || N));
  const slides = [...by.keys()].sort((a, b) => a - b);
  let pos = slides[0]; const out = [];
  const win = (i) => new Set([...terms(S[i].text), ...(i ? terms(S[i - 1].text) : [])]);
  const raw = (i, n) => { const W = win(i); let sc = 0; for (const w of by.get(n)) if (W.has(w)) sc += idf(w); return sc; };
  for (let i = 0; i < S.length; i++) {
    const W = win(i);
    let best = pos, bs = 0;
    // staying costs nothing, the next slide a little, a jump more (a shared rare word is not enough to skip ahead)
    for (const n of slides) { if (n < pos - 2 || n > pos + 3) continue; let sc = 0; for (const w of by.get(n)) if (W.has(w)) sc += idf(w);
      sc -= n === pos ? 0 : Math.abs(n - pos) <= 1 ? 0.3 : 1.4 * (Math.abs(n - pos) - 1) + 0.3; if (sc > bs + 0.01) { bs = sc; best = n; } }
    // a jump of more than one slide needs the next sentence to agree
    if (Math.abs(best - pos) > 1 && i + 1 < S.length && raw(i + 1, best) < raw(i + 1, pos) + 1) best = pos;
    if (bs >= 2.2 || (best === pos)) pos = best;
    out.push(pos);
  }
  return out;
}

/** When is each prepared piece talked about? → [{ piece, t_ms (said), at_ms (shown) }] (unsaid pieces are left out). */
export function reveals(S, pieces) {
  const T = S.map((s) => new Set(terms(s.text)));
  const pos = followSlides(S, pieces);
  // "iPhones"/"iPhone", "millionth"/"million": a cue matches a word that shares its first five letters
  const has = (set, c) => set.has(c) || (c.length >= 5 && [...set].some((w) => w.length >= 5 && w.slice(0, 5) === c.slice(0, 5)));
  const near = (p, i, d = 1) => !pos || p.slide >= 100 || Math.abs(pos[i] - p.slide) <= d;
  const out = [];
  for (const p of pieces) {
    let hit = null;
    if (p.kind === "date") {
      const y = String(p.year), monthOk = (s) => p.month < 0 || new RegExp(`\\b${["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"][p.month]}|${["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"][p.month]}`, "i").test(s);
      const i = S.findIndex((s, k) => (s.text.includes(y) && monthOk(s.text + " " + (S[k - 1]?.text || "")) && near(p, k, p.month >= 0 ? 3 : 1)
        && (p.month >= 0 || !p.cues.length || near(p, k, 0) || p.cues.some((c) => has(T[k], c) || (T[k + 1] && has(T[k + 1], c)))))   // "In 2007 …" is not "2007: on sale"
        || (p.month >= 0 && near(p, k, 0) && monthOk(s.text) && !/\b(?:19|20)\d\d\b/.test(s.text)));   // "And then in September, …" on that slide
      hit = S[i] || null;
    } else {
      const key = p.kind === "term" ? terms(p.term) : null;
      for (let i = 0; i < S.length && !hit; i++) {
        if (!near(p, i)) continue;
        const win = new Set([...T[i], ...(T[i - 1] || [])]);
        if (key && !key.every((k) => has(win, k))) continue;
        const n = p.cues.filter((c) => has(win, c)).length;
        if (n >= p.need) hit = S[i];
      }
    }
    if (!hit) continue;
    const ready = p.ready_ms ?? 0;
    out.push({ piece: p, t_ms: hit.t_ms, said: hit, at_ms: Math.max(hit.t_ms, ready), late: ready - hit.t_ms > LATE });
  }
  return out.sort((a, b) => a.at_ms - b.at_ms);
}

/** The board's actions in order: [{ id, at_ms, op, … }]. input: { lines, lang, pieces, photos, drops, lost, questions, syllabus,
 *  parts (the story: [{ n, title, t_ms, end_ms, gist, by }]), now, live }. */
export function direct(input) {
  const { lines = [], lang = "en", pieces = [], photos = [], drops = [], lost = [], questions = [], syllabus = null, now = Infinity, live = false } = input;
  const S = sentences(lines);
  const moments = findMoments(S, { lang, lost, questions, syllabus, slideAt: null }, { live });
  const MAINS = ["compare", "table", "flow", "split", "bar", "list", "term", "takeaway", "formula", "quote"];
  const mainOf = (ph) => MAINS.map((k) => pieces.find((p) => p.drop === ph.drop_id && p.kind === k)).find(Boolean) || null;
  const grown = new Set(photos.map(mainOf).filter(Boolean).map((p) => p.id));
  const rv = reveals(S, pieces.filter((p) => (!p.drop || photos.some((ph) => ph.drop_id === p.drop)) && !grown.has(p.id)));

  // ── a prepared piece wins over the moment that says the same thing ──────────────────────────────────────────────
  const drop = new Set();
  for (const m of moments) {
    const same = rv.find((r) => {
      const p = r.piece, near = Math.abs(r.t_ms - m.t_ms) < 3 * 60_000;
      if (m.moment === "definition" && p.kind === "term") return overlap(terms(m.term), terms(p.term)) >= 0.99;
      if (m.moment === "date" && p.kind === "date") return p.year === m.year && (p.month === m.month || p.month < 0 || m.month < 0) && near;
      if (m.moment === "list" && (p.kind === "list")) return near && overlap(terms(m.items.join(" ")), terms(p.items.join(" "))) >= 0.5;
      if (m.moment === "worked-example" && m.bar && p.kind === "bar") return p.pct === m.bar.pct;
      if (m.moment === "key-number" && m.split && p.kind === "split") return p.parts[0]?.pct === m.split[0].pct;
      if (m.moment === "key-number" && !m.split && p.kind === "number") return near && loose(terms(m.text), terms(p.text)) >= 0.5;
      if (m.moment === "anecdote" && p.kind === "quote") return near && overlap(terms(m.quote), p.cues) >= 0.5;
      return false;
    });
    if (same) { drop.add(m.id); same.t_ms = Math.min(same.t_ms, m.t_ms); same.at_ms = Math.max(same.t_ms, same.piece.ready_ms ?? 0); same.moment = m; }
  }
  // the slide's own homework line gives way to the lecturer's words (same thing, said)
  if (moments.some((m) => m.moment === "homework" && m.t_ms > 60_000)) for (const r of rv) if (r.piece.kind === "todo") r.skip = true;

  // ── events → the quiet schedule ─────────────────────────────────────────────────────────────────────────────────
  const ev = [];
  for (const r of rv) { if (r.skip) continue; const p = r.piece;
    ev.push({ id: p.id, t: r.at_ms, said_ms: r.t_ms, prio: r.late ? 1 : p.prio, light: p.light, src: p.source === "photo" ? "photo" : "slide", form: p.kind, slot: SLOT[p.kind] || "flow", piece: p, moment: r.moment || null }); }
  for (const m of moments) { if (drop.has(m.id)) continue; ev.push({ id: m.id, t: m.t_ms, said_ms: m.t_ms, prio: m.prio, light: m.light, src: "live", form: m.form, slot: m.slot, moment: m }); }
  for (const ph of photos) { const m = mainOf(ph); ev.push({ id: `photo:${ph.drop_id}`, t: ph.t_ms + 1500, said_ms: ph.t_ms, prio: 4, src: "photo", form: "photo", slot: "flow",
    photo: { ...ph, slide: ph.n, slideTitle: m?.slideTitle || "", main: m } }); }
  ev.sort((a, b) => a.t - b.t || b.prio - a.prio);

  const acts = []; let lastBlock = -Infinity, lastLight = -Infinity, lastWork = -Infinity, pulls = 0;
  const usedLines = new Set();   // one sentence makes at most one block (the plain-words card and a cause→effect from the same line: one)
  const pending = [...ev];
  const blocks = [];   // what's on the board, for links: { id, t, cues }
  while (pending.length) {
    pending.sort((a, b) => a.t - b.t || b.prio - a.prio);
    const e = pending.shift();
    if (e.slot === "mark") { const ph = terms(e.moment.phrase), tgt = [...blocks].reverse().find((x) => shared(ph, x.cues).length >= Math.min(2, ph.length));
      if (!tgt) continue; e.to = tgt.id; }
    // a light thing that would open a new block in the keep column (the first number) waits its turn like a block
    const firstKeep = e.light && keepOf(e) && !acts.some((a) => a.keep === keepOf(e));
    if (!firstKeep && (e.light || e.slot === "mark" || e.slot === "into")) {
      if (e.t - lastLight < LIGHT_GAP) { e.t0 ??= e.t; const nt = lastLight + LIGHT_GAP; if (nt - e.t0 <= WAIT) { e.t = nt; pending.push(e); } continue; }
      lastLight = e.t; const lk = keepOf(e), lr = !!lk && acts.some((a) => a.keep === lk); acts.push({ ...act(e, lr), to: e.to }); continue;
    }
    const host = e.piece && e.slot === "flow" && acts.find((a) => a.op === "block" && a.data?.slide === e.piece.slide && e.t - a.at_ms < 6 * 60_000 && a.src !== "live");
    if (host) { if (e.t - lastLight < LIGHT_GAP) { e.t0 ??= e.t; const nt = lastLight + LIGHT_GAP; if (nt - e.t0 <= WAIT) { e.t = nt; pending.push(e); } continue; }
      lastLight = e.t; acts.push({ ...act(e), op: "into", to: host.id }); const hb = blocks.find((x) => x.id === host.id); if (hb) hb.cues = [...new Set([...hb.cues, ...cuesOf(e)])]; continue; }
    const isRow = e.slot === "keep" && acts.some((a) => a.op === "block" && a.keep === keepOf(e));
    const ev0 = e.moment?.evidence || [];
    if (e.src === "live" && e.prio < 4 && ev0.length && ev0.every((x) => usedLines.has(x))) continue;
    if (e.prio >= 4 || isRow || e.t - lastBlock >= GAP) { const a = act(e, isRow); acts.push(a); for (const x of ev0) usedLines.add(x);
      if (a.op === "block") { lastBlock = e.t; blocks.push({ id: a.id, t: e.t, cues: cuesOf(e) }); } continue; }
    e.t0 ??= e.t;
    const next = lastBlock + GAP;
    if (next - e.t0 <= WAIT) { e.t = next; pending.push(e); }   // it waits its turn…
    // …or, when the board is busy for longer, it is left out (a quiet board leaves things out)
  }

  // ── the pointer's rare work: a classmate's photo/link placed, a link back to an earlier idea, numbers carried ─────
  const work = [];
  for (const d of drops) {
    if (d.kind === "slide" || pulls >= MAX_PULLS) continue;
    if (/^(?:on the exam|במבחן)/i.test(d.title || "")) { const ex = acts.find((a) => a.keep === "exam" && a.at_ms <= d.t_ms + 120_000 && a.at_ms >= d.t_ms - 120_000);
      if (ex) work.push({ id: `badge:${d.id}`, at_ms: Math.max(d.t_ms, ex.at_ms) + 1500, op: "badge", to: ex.id, who: d.who }); continue; }
    const dt = terms(d.title || "").filter((w) => !/^(wikipedia|com|org|www|http)$/.test(w));
    const b = blocks.filter((x) => x.t <= d.t_ms + 60_000 && d.t_ms - x.t < 3 * 60_000).map((x) => ({ x, n: shared(dt, x.cues).length })).sort((a, c) => c.n - a.n)[0];
    if (b && b.n >= 2) { work.push({ id: `pull:${d.id}`, at_ms: Math.max(d.t_ms, b.x.t) + 2500, op: "pull", drop: d.id, who: d.who, to: b.x.id }); pulls++; }
  }
  for (const a of acts) {
    if (a.op !== "block") continue;
    if (a.form === "plain") { const about = a.data.about || [], tgt = [...blocks].reverse().find((x) => x.id !== a.id && x.t < a.at_ms && shared(about, x.cues).length >= 2);
      if (tgt) work.push({ id: `arrow:${a.id}`, at_ms: a.at_ms + 2500, op: "arrow", from: a.id, to: tgt.id, label: lang === "he" ? "שוב, בפשטות" : "said again, simpler", must: true }); continue; }
  }
  const todo = acts.find((a) => a.keep === "todo" && a.at_ms > 60_000), nums = acts.filter((a) => a.keep === "numbers");
  if (todo && nums.length) work.push({ id: `carry:${todo.id}`, at_ms: todo.at_ms + 2500, op: "carry", to: todo.id, from: nums.slice(-2).map((n) => n.id), must: true });
  work.sort((a, b) => a.at_ms - b.at_ms);
  for (const w of work) { if (!w.must && w.op !== "badge" && w.at_ms - lastWork < WORK_GAP) continue; if (w.op !== "badge") lastWork = w.at_ms; acts.push(w); }

  // ── the story: a paragraph per finished part of the lecture (the AI's summary when it wrote one, else the rules') ──
  const lastEnd = Math.max(0, ...lines.map((l) => l.end_ms ?? l.t_ms));
  for (const p of input.parts || []) if (p.gist) acts.push({ id: `story:${p.n}`, at_ms: (Number.isFinite(p.end_ms) ? p.end_ms : lastEnd) + 4000, op: "story", n: p.n, title: p.title, t_ms: p.t_ms, gist: p.gist, by: p.by || "rules" });

  acts.sort((a, b) => a.at_ms - b.at_ms);
  return { actions: acts.filter((a) => a.at_ms <= now), later: acts.filter((a) => a.at_ms > now).length, moments: moments.length, revealed: rv.length };

  function act(e, row = false) {
    const keep = keepOf(e);
    const data = e.piece ? { ...e.piece, moment: undefined } : e.photo ? { ...e.photo } : { ...e.moment };
    if (e.moment && e.piece) data.said = e.moment.t_ms;
    return { id: e.id, at_ms: e.t, said_ms: e.said_ms, op: e.slot === "timeline" ? "dot" : e.slot === "mark" ? "mark" : row ? "row" : e.slot === "into" ? "into" : "block",
      form: e.form, slot: e.slot, keep, src: e.src, prio: e.prio, data, minute: e.said_ms };
  }
}
/** Overlap where "iPhones"/"iPhone" and "millionth"/"million" count as the same word (first five letters). */
function loose(a, b) { const k = (w) => w.slice(0, 5); return overlap(a.map(k), b.map(k)); }
function keepOf(e) {
  if (e.slot !== "keep" && e.form !== "number") return null;
  return { exam: "exam", todo: "todo", question: "questions", skipped: "home", number: "numbers" }[e.form] || e.form;
}
function cuesOf(e) {
  const d = e.piece || e.moment || {};
  return [...new Set([...(d.cues || []), ...terms([d.term, d.def, d.text, d.title, d.quote, (d.items || []).join(" "), (d.cols || []).flatMap((c) => c.items).join(" "), (d.nodes || []).join(" "), d.q, d.a].filter(Boolean).join(" "))])];
}

/** The story parts from the lecture map's parts (builder.js chapters; gists by the Mac's AI when there are some). */
export function storyParts(inp) {
  const b = buildBoard(inp);
  return b.chapters.filter((c) => !c.open && c.gist).map((c) => ({ n: c.n, title: c.title, t_ms: c.t_ms, end_ms: c.end_ms, gist: c.gist, by: c.by }));
}
export { words };
