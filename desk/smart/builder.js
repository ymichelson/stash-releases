// The smart board's brain: turns a lecture (transcript lines + slide changes + drops + "lost" taps + questions) into
// cards, chapter by chapter. Pure and deterministic — plain rules, no AI, no network. Every device that has the shared
// transcript builds the SAME board from it at no cost; only the chapter titles/gists can come from the built-in AI on
// the transcribing computer (passed in as `ai`, each one citing its lines, else the rules' own title is used).
// English + Hebrew cue words. Tests: classhub/live/test/smart-board.test.mjs.

const MIN = 60_000;
export const MAX_CHAPTER_MS = 8 * MIN;

// ── words ────────────────────────────────────────────────────────────────────────────────────────────────────
const STOP = new Set(("a an the and or but so of to in on at for from by with is are was were be been it its this that these those " +
  "we you i he she they them our your my me us do does did not no yes if then than there here what who why how when which " +
  "as up out about into over again just very really can will would should could let lets let's okay ok now one get got " +
  "של את על עם זה זו זאת הוא היא הם אנחנו אתם כי אם גם רק עוד כל מה מי למה איך כאן שם יש אין לא כן").split(/\s+/));
const NUMWORD = /\b(\d[\d.,]*%?|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|hundred|thousand|million|percent|half|twice|double|fifth|quarter|third)\b/i;
export const words = (s) => String(s ?? "").toLowerCase().replace(/[’']/g, "").match(/[a-z0-9א-ת][a-z0-9א-ת.-]*/g)?.map((w) => w.replace(/[.-]+$/, "")).filter(Boolean) || [];
const stem = (w) => w.replace(/(ing|ed|es|s)$/, "") || w;
export const terms = (s) => [...new Set(words(s).filter((w) => w.length > 2 && !STOP.has(w)).map(stem))];
const clip = (s, n) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); if (t.length <= n) return t;
  const c = t.slice(0, n - 1), sp = c.lastIndexOf(" "); return (sp > n * 0.6 ? c.slice(0, sp) : c).replace(/[\s,.;:]+$/, "") + "…"; };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const fmt = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };

// ── cue rules (what the lecturer says when something matters) ───────────────────────────────────────────────────
const EXAM = /\b(on the exam|for the exam|exam question|will be tested)\b|(יהיה במבחן|למבחן|שאלת מבחן)/i;
const EXAMPLE = /\b(for example|for instance|let'?s look at an example|here(?:'s| is) an example|take the case)\b|(לדוגמה|לדוגמא|הנה דוגמה|נסתכל על דוגמה)/i;
const AGAIN = /\b(say it again|in other words|let me explain|simply put|put (?:it )?differently|to make (?:it|this) concrete)\b|(במילים אחרות|שוב, לאט|אסביר שוב|כלומר)/i;
const TODO = /\b(for next week|homework|is due|due on|deadline|problem set|submit|bring your)\b|(לשבוע הבא|שיעורי בית|להגשה|עד יום)/i;
const ASKS = /\b(who can tell me|can anyone|does anyone know|what do you think|anyone\?)\b|(מי יודע|מי יכול להגיד|מה אתם חושבים)/i;
const ANSWERED = /^(good|yes|right|exactly|correct|great)\b|^(נכון|יפה|בדיוק|מצוין)/i;
const LATER = /\b(come back to this|next week|later in the course)\b|(נחזור לזה|בשבוע הבא)/i;
// "X is when / the / a …", "X, Y, is what …", "we define X as …"
const DEF = [
  /^(?:so,?\s+)?(?:an?\s+|the\s+)?([a-z][a-z-]*(?:\s+[a-z][a-z-]*){0,3}?)(?:,\s*([A-Z]{2,6}),)?\s+(?:is|are|means)\s+(?:when|what|the|an?|how much|the number)\b(.*)$/i,
  /\bwe (?:define|call) (?:an?\s+|the\s+)?([a-z][a-z-]*(?:\s+[a-z][a-z-]*){0,3}?) (?:as|to be)\b(.*)$/i,
  /^([א-ת]+(?:\s+[א-ת]+){0,3}?)\s+(?:זה|הוא|היא|פירושו)\s+(.*)$/,
];
const VERBISH = new Set(["notice", "remember", "look", "see", "think", "note", "imagine", "say", "and", "but", "because"]);
const NOT_TERMS = new Set(["key", "problem", "output", "point", "idea", "goal", "thing", "result", "answer", "question", "reason", "loop", "it", "this", "that", "paid",
  "התוצאה", "הבעיה", "הנקודה", "השאלה", "הרעיון", "המטרה", "התשובה", "הסיבה", "זה", "זו", "זאת", "הדבר"]);

