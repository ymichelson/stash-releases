// Prepare, then reveal (classhub/DECISIONS.md J26). The impressive board pieces — a timeline, a two-column comparison,
// a share drawn as a bar, a loop drawn as a diagram, a definition, the numbers worth keeping — are PREPARED from the
// week's slides, not written live by a strong AI (that costs $3–5 a class). During class the on-device rules only
// decide WHEN each prepared piece appears (director.js), and add the live moments (moments.js).
//
// Slides arrive in one of four ways, all handled here:
//   (a) before class    the deck is shared (course files, a pinned PDF/PowerPoint) → every slide prepared ahead
//   (b) at the start    the deck arrives as class starts → prepared slide by slide in the background, nearest the
//                       slide the lecturer is on first, so the board stays ahead of the lecturer
//   (c) a photo         a classmate drops a photo of a slide (Live drops) → its words are read (OCR: the dropping Mac's
//                       Vision text, or this Mac's bridge `ocr`) and that one slide is prepared on the spot
//   (d) no slides       nothing to prepare: the board is the calm notes from the transcript + syllabus
//
// piecesOf(page) is pure (no DOM, no AI): every device prepares the same pieces from the same slides, $0. The AI is a
// hook (`polish`, off by default; the Mac's built-in AI could tidy a definition) and so is a cheap cloud pass
// (`cloud`, off; J22: Class Hub's AI stays on-device) — neither is needed for a good board.
import { words, terms, clip, cap, tidy, numbers, HE } from "./words.js";

const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
  "ינואר": 0, "פברואר": 1, "מרץ": 2, "אפריל": 3, "מאי": 4, "יוני": 5, "יולי": 6, "אוגוסט": 7, "ספטמבר": 8, "אוקטובר": 9, "נובמבר": 10, "דצמבר": 11 };
const MON_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MON_HE = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const BUL = /^[•▪●◦·\-–*►▸]\s*/;
const DATE_ITEM = /^(?:(\d{1,2})\s)?([A-Za-z]{3,9}|[א-ת]{3,8})?\s?((?:19|20)\d\d)\s*(?:[—–:-]|·)\s*(.{3,})$/;
const DEF = /^([^:•]{2,40}?):\s+(.{8,})$/;
const ARROW = /\s(?:→|->|⟶|←)\s/;
const GOT = /^(.{2,24}?)\s(got|gets|קיבלה|קיבל):\s*(.+)$/i;
const VS = /^(.{2,30}?)\s(?:vs\.?|versus|מול)\s(.+)$/i;

