// Reading class text for the exam guide, in English and Hebrew: lines, boilerplate (slide footers, page numbers),
// headings, the words that matter, exam hints. Rules only — no language model — so a guide is the same on every
// device, in every test, and on the server. Pure functions, no dependencies (runs in Node, browsers and Deno).
//
// The name and duplicate rules mirror the live hub's (site/hub/core.js SmartNames / SmartSearch / SharedOCR, the same
// as StashCore on the Mac), copied here so the guide module stands alone.

// ——— Names: what an item is ("Lecture 5.pdf", "תרגול 3", "HW1 Solutions", "Exam 2025 Moed A") ———

const stripExt = (name) => String(name ?? '').replace(/\.[A-Za-z0-9]{1,5}$/, '');
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
const wordPattern = (w) => '(?:^|[^\\p{L}])' + (/^[א-ת]/.test(w) ? '[והבלמשכ]{0,2}' : '') + esc(w);

export const Names = Object.freeze({
  /** "Lecture 5.pdf" → {kind: 'lecture', number: 5} · "HW4" → homework 4 · "סיכום" → summary · else kind null. */
  parse(name) {
    const t = ' ' + stripExt(name).toLowerCase().replace(/[_-]/g, ' ') + ' ';
    const numbered = [['tutorial', ['tutorial', 'tut', 'recitation', 'rec', 'exercise class', 'lab', 'תרגול', 'מעבדה']],
                      ['lecture', ['lecture', 'lec', 'הרצאה', 'שיעור']],
                      ['homework', ['homework', 'hw', 'assignment', 'exercise', 'ex', 'problem set', 'pset', 'ps', 'תרגיל', 'מטלה', 'ש"ב', 'שיעורי בית']],
                      ['exam', ['exam', 'quiz', 'midterm', 'מבחן', 'בוחן']]];
    let best = null;
    for (const [kind, words] of numbered) for (const w of words) {
      const m = new RegExp(wordPattern(w) + '\\s*[#.]?\\s*0*(\\d{1,2})(?!\\d)', 'u').exec(t);
      if (m && (!best || m.index < best.at || (m.index === best.at && w.length > best.length))) best = { at: m.index, length: w.length, kind, n: +m[1] };
    }
    if (best) return { kind: best.kind, number: best.n };
    const has = (words) => words.some((w) => new RegExp(wordPattern(w) + '(?:[^\\p{L}]|$)', 'u').test(t));
    if (has(['exam', 'midterm', 'final exam', 'finals', 'quiz', 'moed', 'מבחן', 'בוחן', 'מועד'])) return { kind: 'exam', number: null };
    if (has(['tutorial', 'recitation', 'תרגול'])) return { kind: 'tutorial', number: null };
    if (has(['lecture', 'slides', 'הרצאה', 'מצגת'])) return { kind: 'lecture', number: null };
    if (has(['homework', 'assignment', 'exercise', 'hw', 'תרגיל', 'מטלה'])) return { kind: 'homework', number: null };
    if (has(['summary', 'notes', 'cheat sheet', 'formula sheet', 'סיכום', 'דף נוסחאות'])) return { kind: 'summary', number: null };
    return { kind: null, number: null };
  },
  isSolution(name) {
    const t = ' ' + stripExt(name).toLowerCase().replace(/[_-]/g, ' ') + ' ';
    return ['solution', 'solutions', 'answers', 'answer key', 'sol', 'פתרון', 'פתרונות', 'תשובות']
      .some((w) => new RegExp(wordPattern(w) + '(?:[^\\p{L}]|$)', 'u').test(t));
  },
  generic: [/^IMG[_-]?\d+/i, /^PXL_\d{8}/i, /^DSC[_N]?\d+/i, /^DCIM/i, /^Photo[ _-]?\d/i, /^image\d*$/i, /^Screen ?shot/i, /^Screenshot/i,
            /^צילום מסך/, /^WhatsApp (Image|Video|Document)/i, /^IMG-\d{8}-WA/i, /^Scan[ _-]?\d*/i, /^CamScanner/i, /^\d{8}[_ ]\d{6}/],
  /** A name a camera, phone, screenshot tool or scanner made up — says nothing about what's in it. */
  isGeneric(name) { const t = stripExt(name).trim(); return !t || this.generic.some((r) => r.test(t)); },
  /** "Lecture_05_Shortest-paths.pdf" → "Lecture 05 Shortest-paths": the extension and underscores go; hyphens stay
      (a guide keeps "Bellman-Ford" and "NP-Completeness" whole, unlike the hub's card titles). */
  tidy(name) {
    const t = stripExt(name).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
    return t || String(name ?? '');
  },
});

// ——— Normalizing and words ———

