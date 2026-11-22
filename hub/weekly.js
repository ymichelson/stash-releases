// Class Hub build 3 · the weekly "what you missed" text, for the class rep to paste into the course WhatsApp group.
// Pure: no DOM, no server. The phone hub (weekly-ui.js) and the web desk (classhub-desktop/desk.js) both call it.
//
//   weeklyText({ course, link, items, lang, now }) → "…5 lines…"
//
// The rules (classhub/research/STUDENT-NEEDS-2026-11.md row 3, DECISIONS J13):
//   - at most 5 lines, the last one ends with the link back to the hub;
//   - Hebrew first (lang "he" is the default), English too;
//   - no emoji at all (titles are cleaned too); WhatsApp bold is *…* (the first line only);
//   - a week with nothing new still makes a short, useful text (3 lines) with the link.
// What counts follows the digest already built (classhub/db/migrations/0410_signal_rank.sql, ch_digest): things
// added in the last 7 days (copies folded once), "Most saved" from 2 classmates up, ranked by classmates who saved it,
// then newest. Photos are named only when 2+ classmates saved them (otherwise they are just counted: their names are
// "Photo · Tue 09:35", which says nothing in a group chat).
// Build 8: when the course has open requests ("Anyone have Exercise 3?"), one line names up to two of them, before the
// link; to stay within 5 lines it takes the place of the "Also this week" line.
import { weeklyRequestLine } from "./requests.js";

const DAY = 864e5;
const AUTO_PHOTO = /^(photo|screenshot|image|img|pxl|dsc|whatsapp image|תמונה|צילום מסך|צילום)(?!\p{L})|^[\w-]*\d{4,}[\w-]*(\.\w+)?$/iu;
const HEB = /[֐-׿]/;
const LATIN = /[A-Za-z]/;
const RLM = "‏", LRM = "‎";

/** Strip what must never reach the group text: emoji (and their joiners/variation marks), WhatsApp's own formatting
 *  marks (* _ ~ `) that would break the bold or strike a title, bidi controls someone pasted, line breaks. */
