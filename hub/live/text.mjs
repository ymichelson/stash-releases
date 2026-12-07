// Small text helpers for the live class: words (shared with the exam guide, so English and Hebrew match the same way
// everywhere), timestamps, direction, and the safety checks applied to anything an AI writes.
import { terms, normalize, looksPersonal, stripControls, safeWebUrl } from '../guide/text.mjs';

export { terms, normalize, looksPersonal, stripControls };

/** 'he' when the text is mostly Hebrew letters, else 'en'. */
export function detectLang(text) {
  const s = String(text ?? '');
  const he = (s.match(/[א-ת]/g) || []).length;
  const en = (s.match(/[A-Za-z]/g) || []).length;
  return he > 0 && he >= en ? 'he' : 'en';
}

/** 18:42 · 1:02:03 — lecture time from milliseconds (what a recap timestamp shows). */
export function fmtTime(ms) {
  const t = Math.max(0, Math.floor(Number(ms) / 1000) || 0);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

// Unicode isolates: a timestamp or an English name inside a Hebrew sentence keeps its own direction.
const LRI = String.fromCharCode(0x2066), FSI = String.fromCharCode(0x2068), PDI = String.fromCharCode(0x2069);
/** In Hebrew text, wrap a left-to-right run (a time, a number) so it doesn't flip; English text: unchanged. */
export const ltr = (s, lang) => (lang === 'he' ? LRI + s + PDI : s);
/** A name or quote of unknown direction inside our sentence. */
export const iso = (s, lang) => (lang === 'he' ? FSI + s + PDI : s);

/** Cut to n characters on a word boundary, with an ellipsis. */
export function clip(s, n) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  if ([...t].length <= n) return t;
  const cut = [...t].slice(0, n - 1).join('');
  const sp = cut.lastIndexOf(' ');
  return (sp > n * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,.;:]+$/, '') + '…';
}

/** Lines that flag "this matters": the lecturer says so. English and Hebrew. Score 0..3. */
const CUES = [
  [3, /\b(this (?:will|is going to) be on the exam|on the exam|for the exam|exam question)\b/i],
  [3, /(יהיה במבחן|למבחן|שאלת מבחן|במבחן)/],
  [2, /\b(important|the key (?:is|idea|point)|key (?:idea|point|takeaway)|remember|pay attention|crucial|the main (?:idea|point)|bottom line|in summary|to summari[sz]e)\b/i],
  [2, /(חשוב|שימו לב|תזכרו|זכרו|הנקודה המרכזית|הרעיון המרכזי|העיקר|בשורה התחתונה|לסיכום|המפתח)/],
  [1, /\b(for example|let'?s look at|here(?:'s| is) an example|the result|results|definition|we define|formula)\b/i],
  [1, /(לדוגמה|לדוגמא|נסתכל על|הנה דוגמה|התוצאה|תוצאות|הגדרה|נגדיר|נוסחה)/],
];
export function cueScore(text) {
  let s = 0;
  for (const [w, r] of CUES) if (r.test(text)) s = Math.max(s, w);
  return s;
}

/**
 * Checks text an AI wrote before anyone sees it. { ok, text } or { ok: false, reason }.
 * Plain text, not too long, no markup, no web links, nothing personal (phones, e-mails, ID numbers).
 */
const BREAKS = new RegExp('[\\r\\n' + String.fromCharCode(0x2028, 0x2029) + ']+', 'g');
export function checkAiText(raw, { max = 400 } = {}) {
  const text = typeof raw === 'string' ? stripControls(raw).replace(BREAKS, ' ').replace(/\s+/g, ' ').trim() : '';
  if (!text) return { ok: false, reason: 'empty' };
  if ([...text].length > max) return { ok: false, reason: 'too_long' };
  if (/<[a-z/!]/i.test(text)) return { ok: false, reason: 'markup' };
  if (/\bhttps?:\/\/|\bwww\./i.test(text) || text.split(/\s+/).some((w) => safeWebUrl(w))) return { ok: false, reason: 'link' };
  if (looksPersonal(text)) return { ok: false, reason: 'personal' };
  return { ok: true, text };
}
