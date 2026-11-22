// The exam guide's baseline builder: deterministic, extractive, no keys, no network, no clock (the caller passes
// `now`). Input: what `ch_exam_guide` answers (one class's visible items, privacy already enforced by the server).
//   1. scope    — only this class's items (checked again here), newest version of a replaced file only
//   2. fold     — the same file or link added twice becomes one entry (saves and stickers added up)
//   3. rank     — feature 4's "saved by N" score when given (`ranking`), else the local stand-in `signalScore`
//   4. extract  — lines from OCR and notes: boilerplate out, headings found, the best lines per item
//   5. dedup    — a line already in the guide from a more important item isn't repeated ("also in" instead)
//   6. group    — "Exam focus" first, then weeks (or lectures, or days) in course order; inside, most important first
//   7. terms    — words the class keeps coming back to, each with where to read about it
// Section summaries: summarize.mjs (extractive always; AI optional, behind a flag). Export: export.mjs.

import * as T from './text.mjs';
import { words, classLanguage } from './words.mjs';

/** Defaults the guide ships with (classhub/guide/README.md → Decisions). */
export const DEFAULTS = Object.freeze({
  maxItems: 60,          // at most this many items in a guide (the highest-ranked)
  startHere: 5,          // "Start here": the top items across the class
  minScore: 0,           // items under this score are left out (0 = keep anything with text, a link or a save)
  maxTerms: 12,          // key terms at the end
  duplicate: 0.6,        // two lines sharing this much of their words are the same line
});

/** How many lines an item of each role may bring. */
export const BUDGET = Object.freeze({ past_exam: 8, exam_tips: 6, lecture: 6, tutorial: 4, summary: 4, note: 4, homework: 3, solution: 3, photo: 2, link: 2, file: 2 });

const STICKER_WEIGHTS = [0.2, 0.3, 0.4, 0.6];   // Thanks, Got it, Same question (confusing = worth studying), Helpful

/**
 * The local stand-in for feature 4's ranking, from counts only (never who):
 * saves ×1 · stickers (Thanks .2, Got it .3, Same question .4, Helpful .6) · pinned +5 · past exam +3 ·
 * summary or solution +1.
 */
export function signalScore(item, role) {
  let v = Number(item.save_count) || 0;
  (item.stickers ?? []).slice(0, 4).forEach((n, i) => { v += STICKER_WEIGHTS[i] * Math.max(0, Number(n) || 0); });
  if (item.pinned) v += 5;
  if (role === 'past_exam') v += 3;
  if (role === 'summary' || role === 'solution' || role === 'exam_tips') v += 1;
  return Math.round(v * 1000) / 1000;
}

/** Feature 4's scores (`ch_top_items` → items[].score) as a ranking; items it didn't score use the stand-in. */
export function scoresFrom(topItems) {
  const m = new Map((topItems ?? []).map((i) => [i.item_id, Number(i.score)]));
  return (item, role) => (m.has(item.item_id) ? m.get(item.item_id) : signalScore(item, role));
}

/**
 * Build the guide.
 * @param bundle  the `ch_exam_guide` answer: { class: {class_id, name, lang, term_starts, week_titles}, version,
 *                new_item_ids, items: GuideItem[] } (see contract.mjs)
 * @param opts    { now: Date|string, lang?, ranking?: (item, role) => number, ...DEFAULTS }
 */
