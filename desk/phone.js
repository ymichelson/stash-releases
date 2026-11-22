// Class Hub · the REAL phone page (Phone v2 screens), same data layer as the desk.
//   phone.html?c=CODE     the invite → your name → the class, live
//   phone.html#class=<id> the class: the lecturer's words and the class's drops on one clock; Note + Photo at the bottom
//   &lang=he (or the phone's language / stash.lang): Hebrew, right to left. Screen 3 is "one timeline" (J16, confirmed 22 Nov).
// "Catch up" (the AI sphere) shows only to someone who opened the lecture more than 5 minutes after it started, only on
// their own phone (J16); it reads ch_live_catchup from the lecture's start up to when they came in.
// The phone never listens and never draws cursors; it shows who's transcribing, adds photos (redrawn on the phone:
// no location or camera details) and notes, and shows the class board read-only in a sheet.
import { MARK, icon } from "./art.js";
import { createBackend } from "./realtime/backend.js";
import { resolveConfig } from "./realtime/config.js";
import { DeskSync } from "./realtime/desk-sync.js";
import { DeskRoom, visiblePeople, pullSpread } from "./realtime/room.js";
import { toCanvas, uuid } from "./realtime/board-sync.js";
import { prepareImage } from "./realtime/images.js";
import { noteParts, invitePreview } from "./realtime/notes.js";
import { sphere } from "./sphere.js";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const stamp = (ms) => `${String(Math.floor((ms || 0) / 60000)).padStart(2, "0")}:${String(Math.floor((ms || 0) / 1000) % 60).padStart(2, "0")}`;
const T = (ms) => `<bdi class="tnum">${stamp(ms)}</bdi>`;
const q = new URLSearchParams(location.search);
const LATE_MS = 5 * 60e3;                                // "Catch up" only for people who came in more than 5 minutes late
const L = (q.get("lang") || (() => { try { return localStorage.getItem("stash.lang"); } catch { return null; } })()
  || (/^(he|iw)\b/i.test(navigator.language || "") ? "he" : "en")) === "he" ? "he" : "en";
