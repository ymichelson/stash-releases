// The board in many forms (classhub/DECISIONS.md J24: "not only cards — the form fits what was said").
// Pure rules on top of builder.js's board, the same on every device (no AI, no server). They add:
//   board.timeline   the dates the lecturer named, in date order → a timeline across the top of the board (≥ 3 dates)
//   ch.notes         a part's key lines the cards don't already show → a block of notes written under the part
//   board.links      a classmate's drop ↔ the term it is about → an arrow drawn between them
//   board.echoes     a classmate's note that repeats a card already on the board → folded into that card ("Lior noted this too")
// and formOf(card): which shape each kind takes on the paper (a definition, a marked quote, a list, a circled moment…).
import { sentences, terms, words } from "./builder.js";

const MONTHS_EN = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTHS_HE = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const MON = `(${MONTHS_EN.map((m) => m[0].toUpperCase() + m.slice(1)).join("|")}|${MONTHS_HE.map((m) => "ב?" + m).join("|")})`;
// "On January 9, 2007" · "in March 2008" · "July 2008" · "in 2006" · "בינואר 2007" (a year alone must look like a year: 1900–2099)
// (Hebrew writes the day first: "ב-29 ביוני 2007". "before 2007" / "after 2007" is not an event, so it isn't a date here.)
const DATE = new RegExp(`(?<!\\b(?:before|after|until|since|by)\\s)(?<!(?:לפני|אחרי|עד|מאז)\\s)(?:\\b(?:on|in|from)\\s+)?(?:(?:ב-?)?(\\d{1,2})\\s+(?=ב?(?:${MONTHS_HE.join("|")})))?(?:${MON}\\s+(?:(\\d{1,2})(?:st|nd|rd|th)?,?\\s+)?)?((?:19|20)\\d{2})\\b(?!\\s*(?:%|percent|dollars|people|users|apps|units|km|kg))`, "gi");

const clip = (s, n) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); if (t.length <= n) return t;
  const c = t.slice(0, n - 1), sp = c.lastIndexOf(" "); return (sp > n * 0.5 ? c.slice(0, sp) : c).replace(/[\s,.;:—-]+$/, "") + "…"; };
const monthIndex = (m) => { if (!m) return -1; const x = m.toLowerCase().replace(/^ב/, ""); const i = MONTHS_EN.indexOf(x); return i >= 0 ? i : MONTHS_HE.indexOf(x); };

/** The dates the lecturer named → [{ t_ms, segment_id, year, month, day, when, label }] in date order (one per date). */
export function timeline(lines, { lang = "en", min = 3 } = {}) {
  const out = [], seen = new Set();
  for (const s of sentences(lines)) {
    const text = s.text; DATE.lastIndex = 0; let m;
    while ((m = DATE.exec(text))) {
      const year = Number(m[4]), month = monthIndex(m[2]), day = Number(m[1] || m[3] || 0);
      const key = `${year}-${month}-${day}`; if (seen.has(key)) continue;
      // what happened: the clause around the date, without the date itself
      const before = text.slice(0, m.index).split(/[.;:!?]|,\s(?=and\b|but\b|so\b)/).pop(), after = text.slice(m.index + m[0].length);
      const useBefore = before.trim().split(/\s+/).length >= 4 && !/(?:19|20)\d{2}/.test(before);   // another date before it: its own clause is after
      let what = (useBefore ? before : after.split(/[.;!?]|,\s(?=and\b|ו)/)[0]).replace(/^[\s,—-]+/, "").replace(/^(and|then|so|but|that|when|which)\s+/i, "");
      what = what.replace(/^(?:ו?ב?)?(?:שנת)\s*/, "").replace(/(?:\s+(?:in|on|at|from|of|ב-?|ב))+\s*$/i, "").replace(/[\s,—-]+$/, "");
      if (words(what).length < 2) continue;
      seen.add(key);
      const when = month >= 0 ? (lang === "he" ? `${MONTHS_HE[month]} ${year}` : `${MONTHS_EN[month][0].toUpperCase()}${MONTHS_EN[month].slice(1, 3)}${day ? ` ${day},` : ""} ${year}`) : String(year);
      out.push({ t_ms: s.t_ms, segment_id: s.segment_id, year, month, day, when, label: clip(what[0].toUpperCase() + what.slice(1), 64) });
    }
  }
  // a bare year is dropped when the same year has a real date (that's the event)
  const dated = new Set(out.filter((x) => x.month >= 0).map((x) => x.year));
  out.splice(0, out.length, ...out.filter((x) => x.month >= 0 || !dated.has(x.year)));
  out.sort((a, b) => a.year - b.year || a.month - b.month || a.day - b.day || a.t_ms - b.t_ms);
  return out.length >= min ? (min > 1 ? out.slice(0, 8) : out) : [];
}