export function buildGuide(bundle, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const cls = bundle?.class ?? {};
  const lang = o.lang ?? cls.lang ?? classLanguage(cls.name);
  const ranking = o.ranking ?? signalScore;
  const when = new Date(o.now ?? bundle?.built_at ?? 0);
  const now = (Number.isNaN(when.getTime()) ? new Date(0) : when).toISOString();
  const newIds = new Set(bundle?.new_item_ids ?? []);

  const scoped = scope(bundle?.items ?? [], cls.class_id);
  const folded = fold(scoped);

  const ranked = folded.map((f) => {
    const role = roleOf(f.item);
    return { ...f, role, score: Number(ranking(f.item, role)) || 0 };
  }).sort(before);

  const showable = ranked.filter((r) => r.score >= o.minScore && (hasText(r.item) || webUrl(r.item) || r.score > 0));
  const picked = showable.slice(0, Math.max(0, o.maxItems));

  const weights = termWeights(picked);
  const boiler = boilerplate(picked);
  const kept = [];   // { terms, entry, block, point }
  const dropped = new Set();
  const entries = [];
  for (const r of picked) {
    let blocks = extract(r, weights, boiler);
    for (const b of blocks) {
      b.points = b.points.filter((p) => {
        const t = new Set(T.terms(p.text));
        if (t.size < 2) return true;                      // too short to judge
        const k = kept.find((x) => T.similarity(x.terms, t) >= o.duplicate);
        if (k) {
          const kp = entries[k.entry].blocks[k.block].points[k.point];
          if (!kp.also_in.includes(r.item.item_id)) kp.also_in.push(r.item.item_id);
          return false;
        }
        return true;
      });
    }
    blocks = blocks.filter((b) => b.points.length);
    // Nothing to read, no link, nobody saved it (a photographed attendance sheet): not worth a line in a guide.
    if (!blocks.length && !webUrl(r.item) && r.score <= 0) { dropped.add(r.item.item_id); continue; }
    const ei = entries.length;
    blocks.forEach((b, bi) => b.points.forEach((p, pi) => {
      const t = new Set(T.terms(p.text));
      if (t.size >= 2) kept.push({ terms: t, entry: ei, block: bi, point: pi });
    }));
    entries.push({
      item_id: r.item.item_id, also_ids: r.also_ids, role: r.role, title: displayTitle(r.item), url: shownUrl(r.item),
      saved_by: Number(r.item.save_count) || 0, score: r.score, is_new: newIds.has(r.item.item_id) || r.also_ids.some((x) => newIds.has(x)),
      week: r.item.week ?? null, blocks,
    });
  }

  const shown = picked.filter((r) => !dropped.has(r.item.item_id));
  const sections = group(entries, shown, cls, lang);
  return {
    class_id: cls.class_id ?? null,
    class_name: T.scrub(cls.name ?? ''),
    lang,
    version: bundle?.version ?? 0,
    built_at: now,
    summarizer: 'extractive',
    start_here: shown.slice(0, o.startHere).map((r) => r.item.item_id),
    sections,
    key_terms: keyTerms(entries, weights, o.maxTerms),
    left_out: folded.length - shown.length,
    counts: { items: folded.length, in_guide: shown.length, saves: shown.reduce((s, r) => s + (Number(r.item.save_count) || 0), 0) },
  };
}

// ——— 1. Scope ———

/** This class's items only (the server already filtered; checked again so a mixed cache can never leak), and a file
    that a newer version replaced shows as the newer one only. */
export function scope(items, classId) {
  if (!classId) return [];                                   // no class → nothing (never "every class")
  const byId = new Map();
  for (const i of (Array.isArray(items) ? items : []).map(clean)) {
    if (!i || i.class_id !== classId || i.deleted_at || i.hidden === true || i.ready === false) continue;
    // The same id twice (a mixed cache): keep one, chosen the same way whatever the order.
    const prev = byId.get(i.item_id);
    if (!prev || JSON.stringify(i) < JSON.stringify(prev)) byId.set(i.item_id, i);
  }
  const mine = [...byId.values()];
  const replaced = new Set(mine.map((i) => i.replaces).filter(Boolean));
  return mine.filter((i) => !replaced.has(i.item_id));
}

/** One item with every field the type the engine expects (the server already sends these; a cache, an old client or a
    bug might not). Anything unusable becomes a safe default; an item without an id is dropped. */