if (L === "he") { document.documentElement.lang = "he"; document.documentElement.dir = "rtl"; }
// ── words (English + Hebrew; Hebrew in the plural or neutral form, like the hub) ───────────────────────────────
const WORDS = {
  en: {
    noServer: "Couldn't reach the class", badInvite: "That invite doesn't work",
    why: { not_found: "Check the link.", expired: "Ask for a new link.", full: "The class is full.", closed: "The class isn't taking new people." }, tryLater: "Try again in a minute.",
    classmate: "A classmate", invited: (n) => `${n} invited you to`, liveNow: "Live now", inSession: "the class is in session",
    people: (p) => `${String(p || "").replace(/^./, (c) => c.toUpperCase())} classmates`, noApp: "Opens here in your browser. No app needed.",
    open: "Open class", fine: "You'll choose the name the class sees. Nothing else leaves this phone.", yourName: "Your name", back: "Back",
    nameTitle: "What should the class call you?", nameSub: (c) => `It's shown next to what you add in ${c}. You can change it any time.`,
    nameLabel: "Your name in this class", first: "First name", hint: "Initials unless you add a photo.", join: (c) => `Join ${c}`,
    nameErr: { name_taken: "Someone already uses that name — add an initial.", bad_name: "Letters only, up to 30.", waiting: "The class owner will let you in soon." },
    joinFail: "Couldn't join. Try again.", yourClasses: "Your classes", noClasses: "Open an invite link from a classmate.",
    here: (n) => `${n} here`, transcribing: (w) => `Transcribing · ${w}'s Mac`, live: "Live", noLecture: "No lecture right now",
    emptyLive: "Nothing yet. Add a photo of the board or a note — the class sees it at this moment of the lecture.",
    emptyOff: "When a lecture starts, its words and the class's photos show up here.",
    note: "A note for the class", photo: "Photo", board: "Board", you: "You", noTranscript: "No transcript yet", sending: "Sending…", added: (t) => `Added at ${t}`, undo: "Undo",
    photoErr: { too_big: "That photo is too big", bad_type: "That isn't a photo we can share", ended: "The lecture has ended" },
    photoFail: "Couldn't add the photo", noteFail: "Couldn't add the note", done: "Done",
    boardEmpty: "The board is empty. Classmates at a computer draw on it during the lecture.",
    boardFine: "The class's board, as everyone sees it. Edit it from a computer.",
    lsTitle: "Transcribing this lecture", lsBody: (w) => `${w} is transcribing on their Mac. The sound stays on that Mac; only the words come here.`,
    lsNone: "Anyone in the class can transcribe a lecture from Stash on their Mac. Everyone sees who.", lsMic: "Your microphone is off. This phone isn't listening.",
    catchUp: (m) => `Catch up on the first ${m} minutes`, cuTitle: "Catch up", onlyYou: "Only you", cuNowH: "The example now",
    cuBeforeH: "Before you came in", cuCount: (l, p, n) => [l && `${l} ${l === 1 ? "line" : "lines"} said`, p && `${p} ${p === 1 ? "photo" : "photos"}`, n && `${n} ${n === 1 ? "note or link" : "notes and links"}`].filter(Boolean).join(" · "),
    cuLastH: "The last thing said", cuMomentsH: "Jump to a moment", cuNothing: "Nothing happened yet before you came in.",
    cuFrom: "From the transcript and the class's drops before you came in. Only you see this.", cuLoading: "Looking at what you missed…",
  },
  he: {
    noServer: "אין חיבור לכיתה", badInvite: "ההזמנה הזאת לא עובדת",
    why: { not_found: "כדאי לבדוק את הקישור.", expired: "אפשר לבקש קישור חדש.", full: "הכיתה מלאה.", closed: "הכיתה לא מקבלת אנשים חדשים כרגע." }, tryLater: "כדאי לנסות שוב בעוד דקה.",
    classmate: "חבר לכיתה", invited: (n) => `${n} הזמינו אותך ל־`, liveNow: "בשידור עכשיו", inSession: "השיעור מתקיים",
    people: (p) => p === "under 10" ? "פחות מ־10 חברים לכיתה" : `${p} חברים לכיתה`, noApp: "נפתח כאן בדפדפן. בלי להתקין כלום.",
    open: "כניסה לכיתה", fine: "בשלב הבא בוחרים את השם שהכיתה רואה. שום דבר אחר לא יוצא מהטלפון.", yourName: "השם שלך", back: "חזרה",
    nameTitle: "איך לקרוא לך בכיתה?", nameSub: (c) => `השם יופיע ליד מה שמוסיפים ב${c}. אפשר לשנות בכל רגע.`,
    nameLabel: "השם שלך בכיתה הזאת", first: "שם פרטי", hint: "ראשי תיבות, אלא אם מוסיפים תמונה.", join: () => "הצטרפות לכיתה",
    nameErr: { name_taken: "מישהו כבר משתמש בשם הזה — אפשר להוסיף אות.", bad_name: "רק אותיות, עד 30.", waiting: "פותחי הכיתה יכניסו אותך בקרוב." },
    joinFail: "לא הצלחנו להצטרף. כדאי לנסות שוב.", yourClasses: "הכיתות שלך", noClasses: "פותחים קישור הזמנה מחבר לכיתה.",
    here: (n) => `${n} כאן`, transcribing: (w) => `מתמלל · המק של ${w}`, live: "עכשיו", noLecture: "אין הרצאה עכשיו",
    emptyLive: "עוד אין כלום. אפשר להוסיף תמונה של הלוח או הערה — הכיתה תראה אותן ברגע הזה של ההרצאה.",
    emptyOff: "כשהרצאה מתחילה, המילים שלה והתמונות של הכיתה יופיעו כאן.",
    note: "הערה לכיתה", photo: "תמונה", board: "לוח", you: "אני", noTranscript: "עוד אין תמלול", sending: "שולחים…", added: (t) => `נוסף ב־${t}`, undo: "ביטול",
    photoErr: { too_big: "התמונה גדולה מדי", bad_type: "אי אפשר לשתף את התמונה הזאת", ended: "ההרצאה הסתיימה" },
    photoFail: "לא הצלחנו להוסיף את התמונה", noteFail: "לא הצלחנו להוסיף את ההערה", done: "סיום",
    boardEmpty: "הלוח ריק. מי שבמחשב מצייר עליו במהלך ההרצאה.", boardFine: "הלוח של הכיתה, כמו שכולם רואים אותו. עורכים אותו מהמחשב.",
    lsTitle: "ההרצאה מתומללת", lsBody: (w) => `${w} מתמללים במק. הקול נשאר במק; רק המילים מגיעות לכאן.`,
    lsNone: "כל אחד בכיתה יכול לתמלל הרצאה מ־Stash במק. כולם רואים מי.", lsMic: "המיקרופון שלך כבוי. הטלפון הזה לא מקשיב.",
    catchUp: (m) => `להשלים את ${m} הדקות הראשונות`, cuTitle: "להשלים פערים", onlyYou: "רק לך", cuNowH: "הדוגמה עכשיו",
    cuBeforeH: "עד שהגעת", cuCount: (l, p, n) => [l && (l === 1 ? "משפט אחד נאמר" : `${l} משפטים נאמרו`), p && (p === 1 ? "תמונה אחת" : `${p} תמונות`), n && (n === 1 ? "הערה או קישור אחד" : `${n} הערות וקישורים`)].filter(Boolean).join(" · "),
    cuLastH: "הדבר האחרון שנאמר", cuMomentsH: "קפיצה לרגע", cuNothing: "עוד לא קרה כלום לפני שהגעת.",
    cuFrom: "מתוך התמלול ומה שהכיתה שיתפה לפני שהגעת. רק לך רואים את זה.", cuLoading: "בודקים מה פספסת…",
  },
};
const W = WORDS[L];
const TINT = ["c", "s", "b", "n"];
const tint = (id) => TINT[[...String(id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 4];
const initial = (n) => (String(n || "?").trim()[0] || "?").toUpperCase();
const BOARD_IC = `<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.8" y="2.6" width="12.4" height="10.8" rx="2"/><path d="M4.4 10.2c1.1-2.5 2.3-3.6 3.1-3.2.9.4-.3 2.5.6 2.8 1 .3 1.6-2.3 3.5-2.5"/></svg>`;

const app = $("#app"), screen = $("#screen");
const S = { be: null, cls: null, sync: null, ch: null, session: null, drops: [], lines: [], board: [], here: 0, sheet: null, late: null, lang: L };
window.phone = S;

async function boot() {
  S.cfg = resolveConfig(location, q);
  try { S.be = await createBackend(S.cfg); } catch (e) { return say(W.noServer, e.message); }
  { const raw = S.be.call; S.be.call = (n, a) => raw(n, a).catch((e) => { S.room?.check(e); throw e; }); }   // removed → leave at once
  route();
}
addEventListener("hashchange", () => route());
function route() {
  const m = location.hash.match(/class=([0-9a-f-]{36})/i);
  if (m) return openClass(m[1]);
  if (q.get("c") && !S.joined) return invite(q.get("c"));
  return myClasses();
}
function page(id, html, bar = "full") { screen.dataset.bar = bar; screen.dataset.step = id; app.innerHTML = html; }
function say(title, sub = "") { page("msg", `<section class="page" id="p-invite"><div class="scroll"><div class="brand">${MARK}<b>Stash</b></div><h1>${esc(title)}</h1><p class="fine">${esc(sub)}</p></div></section>`); }

// ── 1 · the invite ───────────────────────────────────────────────────────────────────────────────────────────
async function invite(code) {
  const p = await invitePreview(S.be.call, code).catch(() => ({ status: "error" }));
  if (p.status !== "ok") return say(W.badInvite, W.why[p.status] || W.tryLater);
  if (p.already_member && p.class_id) { S.joined = true; location.hash = `class=${p.class_id}`; return; }
  page("invite", `<section class="page" id="p-invite" aria-label="${esc(p.class_name)}"><div class="scroll">
    <div class="brand">${MARK}<b>Stash</b></div>
    <div class="hero" aria-hidden="true"><i style="inset-inline-start:16px;top:16px;width:78px;height:58px"></i><i style="inset-inline-start:104px;top:16px;width:96px;height:72px"></i>
      <i style="inset-inline-start:16px;top:82px;width:78px;height:24px"></i><i style="inset-inline-start:210px;top:16px;width:38px;height:30px"></i>
      <span class="cursor" style="inset-inline-start:188px;top:68px">${esc(initial(p.inviter_name))}</span><div class="strip"><span></span><span></span><span></span><span class="new"></span></div></div>
    <div class="kicker"><span class="av c">${esc(initial(p.inviter_name))}</span><span>${esc(W.invited(p.inviter_name || W.classmate))}</span></div>
    <h1>${esc(p.class_name)}</h1>
    <ul class="facts">${p.live_now ? `<li><span class="dotw"><span class="dot"></span></span><span><span class="live">${W.liveNow}</span> · ${W.inSession}</span></li>` : ""}
      <li>${icon("people")}<span>${esc(W.people(p.people))}</span></li><li>${icon("open")}<span>${W.noApp}</span></li></ul>
    <div class="grow"></div>
    <button class="btn primary block" id="open">${W.open}</button>
    <p class="fine">${W.fine}</p></div></section>`);
  $("#open").onclick = () => nameStep(code, p);
}

// ── 2 · your name ────────────────────────────────────────────────────────────────────────────────────────────
function nameStep(code, p) {
  page("name", `<section class="page" id="p-name" aria-label="${W.yourName}"><div class="nav"><button class="navbtn" id="back" aria-label="${W.back}">${icon("chevL", "flip")}</button></div>
    <div class="body"><h1 class="ltitle">${W.nameTitle}</h1><p class="sub">${esc(W.nameSub(p.class_name))}</p>
      <div class="ident"><span class="face"><span class="av me" id="initial">?</span></span>
        <label class="namefield"><span class="sr">${W.nameLabel}</span><input id="nm" autocomplete="given-name" enterkeyhint="go" maxlength="30" spellcheck="false" placeholder="${W.first}"></label></div>
      <p class="hint" id="hint">${W.hint}</p>
      <div class="act"><button class="btn primary block" id="join">${esc(W.join(p.class_name))}</button></div></div></section>`, "none");
  const inp = $("#nm"); inp.focus();
  inp.oninput = () => { $("#initial").textContent = initial(inp.value); };
  $("#back").onclick = () => invite(code);
  const go = async () => {
    const name = inp.value.trim(); if (!name) return inp.focus();
    const r = await S.be.call("ch_join", { p_code: code, p_my_name: name, p_platform: "web", p_via: "link" }).catch(() => ({ status: "error" }));
    if (r.status === "joined" || r.status === "already") { S.joined = true; history.replaceState(null, "", location.pathname + location.search.replace(/([?&])c=[^&]*&?/, "$1").replace(/[?&]$/, "") + `#class=${r.class_id}`); return route(); }
    $("#hint").textContent = W.nameErr[r.status] || W.joinFail;
  };
  $("#join").onclick = go; inp.onkeydown = (e) => { if (e.key === "Enter") go(); };
}

async function myClasses() {
  const [{ classes }, { live }] = await Promise.all([S.be.call("ch_my_classes"), S.be.call("ch_live_now")]);
  const on = new Set(live.map((l) => l.class_id));
  page("classes", `<section class="page" id="p-invite"><div class="scroll"><div class="brand">${MARK}<b>Stash</b></div><h1>${W.yourClasses}</h1>
    <ul class="facts">${classes.map((c) => `<li><a class="link" href="#class=${c.class_id}">${esc(c.name)}</a>${on.has(c.class_id) ? ` · <span class="live">${W.liveNow}</span>` : ""}</li>`).join("") || `<li>${W.noClasses}</li>`}</ul></div></section>`);
}

// ── 3 · the class: one timeline ──────────────────────────────────────────────────────────────────────────────
async function openClass(id) {
  S.sync?.stop(); S.ch?.leave();
  try { S.cls = await S.be.call("ch_class", { p_class: id }); } catch { location.hash = ""; return; }
  const { live } = await S.be.call("ch_live_now");
  S.session = live.find((l) => l.class_id === id)?.session || null;
  S.late = null;
  if (S.session?.session_id && S.session.state === "live") {
    // the first open of this lecture records when I came in (ch_live_join); more than 5 minutes late → Catch up, for me only
    const j = await S.be.call("ch_live_join", { p_session: S.session.session_id }).catch(() => null);
    const start = Date.parse(j?.session?.started_at || S.session.started_at), came = Date.parse(j?.me?.joined_at);
    if (came - start > LATE_MS) S.late = { ms: came - start, min: Math.round((came - start) / 60e3), session: S.session.session_id };
  }
  // same members-only desk topic and big-room rules as the desk (realtime/room.js): removed → out at once
  const showHere = (n) => { S.here = n; const e = $("#here"); if (e) e.textContent = W.here(S.here + 1); };
  S.ch = S.room = new DeskRoom({ be: S.be, classId: id, onHere: (r) => r.here != null && showHere(Math.max(0, r.here - 1)),
    onRemoved: () => { S.sync?.stop(); S.sync = null; location.hash = ""; } });
  S.ch.onPresence((list) => showHere(visiblePeople(list, { me: S.be.uid, members: S.cls.members, hidden: S.room.hidden }).length));
  S.ch.track({ u: S.be.uid, n: S.cls.my_name, t: "sky", d: "phone" });
  if (!(await S.room.start())) return;
  S.sync = new DeskSync({ call: S.be.call, channel: S.ch, classId: id, sessionId: S.session?.session_id || null,
    spread: () => pullSpread(S.room?.people || 0, S.room?.info?.gap_ms),
    onLoad: (v) => { S.drops = [...v.drops.values()]; S.lines = [...v.segments.values()]; S.board = v.board; render(); },
    onChanges: (c) => { if (c.session) S.session = c.session; S.drops = S.sync.drops(); S.lines = S.sync.transcript(); mergeBoard(c.board); render(true); },
    onSession: () => openClass(id) });
  S.room.attach(S.sync, S.sync.sessionId);
  await S.sync.start();
}
function mergeBoard(list) {
  for (const o of list) { S.board = S.board.filter((x) => x.object_id !== o.object_id); if (!o.removed) S.board.push(o); }
  if (S.sheet === "board") boardSheet();
}
function render(keepScroll = false) {
  const live = S.session?.state === "live" && S.sync?.sessionId, L0 = S.session?.listening;
  const sc0 = $("#scroll"), atEnd = !sc0 || sc0.scrollTop + sc0.clientHeight > sc0.scrollHeight - 80;
  const status = live ? (L0?.on ? `<button data-sheet="listen"><span class="dot"></span>${esc(W.transcribing(L0.by?.name || ""))}</button>` : `<button data-sheet="listen">${W.live} · <span id="here">${esc(W.here(S.here + 1))}</span></button>`) : `<span>${W.noLecture}</span>`;
  const catchBtn = live && S.late?.session === S.sync?.sessionId
    ? `<button class="catch" data-sheet="catch"><span class="sph" id="sph"></span><span>${esc(W.catchUp(S.late.min))}</span>${icon("chevR", "flip")}</button>` : "";
  const compose = live ? `<input class="field" id="note" placeholder="${W.note}" enterkeyhint="send" maxlength="2000">
        <label class="pbtn">${icon("photo")}${W.photo}<input type="file" accept="image/*" id="photo" hidden></label>` : "";
  const page0 = $("#p-live"), key = `${!!live}|${!!catchBtn}`;
  {
    const ev = [...S.lines.map((l) => ({ t: l.t_ms, l })), ...S.drops.map((d) => ({ t: d.t_ms, d }))].sort((a, b) => a.t - b.t || (a.l ? -1 : 1));
    const items = ev.map((e) => e.d ? drop(e.d) : `<li><time>${T(e.l.t_ms)}</time><div class="say" dir="auto">${esc(e.l.text)}</div></li>`).join("")
      || `<li><time></time><div class="say">${live ? W.emptyLive : W.emptyOff}</div></li>`;
    if (page0 && page0.dataset.key === key) {          // same screen: update the list and the status only (keeps what you're typing)
      $(".ttl", page0).innerHTML = `<b>${esc(S.cls.name)}</b>${status}`;
      $("#tl").innerHTML = items;
    } else {
      page("live", `<section class="page a" id="p-live" data-key="${key}" aria-label="${esc(S.cls.name)}">
      <header class="topbar"><div class="bar"><span class="circ av me">${esc(initial(S.cls.my_name))}</span>
        <div class="ttl"><b>${esc(S.cls.name)}</b>${status}</div><button class="circ" data-sheet="board" aria-label="${W.board}">${BOARD_IC}</button></div>${catchBtn}</header>
      <div class="scroll" id="scroll"><ol class="tl" id="tl">${items}</ol></div>
      ${live ? `<div class="compose">${compose}</div>` : ""}
    </section>`, "mini");
      wire();
    }
  }
  const sc = $("#scroll"); if (!keepScroll || atEnd) sc.scrollTop = sc.scrollHeight;
  fillImages($("#tl"));
}
function wire() {
  $("#photo")?.addEventListener("change", (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) addPhoto(f); });
  $("#note")?.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.value.trim()) { addNote(e.target.value.trim()); e.target.value = ""; } });
  const sp = $("#sph"); if (sp) sp.append(sphere(22).cv);
}
function drop(d) {
  const it = d.item;
  const body = it.kind === "screenshot" || /^image\//.test(it.file?.type || "") ? `<div class="pic"><img alt="${esc(it.title)}" data-path="${esc(it.file?.thumb_path || it.file?.path || "")}" data-full="${esc(it.file?.path || "")}" style="width:100%;height:100%;object-fit:cover"></div>`
    : it.kind === "link" ? `<div class="lnk"><span class="tile">${icon("link")}</span><div><b dir="auto">${esc(it.title || it.url)}</b><span>${esc(host(it.url))}</span></div></div>`
    : `<div class="note">${it.title ? `<b dir="auto">${esc(it.title)}</b>` : ""}${it.body ? `<p dir="auto">${esc(it.body)}</p>` : ""}</div>`;
  return `<li class="drop ${d.mine ? "mine" : ""}" data-drop="${d.drop_id}"><time>${T(d.t_ms)}</time><div>${body}
    <div class="by"><span class="av sm ${d.mine ? "me" : tint(d.dropped_by?.user_id)}">${esc(initial(d.dropped_by?.name))}</span><b>${esc(d.mine ? W.you : d.dropped_by?.name)}</b></div></div></li>`;
}
const host = (u) => { try { return new URL(u).host; } catch { return ""; } };
async function fillImages(root) {
  for (const img of root.querySelectorAll("img[data-path]")) {
    if (!img.dataset.path) continue;
    const url = await S.be.fileUrl(img.dataset.path) || await S.be.fileUrl(img.dataset.full);
    if (url) { img.src = url; img.onerror = async () => { if (img.dataset.full && !img.dataset.tried) { img.dataset.tried = 1; img.src = await S.be.fileUrl(img.dataset.full); } }; }
  }
}

