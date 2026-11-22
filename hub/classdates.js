// Class Hub build 6 · the dates card and the day-before reminder (classhub/research/STUDENT-NEEDS-2026-11.md row 6).
// Pure: no DOM, no server. The phone hub (classdates-ui.js) and the web desk's term view (classhub-desktop/r3.js) use it.
//
//   await fromSyllabus(text)      → the exams and due dates in a pasted syllabus (syllabus.js, the Mac's twin rules),
//                                   Moed A/B named properly ("Final exam · Moed B"), ready for ch_dates_save (toSave)
//   rowsOf(serverRows)            → ch_dates' dates or the course calendar's space_events rows, in one shape
//   card(rows, { now, lang })     → { next, line: "Next: Quiz 2 · Mon 14 Dec", count: "in 22 days", tomorrow, later }
//   reminderText(rows, { course, lang }) → the "Copy for WhatsApp" line for tomorrow's dates
//
// Days are counted in Israel (Asia/Jerusalem), whatever the phone's own clock says: an exam at 9:00 in Tel Aviv is on
// the same day for a student who is abroad for the weekend. The server's ch_dates counts the same way (1410_hub_dates.sql).
import { _dates } from "./core.js";
import { clean } from "./weekly.js";

export const TZ = "Asia/Jerusalem";
const { tzParts, dayNo, EN_DAYS, HE_DAYS } = _dates;
const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const RLM = "‏", LRM = "‎";