const FINALS = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
/** Lower case, no accents or Hebrew vowel marks, Hebrew final letters as their regular form (= SmartSearch.normalize). */
export function normalize(s) {
  return String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-֑ͯ-ׇ]/g, '').normalize('NFC')
    .replace(/[ךםןףץ]/g, (c) => FINALS[c]);
}

const isHebrewWord = (w) => /^[א-ת]/.test(w);

/** One form per word, so "בהרצאה", "והרצאה" and "הרצאה" match: Hebrew one-letter prefixes off while 4+ letters remain
    (the hub's SmartSearch.stripPrefix rule — consistent rather than grammatical); English plural "s" off. */
export function stem(w) {
  if (isHebrewWord(w)) {
    // Index loop (no re-slicing per letter): a 20,000-letter "word" must stay linear.
    let i = 0;
    while (w.length - i >= 4 && 'והבלמשכ'.includes(w[i])) i++;
    return w.slice(i);
  }
  if (w.length > 4 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

export const STOP = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'of', 'to', 'in', 'on', 'at', 'by', 'for', 'with', 'from',
  'as', 'is', 'are', 'was', 'were', 'be', 'been', 'it', 'its', 'this', 'that', 'these', 'those', 'there', 'we', 'you',
  'he', 'she', 'they', 'my', 'our', 'your', 'me', 'us', 'not', 'no', 'yes', 'all', 'any', 'some', 'can', 'will',
  'would', 'should', 'could', 'may', 'must', 'do', 'does', 'did', 'has', 'have', 'had', 'so', 'than', 'too', 'very',
  'just', 'only', 'also', 'into', 'out', 'up', 'down', 'over', 'under', 'about', 'after', 'before', 'what', 'which',
  'who', 'when', 'where', 'why', 'how', 'one', 'two', 'use', 'used', 'using', 'see', 'get', 'got', 'every', 'each',
  'such', 'same', 'other', 'below', 'above', 'here', 'lol', 'pt', 'pts', 'eg', 'ie', 'vs', 'lecture', 'lec',
  'tutorial', 'tut', 'slide', 'slides', 'week', 'homework', 'hw', 'ex', 'exercise', 'pdf', 'questions', 'question',
  'example', 'note', 'notes', 'class', 'course', 'page', 'said', 'lecturer', 'instead', 'worked', 'work', 'for',
  'של', 'את', 'על', 'עם', 'זה', 'זו', 'זאת', 'אם', 'לא', 'כל', 'גם', 'או', 'יש', 'אין', 'הוא', 'היא', 'הם', 'הן',
  'אני', 'אתה', 'אנחנו', 'מה', 'כי', 'רק', 'עוד', 'אחרי', 'לפני', 'לפי', 'בין', 'כמו', 'אבל', 'אז', 'כך', 'שלי',
  'שלו', 'שלה', 'שלנו', 'יהיה', 'היה', 'הייתה', 'היו', 'להיות', 'אחד', 'אחת', 'שני', 'כאן', 'פה', 'מאוד', 'הרצאה',
  'תרגול', 'תרגיל', 'שבוע', 'שקף', 'מצגת', 'שאלה', 'שאלות', 'דוגמה', 'דוגמא', 'המרצה', 'אמר', 'אמרה', 'שצריך', 'צריך',
  'לדעת', 'עדיין', 'אחרי',
].map(normalize));

/** The words that carry meaning in a line, normalized and stemmed, stop words gone. */
export function terms(line) {
  const out = [];
  for (const w of normalize(line).split(/[^\p{L}\p{N}]+/u)) {
    if (w.length < 2 || w.length > 40 || STOP.has(w)) continue;          // no real term is longer than 40 letters
    const s = stem(w);
    if ([...s].length < 2 || STOP.has(s)) continue;
    out.push(s);
  }
  return out;
}

/** Most of their meaningful words shared (Jaccard on word sets). */
export function similarity(a, b) {
  if (!a.size || !b.size) return 0;
  let both = 0;
  for (const x of a) if (b.has(x)) both++;
  return both / (a.size + b.size - both);
}

// ——— Lines ———