// ── adding ───────────────────────────────────────────────────────────────────────────────────────────────────
async function addPhoto(file) {
  banner(W.sending);
  try {
    const img = await prepareImage(file, { name: "photo" });
    const r = await S.be.call("ch_live_drop", { p_session: S.sync.sessionId, p_scope: "class", p_client_id: uuid(), p_kind: "screenshot", p_title: "Photo",
      p_file_name: img.name, p_file_size: img.blob.size, p_file_type: img.type, p_source: "web", p_has_thumb: true });
    if (r.status !== "ok") throw new Error(r.status);
    await S.be.upload(r.upload_path, img.blob, img.type);
    if (r.drop.item.file?.thumb_path) await S.be.upload(r.drop.item.file.thumb_path, img.thumb, "image/jpeg").catch(() => {});
    await S.be.call("ch_item_ready", { p_item: r.drop.item.item_id });
    banner(W.added(stamp(r.drop.t_ms)), async () => { await S.be.call("ch_delete_item", { p_item: r.drop.item.item_id }); S.sync.pull(); });
  } catch (e) { banner(W.photoErr[e.code || e.message] || W.photoFail); }
}
async function addNote(text) {
  const r = await S.be.call("ch_live_drop", { p_session: S.sync.sessionId, p_scope: "class", p_client_id: uuid(), p_kind: /^https?:\/\/\S+$/.test(text) ? "link" : "note",
    ...noteParts(text), p_source: "web" }).catch(() => ({ status: "error" }));
  banner(r.status === "ok" ? W.added(stamp(r.drop.t_ms)) : W.noteFail, r.status === "ok" ? async () => { await S.be.call("ch_delete_item", { p_item: r.drop.item.item_id }); S.sync.pull(); } : null);
}
let bannerT = 0;
function banner(text, undo) {
  $(".banner")?.remove(); clearTimeout(bannerT);
  const b = h(`<div class="banner" role="status">${icon("check", "s")}<span>${esc(text)}</span>${undo ? `<button>${W.undo}</button>` : ""}</div>`);
  if (undo) $("button", b).onclick = () => { undo(); b.classList.remove("open"); };
  screen.append(b); requestAnimationFrame(() => requestAnimationFrame(() => b.classList.add("open")));
  bannerT = setTimeout(() => b.classList.remove("open"), 3200);
}

