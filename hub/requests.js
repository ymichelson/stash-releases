// Class Hub build 8 · requests: "Anyone have Exercise 3?" → a classmate answers with an item → "Omer filled your
// request" → thanks. Pure: no DOM, no server. The phone hub (requests-ui.js), the web desk (classhub-desktop/r3.js) and
// the weekly text (weekly.js) use it. Server: classhub/db/migrations/1500_requests.sql (ch_request_*).
//
// Words (Hebrew first-class; J18: Hebrew is set in Rubik by the UI). Hebrew avoids gendered verbs: "תשובה מעומר"
// ("an answer from Omer") instead of "Omer answered (m/f)".

export const LIMITS = Object.freeze({ min: 3, max: 200, openPerPerson: 3, openDays: 14 });

const EN = {
  title: "Requests", ask: "Ask the class", askShort: "Ask", placeholder: "Anyone have Exercise 3?",
  emptyLine: "Looking for something? Ask the class.",
  askHint: "Everyone in this course sees it, with your first name. It closes when you say thanks, or by itself after 14 days.",
  have: "I have it", yours: "Yours", yourRequest: "Your request", waiting: "Waiting for an answer", answers1: "1 answer", answersN: "{n} answers",
  answerWith: "Answer with", photoOrFile: "Photo or file", linkOrNote: "Link or note", alreadyHere: "Something already here",
  linkOrNoteHint: "Paste a link, or write the answer", send: "Send", nothingHere: "Nothing in this course yet.",
  filledYou: "{name} filled your request", thankedYou: "{name} thanked you", thank: "Thank {name}", open: "Open",
  sentTo: "Sent to {name}. Everyone in the course sees it too.", thanked: "Thanked {name}. Request closed.",
  close: "Close request", withdraw: "Never mind", closed: "Closed", done: "Answered", withdrawn: "Withdrawn",
  removed: "Taken down", expired: "Closed after 14 days", takeDown: "Take down", asked: "Asked",
  bad_text: "Write 3 to 200 characters.", too_many_open: "You have 3 open requests here. Close one first.",
  slow_down: "That's a lot of requests today. Try again tomorrow.", own_request: "That's your own request.",
  closedNow: "This request was just closed.", not_found: "That item isn't in this course.", full: "This request has enough answers.",
  already: "Already attached.", failed: "Couldn't send. Try again.", askedOk: "Asked. You'll see it here when someone answers.",
  more: "+{n} more", askedBy: "A request from {name}",
};
const HE = {
  title: "בקשות", ask: "לשאול בקורס", askShort: "לשאול", placeholder: "למישהו יש את תרגיל 3?",
  emptyLine: "מחפשים משהו? שואלים בקורס.",
  askHint: "כל מי שבקורס רואה את הבקשה, עם השם הפרטי שלכם. היא נסגרת כשאומרים תודה, או לבד אחרי 14 יום.",
  have: "יש לי", yours: "שלכם", yourRequest: "הבקשה שלכם", waiting: "מחכה לתשובה", answers1: "תשובה אחת", answersN: "{n} תשובות",
  answerWith: "לענות עם", photoOrFile: "תמונה או קובץ", linkOrNote: "קישור או הערה", alreadyHere: "משהו שכבר נמצא כאן",
  linkOrNoteHint: "מדביקים קישור, או כותבים את התשובה", send: "שליחה", nothingHere: "עוד אין כלום בקורס.",
  filledYou: "תשובה מ{name} לבקשה שלכם", thankedYou: "תודה מ{name}", thank: "תודה ל{name}", open: "פתיחה",
  sentTo: "נשלח ל{name}. כל הקורס רואה את זה גם.", thanked: "נשלחה תודה ל{name}. הבקשה נסגרה.",
  close: "סגירת הבקשה", withdraw: "ביטול הבקשה", closed: "סגורה", done: "נענתה", withdrawn: "בוטלה",
  removed: "הוסרה", expired: "נסגרה אחרי 14 יום", takeDown: "הסרה", asked: "נשאל",
  bad_text: "כותבים בין 3 ל־200 תווים.", too_many_open: "יש לכם 3 בקשות פתוחות כאן. סוגרים אחת קודם.",
  slow_down: "הרבה בקשות היום. אפשר לנסות שוב מחר.", own_request: "זו הבקשה שלכם.",
  closedNow: "הבקשה נסגרה הרגע.", not_found: "הפריט הזה לא בקורס.", full: "יש לבקשה מספיק תשובות.",
  already: "כבר צורף.", failed: "לא נשלח. אפשר לנסות שוב.", askedOk: "נשאל. כשמישהו יענה, זה יופיע כאן.",
  more: "+{n} נוספות", askedBy: "בקשה מ{name}",
};