// The lecturer moves on: "Now, …", "Let's look at …", "Today we …", "For next week …" (English + Hebrew).
const SHIFT = /^(?:okay,?\s+|ok,?\s+|so,?\s+|alright,?\s+|and\s+)?(?:now\b|next,|moving on|let'?s (?:move on|talk about|turn to|look at)|the next (?:topic|part|thing)|today,? we|for next week|to sum up|in summary)/i;
const SHIFT_HE = /^(?:אוקיי,?\s+|טוב,?\s+|אז\s+)?(?:עכשיו|נעבור|בואו נדבר|בואו נסתכל|הנושא הבא|היום נדבר|לסיכום|לשבוע הבא)/;
export const MIN_CHAPTER_MS = 150_000;

// ── chapters: when the lecturer moves on (or the slide changes), at least every 8 minutes ─────────────────────────
export function chapters(lines, focus = []) {
  const segs = [...lines].sort((a, b) => a.t_ms - b.t_ms);
  const cuts = [...focus].sort((a, b) => a.t_ms - b.t_ms);
  const out = []; let cur = null;
  for (const s of segs) {
    const f = cuts.filter((c) => c.t_ms <= s.t_ms + 15_000).at(-1) || null;
    const newFocus = cur && f && f !== cur.focus && cur.lines.length >= 2;
    const tooLong = cur && s.t_ms - cur.t_ms >= MAX_CHAPTER_MS && cur.lines.length >= 2;
    const moves = cur && !cuts.length && (SHIFT.test(s.text) || SHIFT_HE.test(s.text)) && s.t_ms - cur.t_ms >= MIN_CHAPTER_MS && cur.lines.length >= 3;
    if (!cur || newFocus || tooLong || moves) { cur = { t_ms: s.t_ms, focus: f, lines: [] }; out.push(cur); }
    cur.lines.push(s);
  }
  return out;
}
function bestLine(lines) {
  const tf = new Map(); for (const s of lines) for (const w of terms(s.text)) tf.set(w, (tf.get(w) || 0) + 1);
  let best = lines[0], score = -1;
  for (const s of lines) { const ws = terms(s.text); const c = ws.reduce((a, w) => a + (tf.get(w) || 0), 0) / Math.max(4, ws.length)
    + (EXAM.test(s.text) ? 3 : 0) + (/\b(key|important|remember)\b/i.test(s.text) ? 1.5 : 0) - (/\?$/.test(s.text) ? 1 : 0);
    if (c > score) { best = s; score = c; } }
  return best;
}

// ── the cards ────────────────────────────────────────────────────────────────────────────────────────────────
function termCards(lines) {
  const out = [];
  for (const s of lines) {
    for (const re of DEF) {
      const m = s.text.match(re); if (!m) continue;
      let term = m[1].trim().toLowerCase().replace(/^(so|now|and)\s+/, "");
      if (NOT_TERMS.has(term) || STOP.has(term) || term.split(" ").every((w) => STOP.has(w))) continue;
      if (VERBISH.has(term.split(" ")[0])) continue;   // "Notice it is a loop" is not a term
      const rest = (m[3] ?? m[2] ?? "").split(/[.!?](?:\s|$)/)[0].trim();   // the first sentence only
      if (words(rest).length < 4) continue;   // "Virality is the result." is not a definition
      if (out.some((c) => c.term.includes(term))) continue;   // "loop" after "referral loop"; a longer, more exact term stays
      const abbr = m[2] && /^[A-Z]{2,6}$/.test(m[2]) ? m[2] : null;
      out.push({ kind: "term", id: `term:${s.segment_id}`, t_ms: s.t_ms, segment_id: s.segment_id, term, title: cap(term) + (abbr ? ` (${abbr})` : ""), quote: s.text });
      break;
    }
  }
  // how often each term comes back later in the lecture
  for (const c of out) { const k = terms(c.term); c.mentions = lines.filter((s) => s.t_ms > c.t_ms && k.every((w) => terms(s.text).includes(w))).map((s) => s.t_ms); }
  return out;
}
function exampleCards(lines) {
  const out = [];
  for (const [i, s] of lines.entries()) {
    if (!EXAMPLE.test(s.text)) continue;
    const lead = s.text.replace(/^(?:so,?\s*)?let'?s look at an example[.:]?\s*/i, "").replace(/^for example,?\s*/i, "");
    const facts = lines.slice(i + 1).filter((x) => x.t_ms - s.t_ms <= 3 * MIN && NUMWORD.test(x.text) && !ASKS.test(x.text)).slice(0, 3);
    out.push({ kind: "example", id: `ex:${s.segment_id}`, t_ms: s.t_ms, segment_id: s.segment_id, title: clip(cap(lead), 120), facts: facts.map((f) => ({ t_ms: f.t_ms, segment_id: f.segment_id, text: f.text })) });
  }
  return out;
}
/** Two lines ≥ 3 minutes apart sharing a run of ≥ 4 words (≥ 2 of them content words) = the lecturer said it twice. */
function repeats(lines) {
  const out = [];
  const toks = lines.map((s) => words(s.text));
  for (let j = 0; j < lines.length; j++) for (let i = 0; i < j; i++) {
    if (lines[j].t_ms - lines[i].t_ms < 3 * MIN) continue;
    const a = toks[i], b = toks[j]; let best = [];
    for (let x = 0; x < a.length; x++) for (let y = 0; y < b.length; y++) {
      let k = 0; while (x + k < a.length && y + k < b.length && a[x + k] === b[y + k]) k++;
      if (k > best.length) best = a.slice(x, x + k);
    }
    if (TODO.test(lines[i].text) || TODO.test(lines[j].text)) continue;   // "… is due on …" every week is not an exam hint
    if (best.length >= 4 && best.filter((w) => !STOP.has(w) && !/^\d/.test(w)).length >= 2 && !out.some((r) => r.j === j))
      out.push({ i, j, phrase: best.join(" ") });
  }
  return out;
}
function examCards(lines) {
  const out = [], rep = repeats(lines);
  for (const s of lines) {
    const r = rep.find((x) => lines[x.j] === s), cue = EXAM.test(s.text);
    if (!cue && !r) continue;
    out.push({ kind: "exam", id: `exam:${s.segment_id}`, t_ms: s.t_ms, segment_id: s.segment_id, quote: s.text,
      why: cue && r ? "both" : cue ? "said" : "twice", phrase: r?.phrase || null, earlier: r ? { t_ms: lines[r.i].t_ms, segment_id: lines[r.i].segment_id, text: lines[r.i].text } : null });
  }
  return out;
}
/** Explained again later = a line after `t` that repeats the topic's words, or says "let me say it again". */
function answerFor(lines, t, topic, until = Infinity) {
  const after = lines.filter((s) => s.t_ms > t && s.t_ms <= until);
  const score = (s) => topic.filter((w) => terms(s.text).includes(w)).length + (AGAIN.test(s.text) ? 2 : 0);
  const best = after.map((s) => [s, score(s)]).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1] || a[0].t_ms - b[0].t_ms)[0];
  return best ? { t_ms: best[0].t_ms, segment_id: best[0].segment_id, text: best[0].text } : null;
}
/** Single taps (tests) → moments like the server's: one per 30 s window, shown once ≥ 2 taps. */
function tapsToMoments(taps) {
  const by = new Map(); for (const t of taps) { const b = Math.floor(t.t_ms / 30_000); by.set(b, (by.get(b) || 0) + 1); }
  const out = []; let cur = null;
  for (const [b, n] of [...by].sort((x, y) => x[0] - y[0])) {
    if (cur && b * 30_000 - cur.t_ms <= 60_000) cur.count += n; else { cur = { t_ms: b * 30_000, count: n }; out.push(cur); }
  }
  return out.filter((m) => m.count >= 2);
}
function questionCards(lines, { lost = [], lostMoments = null, questions = [], now = Infinity }) {
  const out = [];
  const at = (t) => lines.filter((s) => s.t_ms <= t).at(-1);
  // the lecturer asks the room
  for (const [i, s] of lines.entries()) {
    if (!ASKS.test(s.text) || !/\?\s*$/.test(s.text)) continue;
    const next = lines[i + 1] && lines[i + 1].t_ms - s.t_ms <= 60_000 && ANSWERED.test(lines[i + 1].text) ? lines[i + 1] : null;
    out.push({ kind: "asked", id: `asked:${s.segment_id}`, t_ms: s.t_ms, segment_id: s.segment_id, quote: s.text,
      answer: next ? { t_ms: next.t_ms, segment_id: next.segment_id, text: next.text } : null, later: next && LATER.test(next.text) });
  }
  // "I'm lost" moments: the server's anonymous counts per 30 s (≥ 2 people) — or, in tests, single taps counted here.
  // Neighbouring moments within a minute are one card (the larger count: they may be the same people).
  const moments = lostMoments ? [...lostMoments].filter((x) => x.t_ms <= now && x.count >= 2).sort((a, b) => a.t_ms - b.t_ms)
    : tapsToMoments([...lost].filter((x) => x.t_ms <= now));
  for (let k = 0; k < moments.length;) {
    let e = k, n = moments[k].count; while (e + 1 < moments.length && moments[e + 1].t_ms - moments[k].t_ms <= 60_000) { e++; n = Math.max(n, moments[e].count); }
    const s = at(moments[k].t_ms + 29_999);
    if (s) out.push({ kind: "lost", id: `lost:${s.segment_id}`, t_ms: moments[k].t_ms, segment_id: s.segment_id, count: n, quote: s.text,
      answer: answerFor(lines, moments[e].t_ms + 30_000, terms(s.text)) });
    k = e + 1;
  }
  // a classmate's question on the board (no name): answered when a later line covers its words or the moment's topic
  for (const q of questions) {
    if (q.t_ms > now) continue;
    const s = at(q.t_ms), topic = [...new Set([...terms(q.text), ...(s ? terms(s.text) : [])])];
    out.push({ kind: "question", id: `q:${q.id}`, t_ms: q.t_ms, segment_id: s?.segment_id ?? null, text: q.text, mine: !!q.mine,
      answer: answerFor(lines, q.t_ms, topic), still: q.still || 0 });
  }
  return out;
}
function todoCards(lines) {
  const out = [];
  for (const s of lines) {
    const prev = out.at(-1);
    // a line right after a to-do that only adds detail ("Use real numbers…") belongs to it
    if (!TODO.test(s.text)) { if (prev && s.t_ms - prev.last <= 60_000 && /\b(use|make sure|include|guesses|at most|at least)\b/i.test(s.text)) { prev.items.push({ t_ms: s.t_ms, segment_id: s.segment_id, text: s.text }); prev.last = s.t_ms; } continue; }
    if (prev && s.t_ms - prev.last <= 90_000) { prev.items.push({ t_ms: s.t_ms, segment_id: s.segment_id, text: s.text }); prev.last = s.t_ms; continue; }
    out.push({ kind: "todo", id: `todo:${s.segment_id}`, t_ms: s.t_ms, segment_id: s.segment_id, last: s.t_ms, items: [{ t_ms: s.t_ms, segment_id: s.segment_id, text: s.text }] });
  }
  return out;
}