// ── sheets: the board (read-only, the same board as the desk), what transcribing means ───────────────────────
function openSheet(name, html, size = "large") {
  closeSheet(); S.sheet = name;
  const scrim = h(`<div class="scrim" data-close></div>`), sh = h(`<div class="sheet ${size}" role="dialog" aria-modal="true">${html}</div>`);
  screen.append(scrim, sh); requestAnimationFrame(() => requestAnimationFrame(() => { scrim.classList.add("open"); sh.classList.add("open"); if (size === "large") screen.classList.add("sheet-large"); }));
  return sh;
}
function closeSheet() { S.sheet = null; screen.classList.remove("sheet-large"); for (const el of screen.querySelectorAll(".scrim, .sheet")) { el.classList.remove("open"); setTimeout(() => el.remove(), 400); } }
function boardSheet() {
  const objs = S.board.map(toCanvas).filter((o) => o && o.type !== "conn");
  const W = 340, b = objs.length ? objs.reduce((a, o) => ({ x0: Math.min(a.x0, o.x), y0: Math.min(a.y0, o.y), x1: Math.max(a.x1, o.x + o.w), y1: Math.max(a.y1, o.y + o.h) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }) : null;
  const k = b ? Math.min(1, W / Math.max(1, b.x1 - b.x0)) : 1, H = b ? Math.round((b.y1 - b.y0) * k) : 120;
  const body = b ? `<div class="miniboard" style="position:relative;width:${W}px;height:${H}px;margin:var(--s-s) auto 0">${objs.map((o) => `<div class="mb ${o.type} fill-${o.fill || ""}" dir="auto"
      style="left:${Math.round((o.x - b.x0) * k)}px;top:${Math.round((o.y - b.y0) * k)}px;width:${Math.max(6, Math.round(o.w * k))}px;height:${Math.max(6, Math.round(o.h * k))}px">${esc(o.type === "pin" ? (o.item?.title || "") : o.text || "")}</div>`).join("")}</div>`
    : `<p class="fine" style="margin:var(--s-l)">${W.boardEmpty}</p>`;
  const html = `<div class="grab"></div><div class="shead"><span></span><b>${W.board}</b><button class="r" data-close>${W.done}</button></div><div class="sbody">${body}<p class="fine">${W.boardFine}</p></div>`;
  if (S.sheet === "board") { const sb = $(".sheet .sbody"); if (sb) sb.outerHTML = h(`<div>${html}</div>`).querySelector(".sbody").outerHTML; return; }
  openSheet("board", html);
}
function listenSheet() {
  const L0 = S.session?.listening;
  openSheet("listen", `<div class="grab"></div><div class="cu-head"><span class="dot"></span><b>${L0?.on ? W.lsTitle : W.noTranscript}</b></div>
    <div class="cu"><p style="font-size:15px;line-height:21px;color:var(--ink-2);margin-top:var(--s-s)">${esc(L0?.on ? W.lsBody(L0.by?.name || "") : W.lsNone)}</p>
      <ul class="rows" style="margin-top:var(--s-s)"><li>${icon("mic")}<span>${W.lsMic}</span></li></ul>
      <button class="btn block" data-close style="background:var(--well);margin-top:var(--s-m)">${W.done}</button></div>`, "inset");
}
// Catch up (only for someone who came in late; only on their phone): what happened from the start until they came in.
async function catchSheet() {
  const late = S.late; if (!late) return;
  const sh = openSheet("catch", `<div class="grab"></div>
    <div class="cu-head"><span class="sph" id="sph2"></span><b>${W.cuTitle}</b><span class="only">${icon("lock", "xs")}${W.onlyYou}</span></div>
    <div class="cu" id="cu"><p class="small" style="margin-top:var(--s-m)">${W.cuLoading}</p></div>`, "inset");
  const sp = sphere(26); $("#sph2", sh).append(sp.cv); sp.work();
  const r = await S.be.call("ch_live_catchup", { p_session: late.session, p_since: S.session?.started_at || null }).catch(() => null);
  sp.done();
  const before = (x) => (x.t_ms ?? 0) <= late.ms;
  const segs = (r?.segments || []).filter(before), drops = (r?.drops || []).filter(before);
  const pics = drops.filter((d) => d.item?.kind === "screenshot" || /^image\//.test(d.item?.file?.type || "")).length;
  const focus = r?.focus && (r.focus.title || r.focus.text || r.focus.label);
  const last = segs[segs.length - 1];
  const moments = drops.slice(-4).map((d) => `<button data-moment="${d.drop_id}">${T(d.t_ms)} · ${esc(d.item?.kind === "link" ? (d.item.title && !/^https?:/.test(d.item.title) ? d.item.title : host(d.item.url)) : d.item?.title || (d.item?.body || "").slice(0, 24) || W.photo)}</button>`).join("");
  const body = segs.length || drops.length
    ? `${focus ? `<h3>${W.cuNowH}</h3><p dir="auto">${esc(focus)}</p>` : ""}
       <h3>${W.cuBeforeH}</h3><p>${esc(W.cuCount(segs.length, pics, drops.length - pics))}</p>
       ${last ? `<h3>${W.cuLastH}</h3><p dir="auto">${esc(last.text)}</p>` : ""}
       ${moments ? `<h3>${W.cuMomentsH}</h3><div class="moments">${moments}</div>` : ""}`
    : `<p style="margin-top:var(--s-m)">${W.cuNothing}</p>`;
  const cu = $("#cu", sh); if (cu) cu.innerHTML = `${body}<p class="small">${W.cuFrom}</p><button class="btn block" data-close style="background:var(--well);margin-top:var(--s-m)">${W.done}</button>`;
}
document.addEventListener("click", (e) => {
  const s = e.target.closest("[data-sheet]");
  if (s) return ({ board: boardSheet, catch: catchSheet }[s.dataset.sheet] || listenSheet)();
  const m = e.target.closest("[data-moment]");
  if (m) { closeSheet(); const el = $(`[data-drop="${CSS.escape(m.dataset.moment)}"]`); el?.scrollIntoView({ block: "center", behavior: "smooth" }); el?.classList.add("flash"); setTimeout(() => el?.classList.remove("flash"), 1600); return; }
  if (e.target.closest("[data-close]")) closeSheet();
});
boot();