export const PERSONAL = [
  /(?:\+?972[\s.-]?|\b0)(?:[2-9]|5\d)[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b/,  // Israeli phones (052-555-1234, 052 123 45 67, 054.123.4567)
  /\(\d{3}\)\s?\d{3}[\s.-]\d{4}\b/,                                          // US style (617) 555-0134
  /[A-Za-z0-9._%+-]{1,64}\s?[([]at[)\]]\s?[A-Za-z0-9.-]{1,255}\.[A-Za-z]{2,}/i,     // dana(at)gmail.com
  /\+\d{1,3}[\s-]?\(?\d{2,4}\)?[\s-]?\d{3,4}[\s-]?\d{3,4}\b/,                 // international phone numbers
  /(?<!\d)\d{9}(?!\d)/, /(?<!\d)\d{3}[-\s]\d{3}[-\s]\d{3}(?!\d)/,              // ID numbers
  /(?:student|ת\.?ז|תעודת זהות|מספר סטודנט|id)\s*(?:no\.?|number|#|:)?\s*\d{5,}/i,
  /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,255}\.[A-Za-z]{2,}/,                 // e-mail addresses (bounded: a long line
                                                                                // without "@" must not take quadratic time)
];
/** Secrets never belong in a guide (the hub refuses to share them; a guide re-checks in case an old row has one). */
const SECRET = /(?:sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|xox[abp]-[A-Za-z0-9-]{10,}|\b(?:password|passwd|סיסמה)\s*[:=]\s*\S+)/i;

export const looksPersonal = (line) => PERSONAL.some((r) => r.test(line));

/** Invisible controls that could hide or reorder text (bidi overrides/isolates, NUL and other C0 controls) are removed;
    the ordinary right-to-left/left-to-right marks stay (Hebrew text needs them). */
export const stripControls = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '');

/** Bullet marks off, spaces collapsed. Numbering ("1.", "(a)") stays: on an exam it is the question number. */
export function tidyLine(line) {
  return stripControls(line).replace(/\s+/g, ' ').trim().replace(/^[-•*–·▪◦]\s+/, '');
}

/** A title or name with any phone number, e-mail, ID number or secret blanked out ("…"): titles are shown as typed,
    but a guide may be printed and passed around, so it never repeats those. */
export function scrub(s) {
  let t = stripControls(s);
  for (const r of [...PERSONAL, SECRET]) t = t.replace(new RegExp(r.source, r.flags.includes('g') ? r.flags : r.flags + 'g'), '…');
  return t.replace(/\s+/g, ' ').trim();
}

/** An item's usable lines: no personal details, no secrets (the whole text is dropped then), no blanks. */
export function lines(text) {
  return marked(text).map((x) => x.line);
}

/** The same, each with whether it was written as a bullet ("- …", "• …"): a bullet is never a heading. */
export function marked(text) {
  if (!text || typeof text !== 'string') return [];
  if (SECRET.test(text)) return [];
  return text.split(/\r?\n/).filter((l) => !looksPersonal(l))
    .map((l) => ({ line: tidyLine(l), bullet: /^\s*[-•*–·▪◦]\s+/.test(stripControls(l)) })).filter((x) => x.line);
}

/** Labels that say nothing about the content ("Summary:", "סיכום:", "Tips:"): never used as a heading. */
const EMPTY_LABELS = new Set(['summary', 'short summary', 'notes', 'my notes', 'tips', 'tip', 'tldr', 'tl;dr', 'recap',
  'סיכום', 'סיכום קצר', 'סיכום שלי', 'הערות', 'טיפים', 'טיפ', 'בקצרה'].map(normalize));
export const isEmptyLabel = (line) => EMPTY_LABELS.has(normalize(line).replace(/[\s:.\-–]+$/u, '').trim());

/** Letters only, lower case: the key two lines share when one is the other plus a page number. */
export function boilerKey(line) {
  return normalize(line).replace(/[^\p{L}]/gu, '');
}

const NOISE = new Set(['questions', 'any questions', 'thank you', 'thanks', 'the end', 'end', 'agenda', 'outline', 'today',
  'שאלות', 'יש שאלות', 'תודה', 'תודה רבה', 'סוף', 'על מה נדבר היום', 'היום'].map(normalize));

/** Never study material: page numbers, "Questions?", "Thank you", copyright lines. */
export function isNoise(line) {
  if ([...boilerKey(line)].length < 2) return true;
  const n = normalize(line).replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '');
  if (NOISE.has(n)) return true;
  if (/^(page|slide|עמוד|שקף)\s*\d+(\s*(of|\/|מתוך)\s*\d+)?$/u.test(n)) return true;
  if (/^(©|copyright|all rights reserved|כל הזכויות שמורות)/u.test(n)) return true;
  return false;
}

/** "Lecture 2: Shortest Paths" / "תרגול 3 - עץ פורש מינימלי" → the topic ("Shortest Paths"); "" for "Lecture 2"
    alone; null when the line isn't a lesson title. */
export function deckTitleTopic(line) {
  const re = /^(?:lecture|lec|tutorial|recitation|tut|class|week|homework|hw|exercise|problem set|הרצאה|תרגול|שיעור|שבוע|תרגיל|מטלה)\s*#?\s*\d{1,2}\s*(?:[:\-–—.·|]\s*(.*))?$/iu;
  const m = re.exec(String(line).trim());
  if (!m) return null;
  return (m[1] ?? '').trim();
}