/** One slide's words → the board pieces it can become: [{ id, slide, kind, …, cues, need }]. */
export function piecesOf(page, n, { lang, deckTerms = null } = {}) {
  const raw = String(page ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  if (!raw.length) return [];
  const he = lang === "he" || HE.test(raw.join(" "));
  const title = raw[0].replace(BUL, ""), lines = raw.slice(1).map((l) => ({ bullet: BUL.test(l), text: l.replace(BUL, "").trim() }));
  const out = [], used = new Set();
  const add = (kind, data, cueText, o = {}) => { const id = `s${n}:${kind}${o.k != null ? ":" + o.k : ""}`; if (out.some((p) => p.id === id)) return;
    const cues = cueTerms(cueText, deckTerms); out.push({ id, slide: n, slideTitle: title, kind, ...data, cues, need: o.need ?? Math.min(2, cues.length || 1), prio: o.prio ?? 3, light: !!o.light }); };

  // the title slide carries nothing to prepare (the board's head already says it)
  if (n === 1 && lines.length <= 1 && words(raw.join(" ")).length < 14) return [];

  // dates → timeline dots (one each; said aloud → it appears)
  lines.forEach((l, i) => {
    const m = l.text.match(DATE_ITEM); if (!m || /\d\s?%/.test(l.text)) return;
    const mon = m[2] ? MON[m[2].toLowerCase().slice(0, 3)] ?? MON[m[2]] : undefined; if (m[2] && mon === undefined) return;
    const year = Number(m[3]), month = mon ?? -1, day = Number(m[1] || 0);
    const when = month >= 0 ? (he ? `${MON_HE[month]} ${year}` : `${MON_EN[month]}${day ? ` ${day},` : ""} ${year}`) : String(year);
    used.add(i); add("date", { when, label: clip(cap(m[4].replace(/^[—–:\s-]+/, "")), 60), year, month, day }, `${m[4]}`, { k: `${year}-${month}-${day}`, need: 1, light: true, prio: 2 });
  });
  // a date in the title ("The keynote · 9 Jan 2007")
  { const m = title.match(/(?:(\d{1,2})\s)?([A-Za-z]{3,9}|[א-ת]{3,8})\s((?:19|20)\d\d)\b/); const mon = m && (MON[m[2].toLowerCase().slice(0, 3)] ?? MON[m[2]]);
    if (m && mon !== undefined) { const year = Number(m[3]), day = Number(m[1] || 0), lab = title.replace(m[0], "").replace(/[·\s]+$/, "").trim();
      add("date", { when: he ? `${MON_HE[mon]} ${year}` : `${MON_EN[mon]}${day ? ` ${day},` : ""} ${year}`, label: lab, year, month: mon, day }, lab, { k: `${year}-${mon}-${day}`, need: 1, light: true, prio: 2 }); } }

  // "Nokia vs BlackBerry vs Google" + one line each "Nokia: … · …" → a table
  const vs = lines.findIndex((l) => VS.test(l.text));
  if (vs >= 0) {
    const names = lines[vs].text.split(/\s(?:vs\.?|versus|מול)\s/i).map((x) => x.trim());
    const rows = names.map((nm) => { const j = lines.findIndex((l) => l.text.startsWith(nm + ":")); if (j < 0) return null; used.add(j);
      const cells = lines[j].text.slice(nm.length + 1).split(/\s·\s/).map((x) => cap(x.trim())); return { name: nm, cells }; }).filter(Boolean);
    if (rows.length >= 2) { used.add(vs); add("table", { rows }, rows.map((r) => `${r.name} ${r.cells.join(" ")}`).join(" "), { prio: 3 }); }
  }

  // "Term: what it means" → a definition (the first one on the slide is the slide's main term)
  lines.forEach((l, i) => {
    if (used.has(i) || l.bullet) return; const m = l.text.match(DEF); if (!m || GOT.test(l.text) || words(m[1]).length > 4 || /\d/.test(m[1]) || /^(for next week|לשבוע הבא)/i.test(m[1])) return;
    used.add(i); add("term", { term: cap(m[1].trim()), def: clip(cap(m[2]), 200) }, `${m[1]} ${m[1]} ${m[2]}`, { k: terms(m[1]).join("-") || i, need: 1, prio: 3 });
  });

  // two sides: "Had …" / "Didn't have …" headers with bullets under each, or "Apple got: …" / "AT&T got: …"
  const heads = lines.map((l, i) => (!l.bullet && !used.has(i) && words(l.text).length <= 3 && lines[i + 1]?.bullet ? i : -1)).filter((i) => i >= 0);
  if (heads.length >= 2) {
    const cols = heads.slice(0, 2).map((h, k) => { const end = heads[k + 1] ?? lines.length, items = [];
      for (let j = h + 1; j < end && lines[j].bullet; j++) { items.push(lines[j].text); used.add(j); } used.add(h); return { h: lines[h].text, items }; });
    if (cols.every((c) => c.items.length)) add("compare", { cols }, cols.flatMap((c) => c.items).join(" "), { prio: 3 });
  }
  const got = lines.map((l, i) => ({ i, m: l.text.match(GOT) })).filter((x) => x.m);
  if (got.length >= 2) { got.forEach((x) => used.add(x.i));
    add("compare", { cols: got.slice(0, 2).map((x) => ({ h: `${x.m[1]} ${x.m[2]}`, items: x.m[3].split(/;\s*/).map(cap) })) }, got.map((x) => x.m[3]).join(" "), { k: "got", prio: 3 }); }
  // shares → a bar ("iPod ≈ 40% of Apple's revenue"), a split ("Developers 70% · Apple 30%")
  lines.forEach((l, i) => {
    if (used.has(i)) return;
    const ps = [...l.text.matchAll(/(\d{1,3})\s?%/g)].map((m) => Number(m[1]));
    if (ps.length >= 2 && Math.abs(ps[0] + ps[1] - 100) < 1) { used.add(i);
      const sides = l.text.split(/\s·\s|,\s/).map((x) => ({ label: x.replace(/[\d\s%]+$/, "").trim(), pct: Number((x.match(/(\d{1,3})\s?%/) || [])[1]) })).filter((x) => x.pct);
      add("split", { parts: sides.slice(0, 2) }, l.text, { k: i, prio: 2 }); return; }
    if (ps.length === 1) { const m = l.text.match(/^(?:\d{4}:\s*)?(.{2,30}?)\s*(?:≈|>|<|~|=)?\s*(\d{1,3})\s?%\s*(?:of\s|מה)?(.*)$/); if (!m) return; used.add(i);
      add("bar", { label: cap(m[1].replace(/[≈>~<=]\s*$/, "").trim()), pct: ps[0], more: /[>]/.test(l.text), of: cap(m[3].replace(/[()]/g, "").trim()), year: (l.text.match(/\b(?:19|20)\d\d\b/) || [])[0] || "" }, l.text, { k: i, prio: 2 }); }
  });

  // "A → B → C → A" → a flow (a loop when it comes back)
  lines.forEach((l, i) => {
    if (used.has(i) || !ARROW.test(` ${l.text} `)) return;
    const nodes = l.text.split(/\s*(?:→|->|⟶|←)\s*/).map((x) => x.trim()).filter(Boolean); if (nodes.length < 2) return;
    used.add(i); const loop = nodes.length > 2 && nodes[0] === nodes.at(-1);
    add("flow", { nodes: loop ? nodes.slice(0, -1) : nodes, loop }, l.text, { k: i, prio: 3, need: Math.min(3, loop ? nodes.length - 1 : nodes.length) });
  });

  // a formula ("PV = C / (1 + r)^t")
  lines.forEach((l, i) => { if (used.has(i) || !/[=]/.test(l.text) || !/[a-zA-Zא-ת]/.test(l.text) || words(l.text).length > 14) return; used.add(i);
    add("formula", { expr: l.text }, l.text, { k: i, prio: 3 }); });

  // a quote on the slide (“…”)
  lines.forEach((l, i) => { const m = l.text.match(/[“"]([^”"]{8,})[”"]/); if (!m || used.has(i)) return; used.add(i); add("quote", { quote: m[1], who: "" }, m[1], { k: i, need: 2 }); });

  // numbers worth keeping ("1 million iPhones in 74 days")
  lines.forEach((l, i) => { if (used.has(i)) return; const ns = numbers(l.text); if (!ns.some((x) => x.value >= 1e6 || /days|apps|downloads/.test(x.unit)) && !/\b\d+\s(?:million|billion)\b/i.test(l.text)) return;
    if (/\b(?:19|20)\d\d\b/.test(l.text) && DATE_ITEM.test(l.text)) return; used.add(i); add("number", { text: l.text }, l.text, { k: i, light: true, prio: 1 }); });

  // what's left: three or more short points → a list in chips; a single line under the title → the slide's takeaway
  const rest = lines.map((l, i) => ({ ...l, i })).filter((l) => !used.has(l.i) && !/^(for next week|לשבוע הבא)/i.test(l.text));
  const pts = rest.filter((l) => l.bullet && words(l.text).length <= 8);
  if (pts.length >= 3) { pts.forEach((l) => used.add(l.i)); add("list", { title, items: pts.map((l) => cap(l.text)) }, pts.map((l) => l.text).join(" "), { prio: 3 }); }
  const take = rest.find((l) => !l.bullet && !used.has(l.i) && words(l.text).length >= 2 && words(l.text).length <= 10 && !DEF.test(l.text));
  if (take) add("takeaway", { text: cap(take.text) }, `${take.text} ${title}`, { k: take.i, prio: 2, need: 2 });
  // homework on the slide
  const hw = lines.find((l) => /^(for next week|לשבוע הבא)/i.test(l.text)); if (hw) add("todo", { text: cap(hw.text.replace(/^(for next week|לשבוע הבא)[:\s]*/i, "")) }, hw.text, { prio: 4, need: 2 });
  return out;
}

/** The words that tell this piece is being talked about: its own terms, minus the ones on most slides ("apple", "iphone"). */
function cueTerms(text, deckTerms) {
  const ts = terms(text).filter((w) => w.length > 2 && !/^\d+$/.test(w));
  if (!deckTerms) return ts.slice(0, 12);
  return ts.filter((w) => (deckTerms.get(w) || 0) <= Math.max(2, deckTerms.size ? deckTerms.slides * 0.25 : 2)).slice(0, 12);
}
function deckStats(pages) {
  const m = new Map(); for (const p of pages) for (const w of new Set(terms(p))) m.set(w, (m.get(w) || 0) + 1);
  m.slides = pages.length; return m;
}
/** A whole deck, prepared at once (pure): [{ …piece, ready_ms }]. */
export function prepareDeck(pages, { lang, ready_ms = 0 } = {}) {
  const st = deckStats(pages);
  return pages.flatMap((p, i) => piecesOf(p, i + 1, { lang, deckTerms: st }).map((x) => ({ ...x, ready_ms })));
}

/** The background preparer: slides in (a deck, or one photo's words), pieces out — one slide per step, the slides nearest
 *  the lecturer first, so the board stays ahead of the lecture. `now()` = the lecture clock (ms).
 *  polish(piece, pageText) → Promise<piece>  optional (the Mac's built-in AI); cloud — reserved, off (J22). */
export function createPreparer({ now = () => 0, lang = "en", polish = null, cloud = null, onChange = () => {}, stepMs = 120, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  void cloud;   // a cheap cloud pass could plug in here later; Class Hub's AI stays on-device (J22), so it's never called
  const P = { pages: new Map(), queue: [], pieces: [], focus: 1, busy: false, deck: null, photos: [], stats: null, startedAt: null, doneAt: null };
  const state = () => ({ total: P.pages.size, done: P.pages.size - P.queue.length - (P.busy ? 1 : 0), pieces: P.pieces, deck: P.deck, photos: P.photos,
    preparing: P.queue.length > 0 || P.busy, startedAt: P.startedAt, doneAt: P.doneAt, ahead: Math.max(0, ...P.pieces.map((p) => p.slide)) - P.focus });
  async function run() {
    if (P.busy) return; P.busy = true;
    while (P.queue.length) {
      // nearest the slide the lecturer is on (and the next three) first, then the rest in order
      P.queue.sort((a, b) => rank(a) - rank(b));
      const job = P.queue.shift();
      let ps = piecesOf(job.text, job.n, { lang, deckTerms: P.stats });
      if (polish) { try { ps = await Promise.all(ps.map((p) => polish(p, job.text).catch(() => p))); } catch { /* the rules' pieces stand */ } }
      const at = now();
      P.pieces = [...P.pieces.filter((p) => p.slide !== job.n || p.source !== job.source), ...ps.map((p) => ({ ...p, source: job.source, drop: job.drop || null, ready_ms: at }))];
      if (!P.queue.length) P.doneAt = at;
      onChange(state());
      await wait(stepMs);
    }
    P.busy = false; onChange(state());
  }
  const rank = (j) => { const d = j.n - P.focus; return j.source === "photo" ? -100 : d >= 0 && d <= 3 ? d : d < 0 ? 50 - d : 10 + d; };
  return {
    /** (a)/(b): a deck's pages. */
    addDeck(pages, { name = "", at_ms = now() } = {}) {
      P.deck = { name, pages: pages.length, at_ms }; P.stats = deckStats(pages); P.startedAt ??= at_ms;
      pages.forEach((text, i) => { if (!P.pages.has(i + 1)) { P.pages.set(i + 1, text); P.queue.push({ n: i + 1, text, source: "deck" }); } });
      run(); return state();
    },
    /** (c): a photo of a slide (its words read by OCR) → which slide of the deck it is, or a new one. */
    addPhoto({ drop_id, text, who, t_ms = now(), img = null }) {
      if (P.photos.some((p) => p.drop_id === drop_id)) return state();
      const n = matchSlide(text, [...P.pages.entries()]) ?? 100 + P.photos.length + 1;
      P.photos.push({ drop_id, n, who, t_ms, img, text });
      if (!P.stats) P.stats = deckStats([text]);
      P.pages.set(n, P.pages.get(n) ?? text);
      P.queue.push({ n, text, source: "photo", drop: drop_id }); run(); return state();
    },
    focus(n) { if (Number.isFinite(n)) P.focus = n; },
    state,
  };
}
/** Which slide of the deck a photo shows (its words mostly on that slide), or null. */
export function matchSlide(text, pages) {
  const t = new Set(terms(text)); let best = null, score = 0;
  for (const [n, p] of pages) { const pt = terms(p); const k = pt.filter((w) => t.has(w)).length / Math.max(1, Math.min(t.size, pt.length)); if (k > score) { score = k; best = n; } }
  return score >= 0.6 ? best : null;
}