// a line worth a note: says why or how, has a number, names a term, or the lecturer flags it; not filler
const WHY = /\b(because|so that|which means|that means|the point is|in other words|the reason|that's why|the key|important|remember|the idea|instead of|compared to|versus|while)\b|כי |לכן|כלומר|הנקודה|חשוב|תזכרו|במקום/i;
const NUM = /\d|percent|אחוז/i;
const FILLER = /^(?:(?:so|okay|ok|well|now|alright|right|and|um|uh|you know|כן|אז|טוב|אוקיי)[,.\s]+)+/i;

/** A part's key lines that no card already shows → up to `max` notes [{ t_ms, segment_id, text }] in lecture order. */
export function partNotes(ch, sents, { max = 4, used = new Set(), termWords = new Set() } = {}) {
  const mine = sents.filter((s) => s.t_ms >= (ch.t_ms ?? 0) && s.t_ms < (ch.end_ms ?? Infinity) && !used.has(s.segment_id));
  const scored = mine.map((s) => { const w = words(s.text).length, ts = terms(s.text);
    let k = 0; if (w >= 8 && w <= 40) k += 1; if (WHY.test(s.text)) k += 2; if (NUM.test(s.text)) k += 1; if (ts.some((t) => termWords.has(t))) k += 1;
    if (/\?\s*$/.test(s.text) || w < 6) k -= 3; if (/^(?:so,?\s+)?(?:let'?s|let us|בואו|בוא)\b/i.test(s.text.replace(FILLER, ""))) k -= 5; return { s, k }; }).filter((x) => x.k >= 2);
  return scored.sort((a, b) => b.k - a.k || a.s.t_ms - b.s.t_ms).slice(0, max).sort((a, b) => a.s.t_ms - b.s.t_ms)
    .map(({ s }) => { const t = s.text.replace(FILLER, ""); return { t_ms: s.t_ms, segment_id: s.segment_id, text: clip(t[0].toUpperCase() + t.slice(1), 200) }; });
}

const dropText = (d) => String(d.title || "").replace(/\s+[—–-]\s+wikipedia$/i, "").replace(/^https?:\/\/\S+/, "");

/** A drop ↔ the term card it is about (a shared word of the term's name, not filler) → [{ from, to, word }], ≤ 6. */
export function dropLinks(chapters) {
  const cards = chapters.flatMap((c) => c.cards), termCards = cards.filter((c) => c.kind === "term");
  const out = [];
  for (const d of cards.filter((c) => c.kind === "drop" && c.drop.kind !== "note")) {
    const dw = new Set(terms(dropText(d.drop)));
    const hit = termCards.map((t) => ({ t, w: terms(t.term || t.title).filter((x) => dw.has(x)) })).filter((x) => x.w.length)
      .sort((a, b) => b.w.length - a.w.length || Math.abs(a.t.t_ms - d.t_ms) - Math.abs(b.t.t_ms - d.t_ms))[0];
    if (hit) out.push({ from: d.id, to: hit.t.id, word: hit.w[0] });
  }
  return out.slice(0, 6);
}

/** A classmate's note that says what a card already says (≥ 60 % of its words) → { dropCardId: { to, who } }. */
export function echoes(chapters) {
  const cards = chapters.flatMap((c) => c.cards), out = {};
  for (const d of cards.filter((c) => c.kind === "drop" && c.drop.kind === "note")) {
    const dw = terms(d.drop.title); if (dw.length < 4) continue;
    const best = cards.filter((c) => ["exam", "term", "example"].includes(c.kind)).map((c) => { const cw = new Set(terms(c.quote || c.title));
      return { c, f: dw.filter((w) => cw.has(w)).length / dw.length }; }).sort((a, b) => b.f - a.f)[0];
    if (best && best.f >= 0.6) out[d.id] = { to: best.c.id, who: d.drop.who };
  }
  return out;
}

/** The shape a card takes on the paper. Cards are one form among many (J24). */
export function formOf(c) {
  return { term: "def", exam: "quote", example: "list", lost: "circle", question: "bubble", asked: "bubble", todo: "check", drop: c.drop?.kind === "slide" ? "slide" : "card" }[c.kind] || "card";
}

/** Everything above, added onto a built board (buildBoard or contextBoard). */
export function enrich(board, lines, { lang = "en" } = {}) {
  const sents = sentences(lines);
  const all = board.chapters.flatMap((c) => c.cards);
  const used = new Set(all.flatMap((c) => [c.segment_id, ...(c.facts || []).map((f) => f.segment_id), c.answer?.segment_id]).filter(Boolean));
  for (const ch of board.chapters) used.add(ch.gist_segment_id);
  const termWords = new Set(all.filter((c) => c.kind === "term").flatMap((c) => terms(c.term || c.title)));
  for (const ch of board.chapters) ch.notes = ch.open ? [] : partNotes(ch, sents, { used, termWords });
  board.timeline = timeline(lines, { lang });
  board.echoes = echoes(board.chapters);
  board.links = dropLinks(board.chapters).filter((l) => !board.echoes[l.from]);
  return board;
}