export function clean(s, max = 40) {
  let t = String(s ?? "")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/[\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}‍︎️⃣]/gu, "")
    .replace(/[‎‏‪-‮⁦-⁩]/g, "")
    .replace(/[*_~`]/g, "")
    .replace(/\s+/g, " ").trim();
  if ([...t].length > max) t = [...t].slice(0, max - 1).join("").replace(/[\s,.;:\-–—·]+$/, "") + "…";
  return t;
}

/** One item in the shape this file reads. Accepts the phone hub's items (live.js itemFrom) and the ch_* API's
 *  Item / SignalItem (the desk's ch_top_items). */
export function normalize(x) {
  const raw = x.kind;
  const kind = raw === "screenshot" || raw === "photo" || raw === "image" ? "photo"
    : raw === "pdf" || raw === "file" ? "file"
    : raw === "link" ? "link"
    : raw === "note" || raw === "text" ? "note" : "other";
  const text = kind === "note" ? String(x.text ?? x.body ?? x.title ?? "").split("\n").find(l => l.trim()) ?? "" : "";
  const at = Date.parse(x.createdAt ?? x.created_at ?? "") || 0;
  const savedBy = Math.max(1, Number(x.savedBy ?? x.saved_by_count ?? 1) || 1);
  let title = clean(kind === "note" ? text : x.title || x.fileName || "");
  if (kind === "photo" && AUTO_PHOTO.test(title)) title = "";   // "Photo · Tue 09:35", IMG_2041: said as "a photo"
  return { kind, title, at, savedBy };
}

const NOUN = {
  he: { photo: ["תמונה אחת", "תמונות"], file: ["קובץ אחד", "קבצים"], link: ["קישור אחד", "קישורים"], note: ["הערה אחת", "הערות"], other: ["פריט אחד", "פריטים"] },
  en: { photo: ["photo", "photos"], file: ["file", "files"], link: ["link", "links"], note: ["note", "notes"], other: ["item", "items"] },
};
const count = (n, k, lang) => n === 1 ? (lang === "he" ? NOUN.he[k][0] : `1 ${NOUN.en[k][0]}`) : `${n} ${NOUN[lang][k][1]}`;

/** A title inside a line of the other direction: a direction mark after it keeps a trailing number or bracket on the
 *  right side in WhatsApp (iPhone and Android pick a line's direction from its first strong letter). */
function seg(s, lang) {
  if (!s) return s;
  if (lang === "he" && LATIN.test(s)) return s + RLM;
  if (lang === "en" && HEB.test(s)) return s + LRM;
  return s;
}
/** "ב" + course: a maqaf before a Latin or digit start (ב־Algorithms 2), as the hub's other WhatsApp texts do. */
const inCourse = name => (/^[A-Za-z0-9]/.test(name) ? "ב־" : "ב") + name;   // no mark: it sits inside *…*, which WhatsApp must see

/** The week's picture of the class, from the items the client already holds. */
export function summarize(items, { now = Date.now(), days = 7 } = {}) {
  const since = now - days * DAY;
  const week = items.map(normalize).filter(i => i.at > since && i.at <= now + 5 * 60e3);
  const kinds = {};
  for (const i of week) kinds[i.kind] = (kinds[i.kind] || 0) + 1;
  const ranked = [...week].sort((a, b) => b.savedBy - a.savedBy || b.at - a.at);
  // Most saved may be a photo without a name ("a photo"); the other named lines need a real title.
  const top = ranked[0] && ranked[0].savedBy >= 2 ? ranked[0] : null;
  const nameable = ranked.filter(i => i.title && (i.kind !== "photo" || i.savedBy >= 2));
  const rest = nameable.filter(i => i !== top).slice(0, top ? 2 : 3);
  return { total: week.length, kinds, top, rest };
}

/** The text to paste. `link` is the rep's invite link (members open the class; anyone else can join through it). */
export function weeklyText({ course, link, items = [], requests = [], lang = "he", now = Date.now(), days = 7 }) {
  lang = lang === "en" ? "en" : "he";
  const name = clean(course, 48) || (lang === "he" ? "הקורס" : "the course");
  const url = String(link || "").trim();
  const s = summarize(items, { now, days });
  const he = lang === "he";
  const lines = [];
  const asking = weeklyRequestLine(requests, lang, (t, max) => seg(clean(t, max), lang));

  if (!s.total) {
    lines.push(he ? `*השבוע ${inCourse(name)}*` : `*This week in ${seg(name, "en")}*`);
    lines.push(he ? "שבוע שקט: לא נוסף שום דבר חדש." : "A quiet week: nothing new was added.");
    if (asking) { lines.push(asking); lines.push(he ? `הכל במקום אחד: ${url}` : `Everything in one place: ${url}`); return lines.join("\n"); }
    lines.push(he ? `יש לכם סיכום או תמונה מהשיעור? מוסיפים כאן: ${url}` : `Have notes or a photo from class? Add them here: ${url}`);
    return lines.join("\n");
  }

  lines.push(he ? `*מה פספסתם השבוע ${inCourse(name)}*` : `*What you missed this week in ${seg(name, "en")}*`);
  const parts = Object.entries(s.kinds).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => count(n, k, lang));
  const sum = he ? (s.total === 1 ? "נוסף דבר חדש אחד" : `נוספו ${s.total} דברים חדשים`) : `${s.total} new ${s.total === 1 ? "thing" : "things"}`;
  lines.push(s.total === 1 ? `${sum}: ${parts[0].replace(/^1 /, "a ")}` : `${sum}: ${parts.join(", ")}`);
  if (s.top) {
    const what = s.top.title ? seg(s.top.title, lang) : he ? "תמונה" : "a photo";
    lines.push(he ? `הכי נשמר: ${what} (שמרו ${s.top.savedBy} מהכיתה)` : `Most saved: ${what} (${s.top.savedBy} classmates saved it)`);
  }
  if (s.rest.length && !(asking && s.top)) lines.push((he ? (s.top ? "עוד השבוע: " : "חדש השבוע: ") : (s.top ? "Also this week: " : "New this week: ")) + s.rest.map(r => seg(r.title, lang)).join(" · "));
  if (asking) lines.push(asking);
  lines.push(he ? `הכל במקום אחד: ${url}` : `Everything in one place: ${url}`);
  return lines.join("\n");
}

/** WhatsApp's own formatting, for the on-screen preview: *bold* only (the text never uses the others). Returns HTML. */
export function previewHTML(text, esc) {
  return text.split("\n").map(l => `<div dir="auto">${esc(l).replace(/(^|\s)\*([^*\n]+)\*(?=\s|$)/g, "$1<b>$2</b>")
    .replace(/(https?:\/\/\S+)/g, '<bdi dir="ltr">$1</bdi>')}</div>`).join("");   // a link reads left to right, as WhatsApp shows it
}

/** Sunday or Monday (Israel's week starts on Sunday): the days the rep is reminded that the text is ready. */
export const pasteDay = (d = new Date()) => d.getDay() === 0 || d.getDay() === 1;

/** The week's items from the ch_* API (the web desk): pages through ch_items (newest first) until a page reaches past
 *  the week, then folds copies with ch_item_groups so a thing posted twice counts once ("saved by" = its group's
 *  people). `call(name, args)` is the client's RPC. At most `maxPages` × 100 items are read. */
export async function weekFromApi(call, classId, { now = Date.now(), days = 7, maxPages = 6 } = {}) {
  const since = now - days * DAY, rows = [];
  let before = null;
  for (let i = 0; i < maxPages; i++) {
    const r = await call("ch_items", { p_class: classId, p_before: before, p_limit: 100 });
    const page = r?.items ?? [];
    rows.push(...page.filter(x => x.ready !== false));
    before = r?.next_before;
    if (!before || !page.length || Date.parse(page.at(-1).created_at) <= since) break;
  }
  const week = rows.filter(x => Date.parse(x.created_at) > since);
  const groups = (await call("ch_item_groups", { p_class: classId }).catch(() => null))?.groups ?? [];
  const groupOf = new Map();
  for (const g of groups) for (const id of g.items ?? []) groupOf.set(id, g);
  const out = [], seen = new Set();
  const inWeek = new Set(week.map(x => x.item_id));
  for (const x of week) {
    const g = groupOf.get(x.item_id);
    if (!g) { out.push({ ...x, saved_by_count: 1 }); continue; }
    if (seen.has(g.group_id)) continue;
    // the group's chosen copy when it is in this week's list, else this (the newest in-week) copy
    const rep = inWeek.has(g.rep) ? week.find(y => y.item_id === g.rep) : x;
    seen.add(g.group_id);
    out.push({ ...rep, saved_by_count: g.saved_by ?? 1 });
  }
  return out;
}