/**
 * input: { lines, focus, drops, lost, questions, ai, now, live }
 *   ai = { [chapterStartMs]: { title, gist, sources: [segment_id…] } } — the built-in AI's wording, used only when every
 *        source is one of that chapter's lines (else the rules' wording stays).
 * → { chapters: [{ id, t_ms, end_ms, title, gist, by: 'ai'|'rules', open, cards: [...] }], counts }
 */
export function buildBoard({ lines = [], focus = [], drops = [], lost = [], lostMoments = null, questions = [], ai = {}, now = Infinity, live = false } = {}) {
  const segs = lines.filter((s) => s.t_ms <= now).sort((a, b) => a.t_ms - b.t_ms);
  const parts = chapters(segs, focus.filter((f) => f.t_ms <= now));
  const all = [...termCards(segs), ...exampleCards(segs), ...examCards(segs), ...questionCards(segs, { lost, lostMoments, questions, now }), ...todoCards(segs),
    ...drops.filter((d) => d.t_ms <= now).map((d) => ({ kind: "drop", id: `drop:${d.id}`, t_ms: d.t_ms, segment_id: null, drop: d }))];
  // an exam flag on a line that is already a term card marks the term instead of making a second card
  for (const e of all.filter((c) => c.kind === "exam")) { const t = all.find((c) => c.kind === "term" && c.segment_id === e.segment_id); if (t) { t.exam = e.why; e.merged = true; } }
  const cards = all.filter((c) => !c.merged);
  const chs = parts.map((p, i) => {
    const end = parts[i + 1]?.t_ms ?? Infinity, ids = new Set(p.lines.map((s) => s.segment_id));
    const best = bestLine(p.lines);
    const a = ai[p.lines[0].segment_id] || ai[p.t_ms];
    const ok = a && a.title && (a.sources || []).length && a.sources.every((x) => ids.has(x));
    const open = live && i === parts.length - 1;
    return {
      id: `ch:${p.lines[0].segment_id}`, t_ms: p.t_ms, end_ms: end, open, n: i + 1,
      // the slide's own title wins (the lecturer's words); the AI names parts without a slide and writes every gist
      title: p.focus?.label || (ok ? a.title : rulesTitle(i, cards.filter((c) => c.t_ms >= p.t_ms && c.t_ms < end), best)),
      gist: ok && a.gist ? a.gist : clip(best.text, 160), gist_segment_id: ok ? a.sources[0] : best.segment_id,
      by: ok ? "ai" : "rules",
      cards: cards.filter((c) => c.t_ms >= (i === 0 ? -Infinity : p.t_ms) && c.t_ms < end).sort((x, y) => x.t_ms - y.t_ms),
    };
  });
  const count = (k) => cards.filter((c) => c.kind === k).length;
  return { chapters: chs, counts: { terms: count("term"), examples: count("example"), exam: count("exam") + cards.filter((c) => c.exam).length,
    questions: count("question") + count("lost") + count("asked"), open: cards.filter((c) => ["question", "lost"].includes(c.kind) && !c.answer).length, todo: count("todo"), drops: count("drop") } };
}