const KINDS = new Set(['note', 'link', 'screenshot', 'file']);
const str = (v, max = 20_000) => (typeof v === 'string' ? v.slice(0, max) : null);
const count = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.min(1e6, Math.max(0, Math.floor(Number(v)))) : 0);
export function clean(i) {
  if (!i || typeof i !== 'object' || typeof i.item_id !== 'string' || !i.item_id) return null;
  const at = typeof i.created_at === 'string' && !Number.isNaN(Date.parse(i.created_at)) ? new Date(i.created_at).toISOString() : '1970-01-01T00:00:00.000Z';
  const st = Array.isArray(i.stickers) ? i.stickers : [];
  return {
    ...i,
    kind: KINDS.has(i.kind) ? i.kind : 'file',
    title: str(i.title, 300), body: str(i.body), url: str(i.url, 2000), text: str(i.text), file_name: str(i.file_name, 300),
    file_sha256: str(i.file_sha256, 64), group_id: str(i.group_id, 64), replaces: str(i.replaces, 64),
    week: Number.isInteger(i.week) && i.week >= 0 && i.week <= 30 ? i.week : null,
    created_at: at, save_count: count(i.save_count), stickers: [0, 1, 2, 3].map((k) => count(st[k])), pinned: i.pinned === true,
  };
}

// ——— 2. Fold duplicates ———

/** The same file (fingerprint), link (however it was copied) or near-duplicate group (feature 4's `group_id`, when the
    server sends one) is one entry: the first added stays; copies add their saves and stickers ("the class voted
    twice"), lend their text if the first had none, and keep resolving. */
export function fold(items) {
  const out = [], byKey = new Map();
  const sorted = [...items].sort((a, b) => cmp(a.created_at, b.created_at) || cmp(a.item_id, b.item_id));
  for (const item of sorted) {
    const keys = [];
    if (item.group_id) keys.push('grp:' + item.group_id, 'id:' + item.group_id);   // feature 4: near-duplicates
    keys.push('id:' + item.item_id);                                                // (the group's first item)
    if (item.file_sha256) keys.push('sha:' + item.file_sha256);
    if (item.kind === 'link' && T.safeWebUrl(item.url)) keys.push('url:' + T.linkKey(item.url));
    const i = keys.map((k) => byKey.get(k)).find((x) => x !== undefined);
    if (i !== undefined) {
      const f = out[i];
      f.item = { ...f.item, save_count: (Number(f.item.save_count) || 0) + (Number(item.save_count) || 0),
        stickers: [0, 1, 2, 3].map((k) => (Number(f.item.stickers?.[k]) || 0) + (Number(item.stickers?.[k]) || 0)),
        pinned: !!(f.item.pinned || item.pinned),
        text: f.item.text || item.text || null };
      f.also_ids.push(item.item_id);
      for (const k of keys) if (!byKey.has(k)) byKey.set(k, i);   // transitive: a copy's other keys lead here too
    } else {
      for (const k of keys) byKey.set(k, out.length);
      out.push({ item: { ...item }, also_ids: [] });
    }
  }
  return out;
}

// ——— 3. Rank ———

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/** Higher score first, then newer, then id: the same order everywhere. */
function before(a, b) {
  return (b.score - a.score) || cmp(b.item.created_at, a.item.created_at) || cmp(a.item.item_id, b.item.item_id);
}