/** The words for a language, with {name}/{n} filled in. A name after a Hebrew one-letter prefix (מ, ל) gets a maqaf
 *  when it starts with a Latin letter or a digit (ל־Omer), as the hub's other Hebrew texts do. */
export function words(lang = "en") {
  const he = lang === "he", table = he ? HE : EN;
  return (key, vars = {}) => {
    let s = table[key] ?? EN[key] ?? key;
    for (const [k, v] of Object.entries(vars)) {
      const val = String(v ?? "");
      s = s.replace(new RegExp(`([מל])?\\{${k}\\}`, "g"), (_, pre) => (pre ? pre + (he && /^[A-Za-z0-9]/.test(val) ? "־" : "") : "") + val);
    }
    return s;
  };
}

/** The server's cleaning (public.clean_text + spaces folded), so the page can say "too short" before sending. */
export function cleanText(s) {
  return String(s ?? "").replace(/[\u0000-\u0008\u000B-\u001F\u007F​-‏‪-‮⁠-⁩﻿]/g, "")
    .replace(/\s+/g, " ").trim();
}
export function textOk(s) {
  const t = cleanText(s);
  return t.length >= LIMITS.min && t.length <= LIMITS.max && /[\p{L}\p{N}]/u.test(t);
}

/** "3 min", "2 h", "Wed" — short, like the item sheets. */
export function ago(iso, now = Date.now(), lang = "en") {
  const s = (now - Date.parse(iso)) / 1000;
  const he = lang === "he";
  if (!(s >= 60)) return he ? "עכשיו" : "now";
  if (s < 3600) return `${Math.floor(s / 60)} ${he ? "דק׳" : "min"}`;
  if (s < 86400) return `${Math.floor(s / 3600)} ${he ? "שע׳" : "h"}`;
  return new Date(iso).toLocaleDateString(he ? "he" : "en", { weekday: "short" });
}

/** What the card shows: open requests first (yours first among them), then those closed in the last week. */
export function sortForCard(list = [], me = null) {
  const open = list.filter(r => r.state === "open"), closed = list.filter(r => r.state !== "open");
  const t = r => Date.parse(r.created_at) || 0;
  open.sort((a, b) => (b.mine === true) - (a.mine === true) || t(b) - t(a));
  closed.sort((a, b) => (Date.parse(b.closed_at || b.created_at) || 0) - (Date.parse(a.closed_at || a.created_at) || 0));
  return { open, closed, mine: open.filter(r => r.mine || (me && r.asked_by?.user_id === me)) };
}

/** The status line under a request. */
export function stateLine(r, lang = "en") {
  const w = words(lang), n = r.fills?.length || 0;
  if (r.state !== "open") return w(r.state === "done" ? "done" : r.state);
  if (!n) return w("waiting");
  return n === 1 ? w("answers1") : w("answersN", { n });
}

/** One news line: "Omer filled your request" / "Noa thanked you". */
export function newsLine(n, lang = "en") {
  const w = words(lang);
  return n.kind === "thanked" ? w("thankedYou", { name: n.by?.name || "" }) : w("filledYou", { name: n.by?.name || "" });
}