// A part's name without the AI: its first term, else "An example", else the line that best says it, short.
function rulesTitle(i, cards, best) {
  const t = cards.find((c) => c.kind === "term"); if (t) return t.title;
  if (cards.some((c) => c.kind === "example")) return "An example";
  const e = cards.find((c) => c.kind === "exam" && c.phrase); if (e) return cap(clip(e.phrase.replace(/^(so |again |the key is |the )+/i, ""), 44));
  if (cards.some((c) => c.kind === "todo") && i > 0) return "For next time";
  return i === 0 ? "Opening" : cap(clip(best.text.replace(/^(okay|ok|so|now|and)[,\s]+/i, "").replace(/[.:]$/, ""), 44));
}

/** The study sheet after class: the same board as plain text (Markdown), every line with its lecture minute. */
export function studySheet(board, { title = "Lecture", className = "" } = {}) {
  const out = [`# ${className ? className + " · " : ""}${title}`, ""];
  const ex = board.chapters.flatMap((c) => c.cards.filter((x) => x.kind === "exam" || x.exam));
  if (ex.length) { out.push("## Likely on the exam"); for (const e of ex) out.push(`- ${e.kind === "term" ? `${e.title}: ${e.quote}` : e.quote} (${fmt(e.t_ms)})`); out.push(""); }
  for (const c of board.chapters) {
    out.push(`## ${c.n}. ${c.title} (${fmt(c.t_ms)})`, c.gist, "");
    for (const x of c.cards) {
      if (x.kind === "term") out.push(`- **${x.title}** — ${x.quote} (${fmt(x.t_ms)})`);
      if (x.kind === "example") { out.push(`- Example: ${x.title} (${fmt(x.t_ms)})`); for (const f of x.facts) out.push(`  - ${f.text} (${fmt(f.t_ms)})`); }
      if (x.kind === "question" || x.kind === "lost") out.push(`- ${x.kind === "lost" ? `${x.count} people were lost at: “${x.quote}”` : `Question: ${x.text}`} → ${x.answer ? `explained at ${fmt(x.answer.t_ms)}: ${x.answer.text}` : "still open"}`);
      if (x.kind === "asked") out.push(`- The lecturer asked: ${x.quote}${x.answer ? ` → ${x.answer.text}` : ""}`);
      if (x.kind === "todo") for (const t of x.items) out.push(`- To do: ${t.text} (${fmt(t.t_ms)})`);
      if (x.kind === "drop") out.push(`- ${x.drop.kind === "slide" ? "Slide" : x.drop.kind === "link" ? "Link" : "Note"}: ${x.drop.title}${x.drop.url ? ` ${x.drop.url}` : ""} (${fmt(x.t_ms)})`);
    }
    out.push("");
  }
  return out.join("\n").trim() + "\n";
}
