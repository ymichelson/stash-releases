// The lecture map with the course's own material (classhub/DECISIONS.md J23): the class whiteboard reads more than the
// transcript — the course SYLLABUS and that week's SLIDES (PDF or PowerPoint, as the lecturer shares them).
//
//   before class   the week's slides become the board's skeleton: the topics in slide order (one column each), the
//                  slide titles, and dim placeholders for the key terms, examples and diagrams on them. The syllabus
//                  says which week it is and adds that week's topics and words.
//   during class   the transcript is matched to the slide the lecturer is on (follow → which slide, sentence by
//                  sentence) and fills the skeleton: the lecturer's own words become the cards (rules, builder.js),
//                  the slide names the part, a placeholder fills when the lecturer explains it. A part is only
//                  decided `lagMs` behind live (1–2 minutes: more context = fewer wrong cuts), and never changes after.
//   the AI         each finished part's summary also gets the slide's words as context (gist.js `slide`).
//
// Pure and deterministic (no DOM, no network, no AI), so every device builds the same board from the same transcript +
// files; English + Hebrew. Model-agnostic: the AI only writes the part summaries, through whatever writer is set.
// Measured on a real course: classhub/lecture-eval/real-course (docs/classhub/CONTEXT-BOARD.md).
import { sentences, terms, words, buildBoard } from "./builder.js";

const MIN = 60_000;
const HE = /[א-ת]/;
const clip = (s, n) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); if (t.length <= n) return t;
  const c = t.slice(0, n - 1), sp = c.lastIndexOf(" "); return (sp > n * 0.6 ? c.slice(0, sp) : c).replace(/[\s,.;:]+$/, "") + "…"; };