/** The weekly WhatsApp text's request line (weekly.js): up to 2 open requests, quoted short; "" when none. */
export function weeklyRequestLine(requests = [], lang = "he", clean = (s) => s) {
  const open = requests.filter(r => (r.state ?? "open") === "open").map(r => clean(r.text ?? r, 48)).filter(Boolean);
  if (!open.length) return "";
  const he = lang === "he", shown = open.slice(0, 2), more = open.length - shown.length;
  const list = shown.join(" · ") + (more > 0 ? (he ? ` ועוד ${more}` : ` and ${more} more`) : "");
  const stop = /[.?!…][\u200e\u200f]?$/.test(list) ? " " : ". ";   // "Exercise 3?" needs no second full stop
  return he ? `מבקשים בקורס: ${list}${stop}יש לכם? עונים בקישור.` : `Classmates are asking for: ${list}${stop}Have it? Answer at the link.`;
}

// ——— the made-up classes (the prototype without a server): one request from a classmate, the same answers as the server ———
export class PretendRequests {
  constructor({ me = "me", myName = "You", people = ["Omer", "Noa"], now = () => Date.now() } = {}) {
    this.me = me; this.myName = myName; this.now = now; this.byClass = new Map(); this.people = people;
  }
  _list(cls) {
    if (!this.byClass.has(cls)) {
      const at = new Date(this.now() - 40 * 60e3).toISOString();
      this.byClass.set(cls, [{ request_id: `pretend-${cls}-1`, class_id: cls, text: "Anyone have the Exercise 3 solutions?",
        asked_by: { user_id: "pretend-noa", name: this.people[1] || "Noa" }, mine: false, created_at: at, state: "open", closed_at: null, fills: [] }]);
    }
    return this.byClass.get(cls);
  }
  async list(cls) {
    const requests = this._list(cls);
    return { requests: structuredClone(requests), open_count: requests.filter(r => r.state === "open").length, news: [] };
  }
  async ask(cls, text) {
    if (!textOk(text)) return { status: "bad_text", request: null };
    const list = this._list(cls);
    if (list.filter(r => r.mine && r.state === "open").length >= LIMITS.openPerPerson) return { status: "too_many_open", request: null };
    const r = { request_id: `pretend-${cls}-${list.length + 1}`, class_id: cls, text: cleanText(text), asked_by: { user_id: this.me, name: this.myName },
      mine: true, created_at: new Date(this.now()).toISOString(), state: "open", closed_at: null, fills: [] };
    list.unshift(r);
    return { status: "ok", request: structuredClone(r) };
  }
  _find(id) { for (const l of this.byClass.values()) { const r = l.find(x => x.request_id === id); if (r) return r; } return null; }
  async fill(id, item) {
    const r = this._find(id); if (!r) return { status: "not_found", request: null };
    if (r.mine) return { status: "own_request", request: structuredClone(r) };
    if (r.state !== "open") return { status: "closed", request: structuredClone(r) };
    if (r.fills.some(f => f.item_id === item.id)) return { status: "already", request: structuredClone(r) };
    r.fills.push({ item_id: item.id, by: { user_id: this.me, name: this.myName }, mine: true, created_at: new Date(this.now()).toISOString(), thanked: false,
      item: { item_id: item.id, title: item.title || item.text || "", kind: item.kind } });
    return { status: "ok", request: structuredClone(r) };
  }
  async thank(id, item = null) {
    const r = this._find(id); if (!r || !r.mine) return { status: "not_allowed", request: null };
    for (const f of r.fills) if (!item || f.item_id === item) f.thanked = true;
    r.state = "done"; r.closed_at = new Date(this.now()).toISOString();
    return { status: "ok", request: structuredClone(r) };
  }
  async close(id, how = "done") {
    const r = this._find(id); if (!r || !r.mine) return { status: "not_allowed", request: null };
    if (r.state !== "open") return { status: "closed", request: structuredClone(r) };
    r.state = how === "withdrawn" ? "withdrawn" : "done"; r.closed_at = new Date(this.now()).toISOString();
    return { status: "ok", request: structuredClone(r) };
  }
  async seen() { return { status: "ok" }; }
}