const MOED = /(?<![a-z])moed\s*([abc])(?![a-z])|(?<![א-ת])מועד\s*([אבג])(?![א-ת])/i;
const BARE_MOED = /^\s*(?:moed\s*[abc]|מועד\s*[אבג]['׳]?)\s*$/i;
const QUIZ = /(?<![a-z])(quiz|quizzes|midterm|mid-term|test)(?![a-z])|בוחן|אמצע/i;
const HEB = /[֐-׿]/;

/** "A" | "B" | "C" | null, from "Final exam · Moed B", "מועד ב׳" (the server's classhub.moed_of reads the same). */
export function moedOf(title) {
  const m = MOED.exec(String(title ?? ""));
  if (!m) return null;
  return m[1] ? m[1].toUpperCase() : { "א": "A", "ב": "B", "ג": "C" }[m[2]];
}
const moedWord = (letter, he) => (he ? `מועד ${{ A: "א", B: "ב", C: "ג" }[letter]}׳` : `Moed ${letter}`);
const baseOf = t => String(t).replace(/\s*[·\-–—:,]\s*(?:moed\s*[abc]|מועד\s*[אבג]['׳]?)\s*$/i, "").trim();

/** The syllabus's dated rows → just the exams and due dates, soonest first, with a bare "Moed B" given its exam's
 *  name ("Final exam · Moed B") and that exam marked Moed A. A bare moed with no exam before it is "Exam · Moed A". */
export function tidy(found, text = "") {
  const rows = found.filter(f => (f.kind === "exam" || f.kind === "deadline") && !f.repeatUntil)
    .map(f => ({ kind: f.kind, title: String(f.title).trim(), at: new Date(f.at), allDay: !!f.allDay, place: f.place ?? null }))
    .sort((a, b) => a.at - b.at);
  let prev = null;
  for (const r of rows) {
    if (r.kind !== "exam") continue;
    if (BARE_MOED.test(r.title)) {
      const letter = moedOf(r.title), he = HEB.test(r.title);
      const own = nameBefore(text, letter);   // the line itself names it: "בחינה סופית מועד א׳"
      let name = own ?? (he ? "מבחן" : "Exam");
      if (!own && prev && moedOf(prev.title)) name = baseOf(prev.title);
      else if (!own && prev && !QUIZ.test(prev.title) && r.at - prev.at < 150 * 864e5) {
        name = prev.title;
        if (letter !== "A") prev.title = `${prev.title} · ${moedWord("A", HEB.test(prev.title) || he)}`;
      }
      r.title = `${name} · ${moedWord(letter, he || HEB.test(name))}`;
    }
    prev = r;
  }
  return rows.map(r => ({ ...r, moed: moedOf(r.title), uid: uidOf(r) }));
}

/** The exam's name written before the moed on its own line ("Final exam Moed A: 1 Feb" → "Final exam"), else null. */
function nameBefore(text, letter) {
  const he = { A: "א", B: "ב", C: "ג" }[letter];
  const rx = new RegExp(`^[\\s•*\\-–—\\d.)]*([^\\n:|]*?\\p{L}[^\\n:|]*?)\\s*[-–—:,(]?\\s*(?:(?<![a-z])moed\\s*${letter}(?![a-z])|מועד\\s*${he}(?![\\u05d0-\\u05ea]))`, "imu");
  const m = rx.exec(String(text));
  const name = m && m[1].replace(/[\s\-–—:,(]+$/, "").trim();
  return name && [...name].length <= 40 && !/\d{1,2}[./]\d{1,2}/.test(name) ? name : null;
}

/** Pasting the same syllabus again moves a date instead of doubling it: the key is the kind and the name, not the day. */
export const uidOf = r => `ch-dates:${r.kind}:${String(r.title).toLowerCase().replace(/\s+/g, " ").trim()}`.slice(0, 300);

/** The exams and due dates in a syllabus's (or a pasted list's) text. `termStarts` counts "Week 5" when the text doesn't. */
export async function fromSyllabus(text, { now = new Date(), termStarts = null } = {}) {
  const { datesFromText } = await import("./syllabus.js");   // only when someone pastes: the page's first load stays small
  return tidy(datesFromText(String(text ?? ""), { now, timeZone: TZ, termStarts }), String(text ?? ""));
}

/** What ch_dates_save takes. */
export const toSave = rows => rows.map(r => ({ ...(r.id ? { id: r.id } : { uid: r.uid ?? uidOf(r) }), kind: r.kind,
  title: [...String(r.title)].slice(0, 120).join(""), starts_at: new Date(r.at).toISOString(), all_day: !!r.allDay, location: r.place || null }));

/** ch_dates' dates, the course calendar's space_events rows, or the made-up courses' events → one shape. */
export function rowsOf(list = []) {
  return list.filter(e => (e.kind === "exam" || e.kind === "deadline") && !e.repeat_until && !e.repeatUntil)
    .map(e => ({ id: e.id ?? null, kind: e.kind, title: String(e.title ?? ""), moed: e.moed ?? moedOf(e.title),
                 at: new Date(e.starts_at ?? e.at), allDay: !!(e.all_day ?? e.allDay), place: e.location ?? e.place ?? null }))
    .filter(r => !isNaN(r.at)).sort((a, b) => a.at - b.at || a.title.localeCompare(b.title));
}

/** Calendar days from now to `at`, in Israel (0 = today, 1 = tomorrow). */
export function daysLeft(at, now = new Date()) {
  const a = tzParts(now, TZ), b = tzParts(at, TZ);
  return dayNo(b.y, b.m, b.d) - dayNo(a.y, a.m, a.d);
}

/** Today's and later dates (a date stays on the card all of its day), soonest first. */
export const upcoming = (rows, now = new Date()) => rows.filter(r => daysLeft(r.at, now) >= 0);

/** "Mon 14 Dec" · "יום ב׳ 14.12" (+ the year when it isn't this year's). */
export function dayLabel(at, { now = new Date(), lang = "en" } = {}) {
  const p = tzParts(at, TZ), year = p.y !== tzParts(now, TZ).y;
  return lang === "he" ? `${HE_DAYS[p.wd]} ${p.d}.${p.m}${year ? `.${p.y}` : ""}` : `${EN_DAYS[p.wd]} ${p.d} ${EN_MONTHS[p.m - 1]}${year ? ` ${p.y}` : ""}`;
}
/** "9:00" in Israel, or null for an all-day date. */
export function timeLabel(r) {
  if (r.allDay) return null;
  const p = tzParts(r.at, TZ);
  return `${p.h}:${String(p.mi).padStart(2, "0")}`;
}

/** "today" · "tomorrow" · "in 2 days" · "in 3 weeks" (Hebrew: "היום" · "מחר" · "בעוד יומיים" · "בעוד 3 שבועות"). */
export function countdown(at, { now = new Date(), lang = "en" } = {}) {
  const he = lang === "he", d = daysLeft(at, now);
  if (d <= 0) return he ? "היום" : "today";
  if (d === 1) return he ? "מחר" : "tomorrow";
  if (d <= 20) return he ? (d === 2 ? "בעוד יומיים" : `בעוד ${d} ימים`) : `in ${d} days`;
  const w = Math.round(d / 7);
  return he ? (w === 2 ? "בעוד שבועיים" : `בעוד ${w} שבועות`) : `in ${w} weeks`;
}

/** A title inside a line of the other direction: a mark after it keeps a trailing number on the right side. */
const seg = (s, lang) => (lang === "he" && /[A-Za-z]/.test(s) ? s + RLM : lang === "en" && HEB.test(s) ? s + LRM : s);

/** "Next: Quiz 2 · Mon 14 Dec" · "הבא: בוחן 2 · יום ב׳ 14.12". */
export function nextLine(r, { now = new Date(), lang = "en" } = {}) {
  return `${lang === "he" ? "הבא:" : "Next:"} ${seg(r.title, lang)} · ${dayLabel(r.at, { now, lang })}`;
}

/** Everything the card shows. `tomorrow` = the day-before reminder (only dates whose day is tomorrow in Israel).
 *  After Moed A (no Moed A of that exam is still ahead), its Moed B / C stays on the card but quieter (Jonathan, 22 Nov):
 *  `quiet` = true, never the big "Next" countdown — most of the class took Moed A. */
export function card(rows, { now = new Date(), lang = "en" } = {}) {
  const ahead = upcoming(rows, now), key = r => baseOf(r.title).toLowerCase();
  const openA = new Set(ahead.filter(r => r.moed === "A").map(key));
  const list = ahead.map(r => ({ ...r, quiet: (r.moed === "B" || r.moed === "C") && !openA.has(key(r)) }));
  const next = list.find(r => !r.quiet) ?? null;
  return {
    next, later: list.filter(r => r !== next),
    line: next ? nextLine(next, { now, lang }) : null,
    count: next ? countdown(next.at, { now, lang }) : null,
    days: next ? daysLeft(next.at, now) : null,
    tomorrow: list.filter(r => daysLeft(r.at, now) === 1),
  };
}

/** The "Copy for WhatsApp" line(s) for tomorrow's dates, one line each; no emoji, bold = the WhatsApp *…*.
 *  "*Reminder: Quiz 2 is tomorrow* (Mon 14 Dec, 9:00, Hall 2) · Algorithms"
 *  "*תזכורת: מחר בוחן 2* (יום ב׳ 14.12, 9:00, אולם 2) · אלגוריתמים" */
export function reminderText(rows, { course = "", lang = "he", now = new Date() } = {}) {
  const he = lang === "he", name = clean(course, 40);
  return rows.map(r => {
    const t0 = clean(r.title, 60), t = he ? t0 : seg(t0, lang), where = r.place ? clean(r.place, 40) : null;
    // a mark after a Hebrew title in an English line keeps its number in place; never one right before WhatsApp's closing *
    const head = he ? (r.kind === "deadline" ? `*תזכורת: מחר הגשה — ${t}*` : `*תזכורת: מחר ${t}*`)
      : (r.kind === "deadline" ? `*Reminder: ${t} is due tomorrow*` : `*Reminder: ${t} is tomorrow*`);
    const when = [dayLabel(r.at, { now, lang }), timeLabel(r), where && seg(where, lang)].filter(Boolean).join(", ");
    return `${head} (${when})${name ? ` · ${seg(name, lang)}` : ""}`;
  }).join("\n");
}