// ── slides: the words on each page ──────────────────────────────────────────────────────────────────────────────
// A PDF's text comes out with noise: the same footer on every page ("© 2008 …", "Slide 7", the deck's name), bold
// drawn twice ("Critical ConceptsCritical Concepts"), bullets as private-use symbols on their own line, formulas as
// one character a line. A PowerPoint's comes out cleaner (pptxText). Both end up as pages of lines.
const BULLET = /^[\s•▪●◦–—−\-*•·▪►▸◦-]+$/u;
const LEADBUL = /^[•▪●◦•·▪►▸◦-]\s*/u;
const AGENDA = /^(critical concepts|outline|agenda|overview|contents|today'?s (plan|topics|lecture)|topics|plan|נושאים|תוכן|סדר היום|על מה נדבר)\b/i;
const EXAMPLE_T = /^(example|examples|for example|case|case study|דוגמה|דוגמא|דוגמאות|תרגיל)\b/i;
const KEY = /^(key (insight|question|idea|point|concept|takeaway)|always|never|remember|important|critical|note|תזכרו|חשוב|שימו לב|נקודה חשובה|תובנה)\b/i;
const REFS = /^(references|additional references|bibliography|further reading|readings|מקורות|ביבליוגרפיה)\b/i;
const PUBLISHER = /opencourseware|terms of use|creative commons|all rights reserved/i;

function undouble(l) {   // "Critical ConceptsCritical Concepts" → "Critical Concepts"
  const t = l.trim(); if (t.length >= 4 && t.length % 2 === 0 && t.slice(0, t.length / 2) === t.slice(t.length / 2)) return t.slice(0, t.length / 2);
  return t;
}
const key = (l) => l.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").trim();

/** pages (one string per slide/page) → [{ n, title, headline, items, text, kind: title|agenda|example|content, visual, key }] */
export function readSlides(pages) {
  const raw = (pages || []).map((p) => String(p ?? "").split("\n").map(undouble).filter((l) => l.length)
    // ": The Perpetuity" on its own line belongs to the line before ("Special Cashflows: The Perpetuity")
    .reduce((a, l) => { if (a.length && /^[:–-]\s/.test(l)) a[a.length - 1] += l; else a.push(l); return a; }, []));
  // the footer/header on most pages is not content
  const seen = new Map(); for (const ls of raw) for (const k of new Set(ls.map(key))) seen.set(k, (seen.get(k) || 0) + 1);
  const boiler = (l) => raw.length >= 4 && (seen.get(key(l)) || 0) >= Math.max(3, raw.length * 0.4) || /^(slide|page|עמוד|שקף)\s*#?\d+$/i.test(l) || /^©/.test(l);
  const out = [];
  raw.forEach((ls, i) => {
    const lines = ls.filter((l) => !boiler(l));
    const all = lines.join(" ");
    if (!lines.length || (PUBLISHER.test(all) && words(all).length < 60)) return;   // the publisher's last page
    // items: a bullet symbol starts one; tiny pieces (a formula's letters) join the line before; the rest are lines
    // a title wrapped over two lines ("Special" + "Cashflows: The Perpetuity")
    const wrap = lines.length > 2 && words(lines[0]).length <= 2 && /^[A-Zא-ת][\w\u0590-\u05ff-]*:/.test(lines[1]) && !KEY.test(lines[1]) && words(lines[1]).length <= 6;
    const items = []; let bullet = false; const title = (wrap ? `${lines[0]} ${lines[1]}` : lines[0]).replace(LEADBUL, "");
    for (const l of lines.slice(wrap ? 2 : 1)) {
      if (BULLET.test(l)) { bullet = true; continue; }
      const t = l.replace(LEADBUL, "");
      if (LEADBUL.test(l)) bullet = true;
      if (!items.length || bullet) { items.push(t); bullet = false; continue; }
      const prev = items.at(-1);
      // a wrapped line or a formula's piece continues the item; a new capitalised short line after a full one is new
      if (t.length <= 3 || /^[a-z(–\-+=×/]/.test(t) || /[,\-–(]$/.test(prev) || prev.length <= 3) items[items.length - 1] = `${prev} ${t}`;
      else items.push(t);
    }
    const tiny = lines.filter((l) => l.length <= 3).length;
    const headline = items.length && isHeadline(items[0]) ? items[0] : null;
    const kind = i === 0 && words(all).length < 40 ? "title" : AGENDA.test(title) ? "agenda" : REFS.test(title) || (all.match(/\b(19|20)\d\d\b/g) || []).length >= 4 && /press|publish|hill|wiley|journal/i.test(all) ? "refs"
      : EXAMPLE_T.test(title) || EXAMPLE_T.test(headline || "") || EXAMPLE_T.test(items[0] || "") ? "example" : "content";
    out.push({ n: i + 1, title: clip(title, 90), headline: headline ? clip(headline, 110) : null, items: items.map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean),
      text: [title, ...items].join(" \n"), kind, visual: tiny / Math.max(1, lines.length) > 0.3, key: items.filter((x) => KEY.test(x)).map((x) => clip(x, 160)) });
  });
  return out;
}
// "Key Insight: Cashflows At Different Dates Are …", "What Determines The Growth of $1 Over T Years?" — a headline in Title Case
function isHeadline(s) {
  const ws = String(s).split(/\s+/).filter((w) => /^[A-Za-z]/.test(w));
  if (HE.test(s)) return s.length <= 90 && /[:?]/.test(s);
  if (!ws.length || s.length > 110) return false;
  const caps = ws.filter((w) => /^[A-Z]/.test(w) || /^(of|a|an|the|and|or|to|in|on|for|at|by|vs|with|from)$/.test(w)).length;
  return caps / ws.length >= 0.8 && ws.length >= 2;
}

/** A PowerPoint (.pptx, read with site/hub/unzip.js readZip) → one string per slide, in slide order. */
export async function pptxText(entries) {
  const slides = entries.filter((e) => /^ppt\/slides\/slide\d+\.xml$/i.test(e.name))
    .sort((a, b) => Number(a.name.match(/(\d+)\.xml$/i)[1]) - Number(b.name.match(/(\d+)\.xml$/i)[1]));
  const dec = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  const out = [];
  for (const e of slides) {
    const xml = typeof e.text === "function" ? await e.text() : String(e.text ?? "");
    // a paragraph per line: <a:p> … <a:t>words</a:t> … </a:p>
    const paras = [...xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)].map((m) => dec([...m[1].matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((x) => x[1]).join("")).trim()).filter(Boolean);
    out.push(paras.join("\n"));
  }
  return out;
}

// ── the syllabus: which week is this, and what is it about ───────────────────────────────────────────────────────
const WEEK = /^(?:session|lecture|week|class|meeting|ses\.?|l|w|שבוע|שיעור|הרצאה|מפגש)\s*#?\s*(\d{1,2})\b[\s.:)\-–—|]*(.+)$/i;
const NUMBERED = /^(\d{1,2})[\s.:)\-–—|]+([A-Za-zא-ת].{3,})$/;

/** The syllabus's schedule: [{ n, topic }] from "Session 2 Present Value Relations I", "Week 3: …", "שבוע 4 – …". */
export function schedule(text) {
  const out = [];
  for (const l of String(text ?? "").split("\n").map((x) => x.trim())) {
    const m = l.match(WEEK) || l.match(NUMBERED);
    if (m && !out.some((x) => x.n === Number(m[1]))) out.push({ n: Number(m[1]), topic: clip(m[2].replace(/\s*\|\s*/g, " "), 120) });
  }
  return out.sort((a, b) => a.n - b.n);
}

/** What the syllabus says about one week: its topic, and the outline's points for it (the heading whose words fit the
 *  topic best, with the bullets under it). `week` = its number; or pass `title` (the lecture's or the slides' title). */
export function syllabusWeek(text, { week = null, title = "" } = {}) {
  const lines = String(text ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
  const sched = schedule(text), w = week != null ? sched.find((x) => x.n === Number(week)) : null;
  const topic = w?.topic || "";
  const want = new Set(terms(`${topic} ${title}`));
  // the outline: a heading line (not a bullet) followed by bullet lines; pick the heading that shares most words
  let best = null, score = 0;
  lines.forEach((l, i) => {
    if (LEADBUL.test(l) || WEEK.test(l) || l.length > 90) return;
    const bullets = []; for (let j = i + 1; j < lines.length && LEADBUL.test(lines[j]); j++) bullets.push(lines[j].replace(LEADBUL, ""));
    if (!bullets.length) return;
    const s = terms(l).filter((x) => want.has(x)).length;
    if (s > score) { score = s; best = { heading: l, bullets }; }
  });
  return { week: w?.n ?? (week != null ? Number(week) : null), topic, heading: best?.heading || null, points: best?.bullets || [] };
}

// ── the course's words: what the board listens for ──────────────────────────────────────────────────────────────
const LEADART = /^(?:(?:the|a|an|our|your|its|this|these)\s+|ה(?=[א-ת]{3,}))/i;
const sing = (w) => /ss$|us$|is$/.test(w) ? w : /(x|ch|sh|ss)es$/.test(w) ? w.slice(0, -2) : w.replace(/ies$/, "y").replace(/(?<=[a-z]{3})s$/, "");
const canon = (s) => String(s ?? "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9א-ת]+/g, " ").trim().split(" ").filter(Boolean).map(sing);
const NOT = new Set(["example", "question", "key question", "key insight", "key point", "note", "reading", "summary", "introduction", "conclusion", "today",
  "extension", "qualification", "critical concept", "overview", "agenda", "outline", "special", "special cashflow", "lecture", "slide", "course", "reason", "net",
  "equal", "decision rule", "additional reference", "daily", "monthly", "weekly", "annually", "semiannually", "סיכום", "מבוא"]);
// a phrase that starts like an instruction is not a name ("Consider manipulating …", "For T periods")
const VERBY = /^(consider|for|using|use|take|let|suppose|note|see|go|find|compute|calculate|what|how|why|when|which|if|then|this|that|it|we|you|pay|pays|require|requires|can|cannot)\b/;

function phrasesOf(s) {
  const out = [];
  const t = String(s ?? "").replace(/[“”"]/g, '"');
  for (const m of t.matchAll(/"([^"]{2,40})"/g)) out.push({ p: m[1], w: 2 });                         // “numeraire”
  for (const m of t.matchAll(/([A-Za-zא-ת][\w\s'-]{2,40}?)\s*\(([A-Z]{2,6})\)/g)) out.push({ p: m[1], abbr: m[2], w: 2 });   // present value (PV)
  const head = t.split(":")[0];
  if (t.includes(":") && words(head).length <= 4 && !KEY.test(head)) out.push({ p: head, w: 1 });     // "Net Present Value: …"
  const after = t.includes(":") ? t.split(":").slice(1).join(":") : t;
  // a short line that is only a name ("Supply and demand", "Compounding", "Opportunity cost of capital r")
  if (words(after).length <= 5 && !/[?.!]$/.test(after.trim()) && !/\b(is|are|was|be|can|should|will|do|does|we|you|it|pay|pays|has|have|gives|grows|receive|receives|cannot)\b/i.test(after))
    for (const part of after.split(/,|;|\s+(?:and|or|vs\.?|versus)\s+|\s+ו(?=[א-ת])/)) out.push({ p: part.replace(/\s+[a-z]$/i, ""), w: 1 });
  return out;
}

/** The course's words for this lecture: [{ term, alias, weight, slide, from, match(text) → index | -1 }] */
export function vocabulary(slides = [], week = null) {
  const found = new Map();
  const add = ({ p, abbr, w }, slide, from) => {
    const c = canon(String(p).trim().replace(/^(?:and|or|vs\.?)\s+/i, "").replace(LEADART, "")); if (!c.length || c.length > 4) return;
    const term = c.join(" ");
    if (term.length < 3 || NOT.has(term) || c.some((x) => /\d/.test(x)) || c.some((x) => x.length === 1) || VERBY.test(term)) return;
    if (c.length === 1 && w < 2 && from !== "title") return;   // a lone word counts only from a title, a quote, an (ABBR) or the syllabus
    const cur = found.get(term);
    if (cur) { cur.weight += w; cur.alias ||= abbr?.toLowerCase() || null; return; }
    found.set(term, { term, alias: abbr ? abbr.toLowerCase() : null, weight: w, slide, from });
  };
  for (const s of slides) {
    if (s.kind === "title" || s.kind === "refs") continue;
    for (const x of phrasesOf(s.title)) add(x, s.from === "syllabus" ? null : s.n, "title");
    if (s.headline) for (const x of phrasesOf(s.headline)) add(x, s.n, "title");
    for (const it of s.items) for (const x of phrasesOf(it)) add(x, s.n, "slide");
  }
  for (const pt of week?.points || []) for (const x of phrasesOf(pt)) add({ ...x, w: x.w + 1 }, null, "syllabus");
  return [...found.values()].sort((a, b) => b.weight - a.weight).map((v) => ({ ...v, match: matcher(v) }));
}
/** Where a course word is said in a sentence (index of its first word), or -1. Long words also match written together
 *  or apart ("cash flow" = "cashflow"); a short one only as whole words. */
function matcher(v) {
  const parts = v.term.split(" "), squeezed = parts.join("");
  return (text) => {
    const ws = canon(text);
    for (const form of [parts, ...(v.alias ? [[v.alias]] : [])])
      for (let i = 0; i + form.length <= ws.length; i++) if (form.every((p, k) => ws[i + k] === p)) return i;
    if (squeezed.length >= 7) for (let i = 0; i < ws.length; i++) { let s = ""; for (let k = i; k < Math.min(ws.length, i + 3); k++) { s += ws[k]; if (s === squeezed) return i; } }
    return -1;
  };
}

// ── the skeleton: topics in slide order, before class ───────────────────────────────────────────────────────────
/** Topics = runs of slides with the same title and headline (a build-up slide repeats them). Each topic: its title (the
 *  headline when it says more than the slide title), the slides, and placeholders for what the slides promise. */
export function skeleton(slides, vocab = []) {
  const units = [];
  for (const s of slides) {
    if (s.kind === "title" || s.kind === "refs") continue;
    const label = unitTitle(s), prev = units.at(-1);
    if (prev && prev.label === label) { prev.slides.push(s.n); continue; }
    units.push({ id: `u${units.length + 1}`, label, section: s.title, slides: [s.n], kind: s.kind });
  }
  const bySlide = new Map(slides.map((s) => [s.n, s]));
  for (const u of units) {
    const ss = u.slides.map((n) => bySlide.get(n));
    u.text = ss.map((s) => s.text).join(" \n");
    u.plan = [
      ...vocab.filter((v) => v.slide != null && u.slides.includes(v.slide) && (v.weight >= 2 || v.from === "title") && u.kind !== "agenda").slice(0, 4).map((v) => ({ what: "term", title: cap(v.term), term: v.term, slide: v.slide })),
      ...ss.filter((s) => s.kind === "example").slice(0, 1).map((s) => ({ what: "example", title: clip(s.items.find((x) => !EXAMPLE_T.test(x) && x.length > 20) || s.headline || s.title, 120), slide: s.n })),
      ...ss.filter((s) => s.visual).slice(0, 1).map((s) => ({ what: "diagram", title: clip(s.headline || s.title, 90), slide: s.n })),
    ];
    u.agenda = u.kind === "agenda" ? ss.flatMap((s) => s.items).filter((x) => !/^readings?:/i.test(x)) : null;
  }
  return units;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function unitTitle(s) {
  const h = s.headline && s.headline.replace(/^(key (insight|question|idea|point)|example)\s*:\s*/i, "").trim();
  if (s.kind === "agenda") return s.title;
  if (s.kind === "example") { const q = s.items.find((x) => !EXAMPLE_T.test(x) && /\?|\d/.test(x) && x.length > 20) || h || "";
    return clip(`${HE.test(q) ? "דוגמה" : "Example"}: ${q.replace(/^(suppose|what is|how much)\s+/i, (m) => m)}`, 60); }
  return h && h.length >= 8 && h.length <= 70 && h.toLowerCase() !== s.title.toLowerCase() ? h : s.title;
}

// ── follow the slides: which slide is the lecturer on? ──────────────────────────────────────────────────────────
// Each sentence (with ±25 s around it) is compared with every slide's words (TF-IDF); the most likely path through
// the slides is found with costs for moving on (cheap), skipping ahead (dearer) and going back (dearest). The
// lecturer may also talk off the slides (news, questions, a story): that is its own state, "off slide k".
export const FOLLOW = { windowMs: 25_000, off: 0.075, next: 0.12, skip: 0.3, far: 1.2, back: 0.6, toOff: 0.12, minUnitMs: 90_000 };

function vecs(slides, units) {
  const docs = units.map((u) => { const ws = []; for (const n of u.slides) { const s = slides.find((x) => x.n === n); ws.push(...terms(s.title), ...terms(s.title), ...terms(s.text)); } return ws; });
  const df = new Map(); for (const d of docs) for (const w of new Set(d)) df.set(w, (df.get(w) || 0) + 1);
  const idf = (w) => Math.log(1 + docs.length / (df.get(w) || 1));
  return { idf, v: docs.map((d) => { const m = new Map(); for (const w of d) m.set(w, (m.get(w) || 0) + idf(w)); return norm(m); }) };
}
const norm = (m) => { let s = 0; for (const x of m.values()) s += x * x; s = Math.sqrt(s) || 1; for (const [k, x] of m) m.set(k, x / s); return m; };
const cos = (a, b) => { let s = 0; for (const [k, x] of a) { const y = b.get(k); if (y) s += x * y; } return s; };

/** The path through the topics for sentences[from…]: one state per sentence, -1 = before the slides, u = on topic u,
 *  u + U = off the slides while topic u is up. `start` = the state at sentence `from - 1` (fixed). */
function viterbi(sents, from, units, M, start, cache = new Map()) {
  const U = units.length, S = U * 2 + 1, OFF = (u) => U + 1 + u, at = (st) => st === 0 ? -1 : st <= U ? st - 1 : st - U - 1;
  const lastT = sents.at(-1)?.t_ms ?? 0;
  let lo = from;
  const emit = sents.map((s, i) => {
    if (i < from) return null;
    const key = `${s.t_ms}|${s.segment_id}|${s.k ?? 0}`, hit = cache.get(key); if (hit) return hit;
    while (sents[lo] && sents[lo].t_ms < s.t_ms - FOLLOW.windowMs) lo++;
    while (lo > 0 && sents[lo - 1].t_ms >= s.t_ms - FOLLOW.windowMs) lo--;
    const near = new Map();
    for (let k = lo; k < sents.length && sents[k].t_ms <= s.t_ms + FOLLOW.windowMs; k++) for (const w of terms(sents[k].text)) near.set(w, (near.get(w) || 0) + M.idf(w));
    const v = norm(near), e = M.v.map((d) => cos(v, d));
    if (s.t_ms + FOLLOW.windowMs < lastT) cache.set(key, e);   // its window is complete: it won't change
    return e;
  });
  const move = (a, b) => {   // the cost of going from state a to b
    const ua = at(a), ub = at(b), offA = a > U || a === 0, offB = b > U || b === 0;
    if (b === 0) return a === 0 ? 0 : Infinity;
    let c = 0;
    const d = ub - ua;
    if (d === 0) c = 0; else if (d === 1) c = FOLLOW.next; else if (d > 1 && d <= 3) c = FOLLOW.skip * (d - 1); else if (d > 3) c = FOLLOW.far; else c = FOLLOW.back * Math.min(2, -d);
    if (offA !== offB) c += FOLLOW.toOff;
    return c;
  };
  let score = new Array(S).fill(-Infinity); const back = [];
  if (from === 0) { score[0] = 0; score[1] = -FOLLOW.toOff; for (let u = 1; u < U; u++) score[u + 1] = -FOLLOW.far; }
  else score[start] = 0;
  for (let i = from; i < sents.length; i++) {
    const e = emit[i], next = new Array(S).fill(-Infinity), bp = new Array(S).fill(0);
    for (let b = 0; b < S; b++) {
      const gain = b === 0 || b > U ? FOLLOW.off : e[b - 1];
      let best = -Infinity, arg = 0;
      for (let a = 0; a < S; a++) { if (score[a] === -Infinity) continue; const v = score[a] - move(a, b); if (v > best) { best = v; arg = a; } }
      next[b] = best + gain; bp[b] = arg;
    }
    score = next; back.push(bp);
  }
  let st = score.indexOf(Math.max(...score)); const path = new Array(sents.length - from);
  for (let i = sents.length - 1; i >= from; i--) { path[i - from] = st; st = back[i - from][st]; }
  return path.map((x) => ({ unit: at(x), off: x === 0 || x > U, state: x }));
}

/**
 * Follows a lecture live: update(sentences, now) → the committed topic runs [{ t_ms, unit, off }] (decided lagMs behind
 * live; never changed after) + where the lecturer seems to be right now (`now`). Deterministic: the same sentences give
 * the same runs on every device.
 */
export function createFollower(ctx, { lagMs = 90_000 } = {}) {
  const M = vecs(ctx.slides, ctx.units);
  // decided up to (and including) the sentence that starts at `doneT`; by time, so a tidied transcript can't shift it
  const F = { runs: [], doneT: -Infinity, state: 0, provisional: null, cache: new Map() };
  F.update = (sents, now = Infinity) => {
    if (!ctx.units.length || !sents.length) return F;
    let from = sents.findIndex((s) => s.t_ms > F.doneT); if (from < 0) from = sents.length;
    if (from >= sents.length) return F;
    const path = viterbi(sents, from, ctx.units, M, F.state, F.cache);
    const cut = now === Infinity ? Infinity : now - lagMs;
    for (let k = 0; k < path.length; k++) {
      const s = sents[from + k], p = path[k];
      if (s.t_ms > cut) break;
      const last = F.runs.at(-1), unit = p.off ? null : p.unit;
      if (!last || unit !== last.unit) F.runs.push({ t_ms: s.t_ms, unit, off: p.off, last: p.unit });
      F.state = p.state; F.doneT = s.t_ms;
    }
    F.provisional = path.at(-1) || null;   // where the lecturer seems to be right now (not decided yet)
    return F;
  };
  return F;
}

/** Runs → the parts' cuts: a topic must last minUnitMs (else it joins the one before); off-slide talk of ≥ 3 min is its
 *  own part, shorter off-slide talk stays in the topic around it. → [{ t_ms, unit, label }] */
export function partsFromRuns(runs, units, endMs = Infinity) {
  const spans = runs.map((r, i) => ({ ...r, end: runs[i + 1]?.t_ms ?? endMs }));
  const out = [];
  let early = null;   // a short agenda/intro slide right after off-slide talk: the next topic starts there
  for (const r of spans) {
    const len = r.end - r.t_ms, last = out.at(-1);
    if (r.unit == null) {   // off the slides
      if (len >= 3 * MIN || !last) out.push({ t_ms: r.t_ms, unit: null, label: null });
      continue;
    }
    if (last && last.unit === r.unit) continue;
    if (last && len < FOLLOW.minUnitMs && r.end !== endMs) { if (last.unit == null && early == null) early = r.t_ms; continue; }
    out.push({ t_ms: early ?? r.t_ms, unit: r.unit, label: units[r.unit].label }); early = null;
  }
  // two parts of the same topic next to each other (after a short detour) are one
  return out.filter((p, i) => !(i && p.unit != null && out[i - 1].unit === p.unit));
}

// ── the whole thing: a course context + a lecture → the board ───────────────────────────────────────────────────
/** { slides: [page text…] | readSlides() output, syllabus: text, week, title } → the context the board uses. */
export function courseContext({ slides = [], syllabus = "", week = null, title = "" } = {}) {
  let sl = slides.length && typeof slides[0] === "string" ? readSlides(slides) : slides;
  const wk = syllabus ? syllabusWeek(syllabus, { week, title: title || sl.find((s) => s.kind === "title")?.text || "" }) : null;
  // no slides shared: the syllabus's outline for this week is the skeleton (one topic per point, in its order)
  if (!sl.length && wk?.points?.length) sl = wk.points.map((p, i) => ({ n: i + 1, title: clip(p, 90), headline: null, items: [], text: p, kind: "content", visual: false, key: [], from: "syllabus" }));
  const vocab = vocabulary(sl, wk);
  const units = skeleton(sl, vocab);
  return { slides: sl, week: wk, vocab, units };
}

/** Course words said with a definition ("An asset, at a given point in time, is simply a sequence of …"): the term
 *  card for a sentence the plain rules missed. Only words the course's slides/syllabus name. */
export function vocabTerm(text, vocab) {
  const t = String(text ?? "");
  if (/\?["”]?\s*$/.test(t) || words(t).length < 7) return null;
  for (const v of vocab) {
    const i = v.match(t); if (i < 0 || i > 9) continue;
    const ws = canon(t), after = ws.slice(i + v.term.split(" ").length, i + v.term.split(" ").length + 12).join(" ");
    const before = ws.slice(Math.max(0, i - 4), i).join(" ");
    const cue = /^(?:[a-z0-9]+ ){0,8}?(is|are|mean|means|refer to|refers to|is called|is defined)\b(?! not\b)/.test(after) || /\b(define|call|called|known as)$/.test(before)
      || /^(נקרא|נקראת|זה|הוא|היא|פירושו|מוגדר)/.test(after);
    if (!cue) continue;
    if (/^(is|are) (the same|different|very|not|also|just like|like|going|that|this|it)\b/.test(after)) continue;
    return { term: v.term, abbr: v.alias, strong: false, from: "course" };
  }
  return null;
}

/** Sentences that say a slide's key line ("Always draw a timeline …", "Key insight: …") → exam-hint cards. */
export function keyLineCards(sents, ctx, slideAt) {
  const out = [];
  for (const [i, s] of sents.entries()) {
    const u = slideAt(i); if (u == null) continue;
    const unit = ctx.units[u];
    const keys = unit.slides.flatMap((n) => ctx.slides.find((x) => x.n === n)?.key || []).filter((k) => /^(always|never|remember|important|critical|תזכרו|חשוב)/i.test(k));
    for (const k of keys) {
      const kw = terms(k.replace(KEY, "")).filter((w) => w.length > 3), have = new Set(terms(s.text));
      if (kw.length >= 2 && kw.filter((w) => have.has(w)).length >= Math.min(3, kw.length)) {
        out.push({ kind: "exam", id: `exam:${s.segment_id}${s.k ? `-${s.k}` : ""}`, k: i, t_ms: s.t_ms, segment_id: s.segment_id, quote: clip(s.text, 280), why: "slide", slideKey: k, phrase: null, earlier: null });
        break;
      }
    }
  }
  // one per key line: its first saying
  return out.filter((c, i) => out.findIndex((x) => x.slideKey === c.slideKey) === i);
}

/**
 * The board with the course's material. input = buildBoard's input; ctx = courseContext(); follower = createFollower()
 * (kept between updates while a lecture plays, so parts never move). → buildBoard's board + for every part its topic
 * and slides, the placeholders still waiting (`plan`), the topics still to come (`upcoming`), and where the lecturer
 * seems to be now (`nowUnit`).
 */
export function contextBoard(input, ctx, follower = createFollower(ctx)) {
  const now = input.now ?? Infinity;
  const segs = (input.lines || []).filter((l) => l.t_ms <= now);
  const sents = sentences(segs);
  follower.update(sents, input.live ? (segs.at(-1)?.end_ms ?? now) : Infinity);
  const runs = follower.runs;
  const endMs = input.live ? Infinity : segs.at(-1)?.end_ms ?? Infinity;
  const parts = partsFromRuns(runs, ctx.units, endMs);
  // the unit each sentence is on (committed ones; the rest = the last committed)
  const unitAt = (i) => { let u = null; for (const r of runs) { if (r.t_ms > sents[i].t_ms) break; u = r.unit; } return u; };
  const focus = parts.map((p) => ({ t_ms: p.t_ms, label: p.label || null, unit: p.unit }));
  const extra = keyLineCards(sents, ctx, unitAt);
  // "said twice" counts only when the repeated words name something from the course's slides/syllabus
  const keep = ctx.vocab.length ? (phrase) => ctx.vocab.some((v) => v.match(phrase) >= 0) : null;
  const board = buildBoard({ ...input, focus, termHint: (t) => vocabTerm(t, ctx.vocab), extraCards: extra, repeatKeep: keep });
  const said = new Set(board.chapters.flatMap((c) => c.cards).filter((c) => c.kind === "term").map((c) => c.term));
  const reached = new Set(parts.map((p) => p.unit).filter((u) => u != null));
  for (const ch of board.chapters) {
    const u = ch.unit;
    ch.slides = u != null ? ctx.units[u].slides : [];
    ch.plan = u != null ? ctx.units[u].plan.filter((p) => !(p.what === "term" && [...said].some((t) => t === p.term || t.includes(p.term) || p.term.includes(t)))) : [];
  }
  const lastReached = Math.max(-1, ...reached);
  const nowUnit = follower.provisional && !follower.provisional.off ? follower.provisional.unit : null;
  board.upcoming = ctx.units.map((u, i) => ({ ...u, i })).filter((u) => u.i > lastReached && u.kind !== "agenda");
  board.nowUnit = nowUnit;
  board.context = { slides: ctx.slides.length, units: ctx.units.length, week: ctx.week };
  return board;
}

/** The slide words for one part, for the AI's summary prompt (gist.js `slide`): "Title — item; item; …" ≤ 400 chars. */
export function slideNote(ctx, unit) {
  if (unit == null || !ctx?.units?.[unit]) return "";
  const u = ctx.units[unit], ss = u.slides.map((n) => ctx.slides.find((s) => s.n === n)).filter(Boolean);
  const items = [...new Set(ss.flatMap((s) => s.items).filter((x) => words(x).length >= 2 && x.length > 6))];
  return clip(`${u.label} — ${items.join("; ")}`, 400);
}