const hasText = (i) => !!(i.text || i.body);
const webUrl = (i) => (i.kind === 'link' ? T.safeWebUrl(i.url) : null);
/** The link as printed: never one that carries a phone number or e-mail (wa.me/9725…, ?email=…). */
function shownUrl(i) {
  const u = webUrl(i);
  if (!u) return null;
  let plain = u; try { plain = decodeURIComponent(u); } catch { /* keep as is */ }
  return T.looksPersonal(plain) || /wa\.me\/\+?\d{6,}/i.test(plain) ? null : u;
}
const nameOf = (i) => String(i.title || i.file_name || shorten((i.body ?? '').split(/\r?\n/)[0], 60) || i.url || '').trim();
/** At most `n` characters, cut at a word, with "…". */
export function shorten(s, n) {
  const t = String(s ?? '').trim();
  if ([...t].length <= n) return t;
  const cut = [...t].slice(0, n).join('');
  const sp = cut.lastIndexOf(' ');
  return (sp > n / 2 ? cut.slice(0, sp) : cut).replace(/[\s,;:.(–-]+$/, '') + '…';
}

/** What the item is in the course: from its name ("HW1 Solutions", "תרגול 3", "Moed A") and its kind. */
export function roleOf(item) {
  const name = nameOf(item);
  if (item.kind === 'link') return 'link';
  if (T.Names.isSolution(name)) return 'solution';
  const k = T.Names.parse(name).kind;
  // A note titled about the exam ("מה צריך לדעת למבחן") is classmates' exam tips, not an exam paper.
  if (k === 'exam') return item.kind === 'note' ? 'exam_tips' : 'past_exam';
  if (k === 'summary') return 'summary';
  if (k === 'lecture') return 'lecture';
  if (k === 'tutorial') return 'tutorial';
  if (k === 'homework') return 'homework';
  if (item.kind === 'screenshot') return 'photo';
  if (item.kind === 'note') return 'note';
  return 'file';
}

/** "Lecture 2 - Shortest Paths" (file name tidied); a phone's made-up name becomes the first line in the picture. */
export function displayTitle(item) {
  return T.scrub(rawTitle(item));
}
function rawTitle(item) {
  const raw = nameOf(item);
  if (item.kind === 'file' || item.kind === 'screenshot') {
    if (!raw || T.Names.isGeneric(raw)) {
      const first = T.lines(item.text).find((l) => !T.isNoise(l));
      return first ? first.slice(0, 60) : '';
    }
    return T.Names.tidy(raw);
  }
  return raw;
}

// ——— 4. Extract ———

/** Lines that repeat on the class's slides: 3+ times inside one item (a footer on every page), or in 3+ items and at
    least a third of the items with text (the university's template). */
export function boilerplate(picked) {
  const inItems = new Map(), out = new Set();
  let withText = 0;
  for (const r of picked) {
    const ls = [...T.lines(r.item.text), ...T.lines(r.item.body)];
    if (ls.length) withText++;
    const counts = new Map();
    for (const l of ls) { const k = T.boilerKey(l); if (k) counts.set(k, (counts.get(k) ?? 0) + 1); }
    for (const [k, n] of counts) { if (n >= 3) out.add(k); inItems.set(k, (inItems.get(k) ?? 0) + 1); }
  }
  for (const [k, n] of inItems) if (n >= 3 && n >= withText / 3) out.add(k);
  return out;
}

/** What a word is worth in this class: common in important items, but not in everything. */
export function termWeights(picked) {
  const df = new Map(), mass = new Map();
  for (const r of picked) {
    const all = new Set(T.terms([displayTitle(r.item), r.item.text ?? '', r.item.body ?? ''].join('\n')));
    for (const t of all) { df.set(t, (df.get(t) ?? 0) + 1); mass.set(t, (mass.get(t) ?? 0) + Math.log2(2 + Math.max(0, r.score))); }
  }
  const n = Math.max(1, picked.length), w = new Map();
  for (const [t, d] of df) w.set(t, (mass.get(t) / d) * Math.min(d, 3) * Math.log((n + 1) / (d + 0.5)));
  return w;
}

/** A line's worth: its words' class weight (per word, so long lines don't win by length), plus what makes a line
    worth studying — a complexity, a definition or theorem, a formula, an exam hint. */
export function lineScore(line, weights, flag) {
  const t = new Set(T.terms(line));
  if (!t.size) return flag ? 2 : 0;
  let s = 0;
  for (const x of t) s += weights.get(x) ?? 0;
  s /= Math.sqrt(t.size);
  const lower = line.toLowerCase();
  if (/\b[oθ]\s*\(/u.test(lower) || line.includes('Θ(')) s += 1.5;
  if (/theorem|property|lemma|definition|\biff\b|if and only if|works only|fails|running time|correct|terminates|equals|handles|detects/.test(lower)) s += 1;
  if (/משפט|תכונ|הגדרה|זמן ריצה|עובד רק|נכשל|שווה|מזהה/u.test(line)) s += 1;
  if (line.includes('=')) s += 0.5;
  if (flag === 'on_exam' || flag === 'not_on_exam') s += 2;
  if (flag === 'exam_question') s += 3;
  const n = line.split(' ').filter(Boolean).length;
  if (n < 3) s *= 0.6;
  if (n > 30) s *= 0.7;
  return s;
}

/** Roles whose text classmates wrote (notes, photos of the board): any mention of the exam counts as a hint there. */
const WRITTEN_BY_CLASSMATES = new Set(['note', 'summary', 'exam_tips', 'photo']);

/**
 * An item's outline: headings with their best lines, within the role's budget, in the item's own order.
 * Headings: on slides (text with page breaks — a footer or page number between pages) a heading is the first line of a
 * page; elsewhere a short line followed by a longer one; "Label:" lines always.
 */
export function extract(r, weights, boiler) {
  const id = r.item.item_id;
  const titleKey = T.boilerKey(displayTitle(r.item));
  const nameKey = T.boilerKey(T.Names.tidy(nameOf(r.item)));
  const titleTerms = new Set(T.terms(displayTitle(r.item)));
  const rows = [];   // { line, pageStart }
  let breaks = 0;
  for (const part of [r.item.text, r.item.body]) {
    let pageStart = true;
    for (const { line, bullet } of T.marked(part)) {
      if (T.isNoise(line) || boiler.has(T.boilerKey(line))) { if (rows.length) breaks++; pageStart = true; continue; }
      const k = T.boilerKey(line);
      if (k && (k === titleKey || k === nameKey || T.similarity(titleTerms, new Set(T.terms(line))) >= 0.6)) {
        pageStart = true; continue;                                                    // the item's own title again
      }
      if (T.deckTitleTopic(line) !== null) { pageStart = true; continue; }          // "Lecture 2: Shortest Paths"
      if (T.isEmptyLabel(line)) { pageStart = true; continue; }                       // "סיכום:" / "Summary:"
      rows.push({ line, pageStart, bullet }); pageStart = false;
    }
  }
  // An exam paper's header ("Final Exam 2025 – Moed A", "מבחן מועד א - תשפ״ה") comes before the first question.
  if (r.role === 'past_exam') {
    const firstQ = rows.findIndex((x) => T.isQuestionLine(x.line));
    if (firstQ > 0) rows.splice(0, firstQ);
  }
  const paged = breaks > 0;
  const strict = !WRITTEN_BY_CLASSMATES.has(r.role);

  const headings = [], headingRow = [];
  const cands = [];
  let current = null;
  for (let i = 0; i < rows.length; i++) {
    const { line, pageStart, bullet } = rows[i];
    const next = rows[i + 1];
    const label = /:$/.test(line) && T.looksLikeHeading(line.replace(/\s*:$/, '')) && next && !next.pageStart;
    let heading = false;
    if (r.role !== 'past_exam' && !bullet && next && !next.pageStart) {
      if (label) heading = true;
      else if (paged) heading = pageStart && T.looksLikeHeading(line);
      else heading = T.looksLikeHeading(line) && !T.looksLikeHeading(next.line);
    }
    if (pageStart && !heading) current = null;
    if (heading) { headings.push(line.replace(/\s*:$/, '')); headingRow.push(i); current = headings.length - 1; continue; }
    const links = T.linksIn(line);
    let text = line;
    for (const l of links) text = text.split(l).join('').split(l.replace(/\/$/, '')).join('');
    text = T.tidyLine(text).replace(/^[\s:–-]+|[\s:–-]+$/g, '');
    if (!text && links[0]) text = new URL(links[0]).hostname.replace(/^www\./, '');
    if (!text) continue;
    let flag = r.role === 'past_exam' ? (T.isQuestionLine(text) ? 'exam_question' : null) : T.examFlag(text, { strict });
    if (r.role === 'exam_tips' && !flag) flag = 'on_exam';      // every line of "what to know for the exam"
    cands.push({ text, heading: current, order: i, score: lineScore(text, weights, flag), flag, link: links[0] ?? null });
  }
  // Tips under a "won't be on the exam" label ("לא יהיה:") are all not-on-exam.
  for (const c of cands) {
    if (c.heading !== null && T.examFlag(headings[c.heading]) === 'not_on_exam') c.flag = 'not_on_exam';
  }

  const budget = BUDGET[r.role] ?? 2;
  const chosen = [...cands].sort((a, b) =>
    ((b.flag === 'exam_question') - (a.flag === 'exam_question')) || (b.score - a.score) || (a.order - b.order)).slice(0, budget);
  chosen.sort((a, b) => a.order - b.order);

  // Headings without a chosen line still say what the item covers: they become lines of their own while the budget
  // allows. Everything stays in the item's reading order.
  let spare = budget - chosen.length;
  const used = new Set(chosen.map((c) => c.heading));
  const lonely = [];
  headings.forEach((h, hi) => { if (!used.has(hi) && spare > 0) { lonely.push(hi); spare--; } });

  // Walk the item in reading order: a new block whenever the heading changes.
  const events = [...chosen.map((c) => ({ order: c.order, h: c.heading, c })),
                  ...lonely.map((hi) => ({ order: headingRow[hi], h: hi, lonely: true }))].sort((x, y) => x.order - y.order);
  const blocks = [];
  for (const ev of events) {
    if (ev.lonely) { blocks.push({ h: null, heading: null, points: [point(headings[ev.h], id)] }); continue; }
    const p = point(ev.c.text, id, ev.c.flag, ev.c.link);
    const last = blocks[blocks.length - 1];
    if (last && last.h === ev.h && (ev.h !== null || last.heading === null)) last.points.push(p);
    else blocks.push({ h: ev.h, heading: ev.h === null ? null : headings[ev.h], points: [p] });
  }
  const merged = [];
  for (const b of blocks) {
    const last = merged[merged.length - 1];
    if (b.heading === null && last && last.heading === null) last.points.push(...b.points);
    else merged.push({ heading: b.heading, points: b.points });
  }
  return merged;
}

const point = (text, item_id, flag = null, link = null) => ({ text, item_id, flag: flag ?? null, link: link ?? null, also_in: [] });

// ——— 6. Group ———

/** The fixed id of Exam focus's "what classmates wrote about the exam" entry (it gathers lines; it isn't an item). */
export const HINTS_ID = '00000000-0000-0000-0000-00000000e4a0';

/** "Exam focus" (past exams + every line someone flagged about the exam) first; then the course in order — by week
    when items have weeks, else by lecture number, else by day. Inside a section: most important first. */
export function group(entries, picked, cls, lang) {
  const w = words(lang);
  const byId = new Map(picked.map((r) => [r.item.item_id, r]));
  const focus = { id: 'exam-focus', kind: 'exam_focus', title: w.examFocus, topic: null, summary: null, entries: [] };
  const sections = new Map();
  const useWeeks = picked.some((r) => Number.isInteger(r.item.week));
  const useLectures = !useWeeks && picked.some((r) => lectureNumber(r.item) !== null);

  for (const e of entries) {
    const r = byId.get(e.item_id);
    if (e.role === 'past_exam' || e.role === 'exam_tips') { focus.entries.push(e); continue; }
    let key, s;
    if (useWeeks && Number.isInteger(r.item.week)) {
      key = `week-${r.item.week}`; s = { kind: 'week', week: r.item.week, order: r.item.week };
    } else if (useLectures && lectureNumber(r.item) !== null) {
      const n = lectureNumber(r.item); key = `lecture-${n}`; s = { kind: 'lecture', lecture: n, order: n };
    } else if (!useWeeks && !useLectures) {
      const day = String(r.item.created_at).slice(0, 10); key = `day-${day}`; s = { kind: 'day', day, order: Date.parse(day) / 864e5 };
    } else {
      key = 'other'; s = { kind: 'other', order: Number.MAX_SAFE_INTEGER };
    }
    if (!sections.has(key)) sections.set(key, { id: key, ...s, entries: [] });
    sections.get(key).entries.push(e);
  }

  const hints = [];
  for (const e of entries) {
    if (e.role === 'past_exam' || e.role === 'exam_tips') continue;
    for (const b of e.blocks) for (const p of b.points) if (p.flag === 'on_exam' || p.flag === 'not_on_exam') hints.push({ ...p, also_in: [...p.also_in] });
  }
  if (hints.length) {
    focus.entries.push({ item_id: HINTS_ID, also_ids: [], role: 'note', title: w.whatPeopleSaid, url: null, saved_by: 0,
      score: 0, is_new: false, week: null, blocks: [{ heading: null, points: hints }] });
  }

  const out = [];
  if (focus.entries.length) out.push(focus);
  const ordered = [...sections.values()].sort((a, b) => (a.order - b.order) || cmp(a.id, b.id));
  for (const s of ordered) {
    const found = topicOf(s, byId, cls);
    const topic = found ? shorten(T.scrub(found), 60) || null : null;
    const label = s.kind === 'week' ? w.week(s.week) : s.kind === 'lecture' ? w.lecture(s.lecture) : s.kind === 'day' ? s.day : w.other;
    const { order, ...rest } = s;
    out.push({ ...rest, title: topic ? `${label} · ${topic}` : label, topic, summary: null });
  }
  return out;
}

function lectureNumber(item) {
  const p = T.Names.parse(nameOf(item));
  return ['lecture', 'tutorial', 'homework'].includes(p.kind) && Number.isInteger(p.number) ? p.number : null;
}

/** What a section is about: the week's title if the class set one; else its main lecture's title topic
    ("Lecture 2: Shortest Paths" → "Shortest Paths"), else its main tutorial's; else null. */
function topicOf(s, byId, cls) {
  if (s.kind === 'week') {
    const t = cls?.week_titles?.[String(s.week)];
    if (t && String(t).trim()) return String(t).trim();
  }
  for (const role of ['lecture', 'tutorial']) {
    for (const e of s.entries) {
      if (e.role !== role) continue;
      const r = byId.get(e.item_id);
      for (const l of T.lines(r.item.text).slice(0, 3)) { const t = T.deckTitleTopic(l); if (t) return t; }
      const t = T.deckTitleTopic(T.Names.tidy(nameOf(r.item)));
      if (t) return t;
    }
  }
  return null;
}

// ——— 7. Key terms ———

const GENERIC = new Set(['time', 'running', 'algorithm', 'algorithms', 'graph', 'edge', 'problem',
  'prove', 'show', 'find', 'run', 'summary', 'solution', 'solutions', 'exam', 'final', 'moed', 'answer', 'table', 'first',
  'second', 'write', 'short', 'fail', 'fails', 'work', 'only', 'non', 'zero', 'see', 'use', 'due', 'grading',
  'introduction', 'recap', 'logistics', 'homework',
  'זמן', 'ריצה', 'אלגוריתם', 'גרף', 'קשת', 'קשתות', 'בעיה', 'הוכיחו', 'סיכום', 'פתרון', 'מבחן', 'מועד', 'קצר', 'מה',
  'תרגול', 'הרצאה', 'חזרה'].map(T.normalize));

/** Stop words and generic words, in every form a word can take here (normalized and stemmed). */
const BANNED = new Set([...T.STOP, ...GENERIC].flatMap((w) => [w, T.stem(w)]));
const tokensOf = (text) => String(text).split(/[^\p{L}\p{N}'’-]+/u)
  .map((w) => w.replace(/^['’-]+|['’-]+$/g, '').replace(/['’]s$/u, '')).filter(Boolean);
const keyOf = (w) => T.stem(T.normalize(w));
const isHe = (w) => /^[א-ת]/.test(w);
/** A name or a term of art: "Dijkstra", "Bellman-Ford", "Union-Find", "BFS", "NP-complete". A capital at the start of a
    line only counts if the word is capitalised somewhere else too, or possessive ("Kruskal's algorithm"). */
const named = (w, first, proper) => !isHe(w) && /^\p{Lu}/u.test(w) && [...w].length >= 2
  && (!first || /-|\p{Lu}.*\p{Lu}/u.test(w) || proper.has(keyOf(w)));

/**
 * Words and two-word terms the class keeps coming back to ("Bellman-Ford", "minimum cut", "תכונת החתך"): in 2+
 * entries, most valuable first, each with up to 3 places to read about it (most important first), shown the way people
 * wrote them. Candidates: names and acronyms; any two meaningful words side by side; Hebrew words from headings.
 */
export function keyTerms(entries, weights, limit) {
  const where = new Map(), surface = new Map();
  const add = (key, shown, id, seen) => {
    const s = surface.get(key) ?? new Map(); s.set(shown, (s.get(shown) ?? 0) + 1); surface.set(key, s);
    if (!seen.has(key)) { seen.add(key); where.set(key, [...(where.get(key) ?? []), id]); }
  };
  const textsOf = (e) => [e.title, ...e.blocks.map((b) => b.heading).filter(Boolean), ...e.blocks.flatMap((b) => b.points.map((p) => p.text))];
  const proper = new Set();
  for (const e of entries) for (const text of textsOf(e)) {
    String(text).split(/[^\p{L}\p{N}'’-]+/u).filter(Boolean).forEach((raw, i) => {
      const w = raw.replace(/^['’-]+|['’-]+$/g, '');
      if (/^\p{Lu}/u.test(w) && (i > 0 || /['’]s$/u.test(w))) proper.add(keyOf(w.replace(/['’]s$/u, '')));
    });
  }
  for (const e of entries) {
    if (e.item_id === HINTS_ID) continue;
    const seen = new Set();
    const heads = new Set([e.title, ...e.blocks.map((b) => b.heading).filter(Boolean)]);
    for (const text of [...heads, ...e.blocks.flatMap((b) => b.points.map((p) => p.text))]) {
      const toks = tokensOf(text);
      toks.forEach((w, i) => {
        const k = BANNED.has(T.normalize(w)) ? '' : keyOf(w);
        const ok = (x) => x && (x.match(/\p{L}/gu) ?? []).length >= 2 && !BANNED.has(x);
        if (!ok(k)) return;
        if (named(w, i === 0, proper) || (isHe(w) && heads.has(text) && [...k].length >= 3)) add(k, w, e.item_id, seen);
        const n = toks[i + 1];
        if (n) {
          const k2 = BANNED.has(T.normalize(n)) ? '' : keyOf(n);
          if (ok(k2) && isHe(w) === isHe(n) && !/^\d/.test(n)) add(k + ' ' + k2, `${w} ${n}`, e.item_id, seen);
        }
      });
    }
  }
  const value = (key) => key.split(' ').reduce((v, k) => v + (weights.get(k) ?? 0), 0) / key.split(' ').length * (key.includes(' ') ? 1.5 : 1);
  let cands = [...where].filter(([, ids]) => ids.length >= 2);
  cands.sort(([a, ia], [b, ib]) => (value(b) * ib.length - value(a) * ia.length) || cmp(a, b));
  const out = [];
  for (const [k, ids] of cands) {
    if (out.length >= Math.max(0, limit)) break;
    // A word already in a chosen term isn't listed again ("minimum cut" → not also "minimum spanning").
    const parts = k.split(' ');
    if (out.some((o) => o.key.split(' ').some((x) => parts.includes(x)))) continue;
    const shown = [...surface.get(k)].sort((x, y) => (y[1] - x[1]) || cmp(x[0], y[0]))[0][0];
    out.push({ key: k, term: shown, item_ids: ids.slice(0, 3) });
  }
  return out.map(({ term, item_ids }) => ({ term, item_ids }));
}