/** Names what follows: short, no sentence ending, not a formula or a numbered question. */
export function looksLikeHeading(line) {
  const words = line.split(' ').filter(Boolean);
  if (!words.length || words.length > 6 || [...line].length > 48) return false;
  if (!/\p{L}/u.test(line)) return false;
  if (/[.!?,;]$/.test(line)) return false;
  if (/[=≤≥<>→←+]|\bO\(|\d\s*%/.test(line)) return false;
  if (/^\(?\d{1,2}[.)]/.test(line)) return false;
  if (/^https?:\/\//i.test(line)) return false;
  return true;
}

/** A numbered exam question: "1. (25 pts) Prove…", "Q3", "שאלה 2: …". */
export const isQuestionLine = (line) => /^(?:\(?\d{1,2}[.)]|q\d{1,2}\b|question\s*\d{1,2}|שאלה\s*\d{1,2})/iu.test(line);

const EXAM = '(?:exams?|midterms?|finals|final exams?|quiz(?:zes)?|moed)';
// Hebrew patterns are written in normalize()'s form: final letters as regular ones (מבחן → מבחנ).
const HE_EXAM = '(?:^|[^\\p{L}])[והבלמשכ]{0,2}(?:מבחנ|בחינה|בוחנ|מועד)';
/** "will be on the exam", "on the final", "יהיה במבחן", "במבחן…": a line that says something IS on the exam. */
const STRONG = new RegExp(`\\b(?:on|in|for)\\s+(?:the\\s+)?(?:${EXAM}|final|test)\\b|(?:^|[^\\p{L}])(?:יהיה|יופיע|יש)\\s+(?:ב)?(?:מבחנ|בחינה)|(?:^|[^\\p{L}])במבחנ`, 'u');

/**
 * What a line says about the exam. "Master theorem is NOT in the exam" / "לא יהיה: …" → 'not_on_exam';
 * "will be on the exam" / "במבחן של שנה שעברה…" → 'on_exam'; else null.
 * `strict` (lecture slides, homework): only clear phrases count ("on the exam", "יהיה במבחן") — a slide that says
 * "70% final exam" is about grading, not about what to study. Notes and photos (what classmates wrote) use any mention.
 */
export function examFlag(line, { strict = false } = {}) {
  const n = normalize(line);
  const mentions = new RegExp(`\\b${EXAM}\\b`, 'u').test(n) || new RegExp(HE_EXAM, 'u').test(n) || STRONG.test(n);
  const heNot = /(?:^|[^\p{L}])(?:לא יהיה|לא יופיע|לא נכלל|לא בחומר|לא במבחנ)/u.test(n);
  if (!mentions && !heNot) return null;
  const saysNot = heNot || new RegExp(`\\b(?:not|isn'?t|won'?t|never|no)\\b[^.]{0,30}(?:\\b${EXAM}\\b|\\b(?:on|in) the (?:final|test)\\b)`, 'u').test(n);
  if (saysNot) return 'not_on_exam';
  if (strict && !STRONG.test(n)) return null;
  return 'on_exam';
}

/** The web links in a line (http/https only; anything else is never a link in a guide). */
export function linksIn(line) {
  const out = [];
  for (const w of String(line).split(/\s+/)) {
    const u = safeWebUrl(w.replace(/^[(<"']+|[)>,.;"']+$/g, ''));
    if (u) out.push(u);
  }
  return out;
}

/** http(s) with a host, else null (the hub's HubLinks.web rule). */
export function safeWebUrl(s) {
  if (!s) return null;
  try {
    const u = new URL(String(s).trim());
    if ((u.protocol !== 'https:' && u.protocol !== 'http:') || !u.hostname) return null;
    return u.href;
  } catch { return null; }
}

/** The same page however it was copied: no scheme, no www., no trailing slash, no tracking (= LinkKey). */
export function linkKey(s) {
  try {
    const u = new URL(String(s).trim());
    for (const k of [...u.searchParams.keys()]) if (/^utm_/i.test(k) || ['fbclid', 'gclid', 'si'].includes(k.toLowerCase())) u.searchParams.delete(k);
    const q = u.searchParams.toString();
    return u.hostname.toLowerCase().replace(/^www\./, '') + u.pathname.replace(/\/+$/, '') + (q ? '?' + q : '');
  } catch { return String(s).toLowerCase(); }
}

/** The share of Hebrew among the letters of a text (0…1). */
export function hebrewShare(text) {
  let he = 0, all = 0;
  for (const ch of String(text ?? '')) {
    if (!/\p{L}/u.test(ch)) continue;
    all++;
    if (/[֐-׿]/.test(ch)) he++;
  }
  return all ? he / all : 0;
}
