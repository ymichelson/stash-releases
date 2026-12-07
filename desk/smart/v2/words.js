// Small word tools shared by the board v2 rules (moments.js, prepare.js, director.js). Pure, English + Hebrew.
import { words, terms } from "../builder.js";

export { words, terms };
export const HE = /[א-ת]/;
export const clip = (s, n) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); if (t.length <= n) return t;
  const c = t.slice(0, n - 1), sp = c.lastIndexOf(" "); return (sp > n * 0.55 ? c.slice(0, sp) : c).replace(/[\s,.;:—-]+$/, "") + "…"; };
export const cap = (s) => { const t = String(s ?? "").trim(); return /^[a-z][A-Z]/.test(t) ? t : t.charAt(0).toUpperCase() + t.slice(1); };   // "iPod" stays
export const tidy = (s) => cap(String(s ?? "").replace(/\s+/g, " ").replace(/^[\s,;:—-]+|[\s,;:—-]+$/g, "").replace(/^(?:and|so|but|then|well|okay|now|that|which)\s+/i, "")
  .replace(/^(?:ו?אז|ו?עכשיו|אבל|טוב)\s+/, ""));
const LEAD = /^(?:(?:okay|ok|so|and|now|alright|right|well|good|basically|then|but|um|uh|אז|ו?עכשיו|טוב|אוקיי|ו?בעצם|כן|אבל)[,\s]+)+/i;
export const lead = (s) => String(s ?? "").replace(LEAD, "");

// ── spoken numbers: "ninety-nine cents", "four hundred ninety-nine dollars", "one millionth", "forty percent" ───────
const ONES = { zero: 0, one: 1, a: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const BIG = { hundred: 100, thousand: 1e3, million: 1e6, millionth: 1e6, billion: 1e9, billionth: 1e9 };
const HE_NUM = { "אחד": 1, "אחת": 1, "שניים": 2, "שתיים": 2, "שני": 2, "שתי": 2, "שלושה": 3, "שלוש": 3, "ארבעה": 4, "ארבע": 4, "חמישה": 5, "חמש": 5, "שישה": 6, "שש": 6, "שבעה": 7,
  "שבע": 7, "שמונה": 8, "תשעה": 9, "תשע": 9, "עשרה": 10, "עשר": 10, "עשרים": 20, "שלושים": 30, "ארבעים": 40, "חמישים": 50, "שישים": 60, "שבעים": 70, "שמונים": 80, "תשעים": 90,
  "מאה": 100, "מאתיים": 200, "אלף": 1e3, "מיליון": 1e6, "מיליארד": 1e9 };
const NUMW = new RegExp(`\\b(?:${[...Object.keys(TENS), ...Object.keys(ONES).filter((w) => w !== "a"), ...Object.keys(BIG)].join("|")})(?:[- ](?:and[- ])?(?:${[...Object.keys(TENS), ...Object.keys(ONES).filter((w) => w !== "a"), ...Object.keys(BIG)].join("|")}))*\\b`, "gi");
/** "four hundred ninety-nine" → 499 · "ten million" → 1e7 · "one millionth" → 1e6 · null when it isn't a number. */
export function wordNumber(s) {
  const ws = String(s).toLowerCase().split(/[\s-]+/).filter((w) => w && w !== "and");
  let total = 0, cur = 0, any = false;
  for (const w of ws) {
    if (w in ONES) { cur += ONES[w]; any = true; } else if (w in TENS) { cur += TENS[w]; any = true; }
    else if (w === "hundred") { cur = (cur || 1) * 100; any = true; }
    else if (w in BIG) { total += (cur || 1) * BIG[w]; cur = 0; any = true; } else return null;
  }
  return any ? total + cur : null;
}
/** The numbers said in a sentence, digits or words: [{ value, text, unit, index }] (years 1900–2099 as digits are not "numbers"). */
export function numbers(s) {
  const t = String(s ?? ""), out = [];
  for (const m of t.matchAll(/\$?\d[\d,]*(?:\.\d+)?\s*(?:%|percent)?/g)) {
    const raw = m[0].trim().replace(/,$/, ""), v = Number(raw.replace(/[$,%\s]|percent/g, "")); if (!Number.isFinite(v)) continue;
    if (/^(19|20)\d\d$/.test(raw)) continue;
    out.push({ value: v, text: m[0].trim(), index: m.index, unit: unitAfter(t, m.index + m[0].length, m[0]) });
  }
  for (const m of t.matchAll(NUMW)) {
    if (/^(a|one)$/i.test(m[0]) && !/^\s*(hundred|thousand|million|billion|percent|millionth)/i.test(t.slice(m.index + m[0].length))) continue;   // "one device", "a phone"
    const v = wordNumber(m[0]); if (v == null) continue;
    out.push({ value: v, text: m[0], index: m.index, unit: unitAfter(t, m.index + m[0].length, m[0]) });
  }
  for (const m of t.matchAll(/(?:^|\s)(?:ב-?)?((?:[א-ת]+\s(?:ו)?)?(?:עשרים|שלושים|ארבעים|חמישים|שישים|שבעים|שמונים|תשעים|מאה|מאתיים|אלף|מיליון|מיליארד|שלושה|ארבעה|חמישה|עשרה)(?:\s(?:ו)?[א-ת]+)?)\s(אחוז|דולר|סנט|יום|ימים|אפליקציות|הורדות)/g)) {
    const v = m[1].split(/\s+/).map((w) => w.replace(/^ו/, "")).reduce((a, w) => a + (HE_NUM[w] || 0), 0); if (v) out.push({ value: v, text: m[1], index: m.index, unit: m[2] === "אחוז" ? "%" : m[2] });
  }
  return out.sort((a, b) => a.index - b.index);
}
function unitAfter(t, i, raw) {
  if (/%|percent/.test(raw)) return "%";
  const m = t.slice(i).match(/^\s*(percent|%|dollars?|cents?|days?|weeks?|years?|gigabytes?|megapixel|inch|apps|downloads|people|users|iphones?|phones|units|times|million|billion)\b/i);
  return m ? m[1].toLowerCase().replace(/^%$/, "%").replace(/^percent$/, "%") : "";
}
export const hasNumbers = (s, n = 2) => numbers(s).length >= n;

/** Overlap of two term lists (stems), 0…1 of the smaller. */
export function overlap(a, b) {
  const A = new Set(a), B = new Set(b); if (!A.size || !B.size) return 0;
  let n = 0; for (const x of A) if (B.has(x)) n++;
  return n / Math.min(A.size, B.size);
}
export const shared = (a, b) => { const B = new Set(b); return [...new Set(a)].filter((x) => B.has(x)); };
