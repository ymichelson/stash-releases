// The hub page on the REAL Stash server (docs/shared/WEB-HUB.md "Live mode"). Off unless the page is opened with
// ?live=1 (remembered in this browser; ?live=0 turns it off): then index.html swaps its made-up courses for the ones
// this browser is a member of on the server, and its Add / sticker / delete / join / leave go there. The same server
// functions as the Mac app (backend/supabase/shared.sql), so what one adds shows on the other within ~20 seconds.
// Publishable key only — row-level security guards; never a secret key (SupabaseBackend refuses one).
import { SupabaseBackend, joinCodeOf } from "./backend.js";
import { Presence, ShownTitle } from "./core.js";
import { PDFThumb } from "./pdfthumb.js";
import { noteHtml, noteWords, NOTE_CSS } from "./privacy-note.js";

// ?backend=local on this machine (127.0.0.1 / localhost only): the LOCAL Supabase of classhub/desk/stack/up.sh, for the
// end-to-end tests (classhub/desk/e2e/phone-hub.test.mjs). Its key is the Supabase CLI's fixed demo key, valid nowhere else.
const LOCAL = (() => {
  const loc = globalThis.location; if (!loc || !/^(127\.0\.0\.1|localhost)$/.test(loc.hostname)) return false;
  const q = new URLSearchParams(loc.search).get("backend");
  try { if (q === "local") sessionStorage.setItem("stash.backend", "local"); if (q === "live") sessionStorage.removeItem("stash.backend"); return sessionStorage.getItem("stash.backend") === "local"; }
  catch { return q === "local"; }
})();
export const SERVER = Object.freeze({
  url: LOCAL ? "http://127.0.0.1:54321" : "https://gvxouyoucqojpghqzuks.supabase.co",
  publishableKey: LOCAL ? "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH" : "sb_publishable_PomoWbTbDphGFReApvWYIA_GHWqam62",
  // Web push (new things + dates-card reminders): the VAPID public key once functions/push-send is deployed with its
  // keys (GO-LIVE.md Part 6). Empty = no push on the page.
  vapidPublicKey: "",
});

const KINDS = { text: "note", link: "link", image: "photo", file: "pdf" };

/** "now", "5 min", "3 h", "Wed", "12 Oct" — the strings the sheets show. */
export function agoOf(iso, now = Date.now()) {
  const s = (now - new Date(iso).getTime()) / 1000;
  if (!(s >= 60)) return "now";
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  const d = new Date(iso);
  if (s < 6 * 86400) return d.toLocaleDateString("en", { weekday: "short" });
  return d.toLocaleDateString("en", { day: "numeric", month: "short" });
}

// space_info rows → the page's "Lecturer and TA" card: people first (lecturer, TA, other), then links.
const ROLE = { lecturer: "Lecturer", ta: "Teaching assistant", other: "Staff" };
const ROLE_HE = { lecturer: "מרצה", ta: "מתרגל", other: "צוות" };
export function infoCard(rows, lang = "en") {
  const people = rows.filter(r => r.kind === "person" && r.name), order = { lecturer: 0, ta: 1, other: 2 };
  people.sort((a, b) => (order[a.role] ?? 3) - (order[b.role] ?? 3) || (a.sort ?? 0) - (b.sort ?? 0));
  const he = lang === "he";
  return {
    staff: people.map(r => ({ i: String(r.name).trim().replace(/^(prof|dr|mr|ms|mrs)\.?\s+/i, "").charAt(0).toUpperCase(), name: r.name,
      role: (he ? ROLE_HE : ROLE)[r.role] || (he ? ROLE_HE : ROLE).other, mail: r.email || "", hours: r.hours || "" })),
    links: rows.filter(r => r.kind === "link" && /^https?:\/\//i.test(r.url || "")).map(r => [r.name || hostOf(r.url), /zoom|meet\.google|teams/i.test(r.url) ? "video" : "link", r.url]),
    infoBy: "",
  };
}
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

const sizeOf = b => b > 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB";

/** A server row → the shape the page draws. Pure; `people` maps person id → name, `me` is this person's id. */
export function itemFrom(row, { people, me, lastSeen, mine = [], ME = "You", lang = "en" }) {
  const kind = KINDS[row.kind];
  if (!kind) return null;
  const it = {
    id: row.id, cid: row.client_id, live: true, kind, week: row.week ?? null,
    title: row.title || (kind === "note" ? "" : row.file_path?.split("/").pop() || ""), fileName: row.title || row.file_path?.split("/").pop() || "",
    // "mine" is decided by id, never by the name shown: an old classmate named "You" must not look like you (27 Oct review)
    own: row.added_by === me,
    by: row.added_by === me ? ME : ((n => n === ME ? `${n} (classmate)` : n)(people.get(row.added_by) || "Someone")),
    ago: agoOf(row.created_at), createdAt: row.created_at, at: row.added_by === me ? 0 : Date.parse(row.created_at) || 0,
    isNew: !!lastSeen && row.added_by !== me && new Date(row.created_at) > new Date(lastSeen),
    stickers: Object.fromEntries((row.stickers || []).map((n, i) => [i + 1, n]).filter(([, n]) => n > 0)),
    mine, filePath: row.file_path, fileType: row.file_type, pinned: !!row.pinned, thumbPath: row.thumb_path || null,
    addedBy: row.added_by, savedBy: 1 + (row.saves || 0), savedByMe: false,
  };
  if (kind === "note") it.text = row.body || row.title || "";
  if (kind === "link" && !/^https?:\/\//i.test(row.url || "")) return null;   // the server allows only http(s); check again
  // A link nobody titled gets a short name from its address (Moodle, Past exams) or none — never its domain twice (QA N1)
  if (kind === "link") { it.url = ShownTitle.cleanURL(row.url); try { it.dom = new URL(row.url).hostname.replace(/^www\./, ""); } catch { it.dom = row.url; }
    if (!it.title || /^https?:\/\//i.test(it.title) || it.title === it.dom) it.title = ShownTitle.link(row.url) || ""; }
  // IMG_20261027_093512.jpg → Photo · Tue 09:35, Lecture_03.pdf → Lecture 03 (QA N2); downloads keep the real file name
  if (kind === "photo" || kind === "pdf") it.title = ShownTitle.file(it.title, { isImage: kind === "photo", at: Date.parse(row.created_at) || Date.now(), he: lang === "he" });
  if (kind === "pdf") it.meta = `${((row.title || "").split(".").pop() || "FILE").slice(0, 5).toUpperCase()} · ${sizeOf(row.file_size || 0)}`;
  if (kind === "photo") it.meta = sizeOf(row.file_size || 0);
  if (row.due_at) {
    const d = new Date(row.due_at);
    it.due = d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) + " · " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    it.dueAt = row.due_at; it.dueTitle = row.due_title || it.title; it.dueSort = (d.getTime() - Date.now()) / 864e5;
  }
  return it;
}

/** Copies of the same thing fold into one sheet ("saved by N"; classhub ch_item_groups). Pure. `groups`: Map item id →
 *  { rep, copies, savedBy, savedByMe, items } (null when the server doesn't have it: then "saved by" = adder + saves).
 *  The shown copy gets `also` (the other people who added it, by the names this page shows) and `copies`. */
export function foldCopies(items, groups, nameOf = () => null) {
  if (!groups) return items;
  const byId = new Map(items.map(i => [i.id, i])), out = [];
  for (const it of items) {
    const g = groups.get(it.id);
    if (!g) { it.savedBy = 1; it.copies = 1; it.also = []; out.push(it); continue; }
    const here = g.items.filter(id => byId.has(id)), show = here.includes(g.rep) ? g.rep : here[0];
    it.savedBy = g.savedBy; it.savedByMe = g.savedByMe;
    if (it.id !== show) continue;   // another copy of what's shown
    it.copies = here.length;
    it.also = [...new Set(here.filter(id => id !== it.id).map(id => byId.get(id)).filter(o => o.addedBy !== it.addedBy).map(o => nameOf(o)).filter(Boolean))];
    it.foldedIds = here;
    out.push(it);
  }
  return out;
}

/** The WhatsApp message for an item or an invite, in the page's language (the link comes from the server). */
export function waText(kind, { title = "", course = "", url = "" }, lang = "en") {
  const t = String(title || "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (lang === "he") return kind === "invite" ? `הצטרפו ל${/^[A-Za-z0-9]/.test(course) ? "־" : ""}${course} ב־Stash: כל מה שהכיתה שומרת, במקום אחד. נפתח בדפדפן: ${url}`
    : `${t ? t + " — " : ""}ראו מה הכיתה שמרה ב${/^[A-Za-z0-9]/.test(course) ? "־" : ""}${course}: ${url}`;
  return kind === "invite" ? `Join ${course} on Stash: everything the class saves, in one place. Opens in the browser: ${url}`
    : `${t ? t + " — " : ""}see what the class saved in ${course}: ${url}`;
}

export async function startLive(hub) {
  const { S, esc, ic, say, render, course, openPanel, closeAll, ME, store } = hub;
  const backend = new SupabaseBackend(SERVER);
  const spaces = new Map();   // course id → { people: Map, lastSeen, mineStickers }
  let timer = null, busy = false;
  let looksOn = null;         // profile colours/photos: null = not known yet, false = the server doesn't have them yet

  const failText = e => {
    const m = String(e?.message || e);
    if (e?.code === "unreadable_picture") return m;
    if (/Failed to fetch|NetworkError|offline|Load failed/i.test(m)) return "No connection. Try again when you’re back online.";
    if (/slow down/i.test(m)) return "You’ve shared a lot in the last hour. Try again a bit later.";   // the limits are per hour, not per minute
    return m;
  };
  const sig = c => [...c.items, ...c.files].map(i => `${i.id}|${JSON.stringify(i.stickers)}|${i.week}|${i.title}|${i.sending ? 1 : 0}|${i.savedBy}|${i.copies ?? 1}`).join(",") + `#${c.people}`;

  function block(html) { S.liveBlock = () => { document.title = "Stash"; hub.$("#course").innerHTML = html; hub.$("#bottombar").style.display = "none"; }; render(); }

  // ——— loading the courses ———
  async function load() {
    block(`<div class="course-top" aria-busy="true" aria-label="Loading your courses"><div class="sk sk-title sk-pulse"></div><div class="sk sk-line sk-pulse"></div><div class="sk sk-strip sk-pulse"></div></div>
      <section class="block" aria-hidden="true"><div class="sk sk-line sk-pulse" style="width:22%;margin:0 0 14px"></div><div class="grid">${"<div class='sk sk-sheet sk-pulse'></div>".repeat(4)}</div></section>`);
    try { await backend.signIn(); await refreshSpaces(true); await live.profile.load().catch(() => {}); }
    catch (e) { return block(`<div class="empty" style="padding-top:12vh"><h2>Can’t reach Stash right now</h2><p>${esc(failText(e))}</p><div class="acts"><button class="btn primary" data-act="live-retry">Try again</button></div></div>`); }
    S.liveBlock = null;
    S.current = S.courses.some(c => c.id === S.current) ? S.current : S.courses[0]?.id;
    restoreWaiting();
    render();
    sendWaiting();
    // the app layer's "Add this to which course?" (Share Target) needs the real courses, which arrive only now
    window.StashPWA?.setCourses?.(S.courses.map(c => ({ id: c.id, name: c.name, space: c.id })));
    const want = new URLSearchParams(location.search).get("code");
    if (want) lookup(want);
    schedule();
  }

  async function refreshSpaces(first) {
    // A class made on the Mac ("Create a class") is shown like a course: the Mac adds to it directly.
    const mine = (await backend.mySpaces()).filter(s => !s.deleted_at && (s.kind === "course" || s.kind === "class"));
    const old = new Map(S.courses.map(c => [c.id, c]));
    const next = mine.map(sp => {
      const c = old.get(sp.id) ?? { id: sp.id, items: [], files: [], weekTitles: {}, names: [], people: 1, invite: "", week: 1, lastVisit: "", uni: "", shelf: null };
      return Object.assign(c, { name: sp.name, code: sp.course_code || "", term: sp.term || "", termStarts: sp.term_starts || null, cover: (sp.cover ?? 0) % 10, purged: sp.purged_seq || 0 });
    });
    S.courses = next;
    await Promise.all(next.map(c => syncSpace(c, !old.has(c.id))));
  }

  // light = after a poke: only the changes (one request); names, week titles, the code and your own stickers wait for the
  // 15 s check, unless someone new adds something (a busy class pokes every few seconds — docs/shared/STRESS-2026-10-26.md).
  async function syncSpace(c, initial, light = false) {
    const before = sig(c);
    let st = spaces.get(c.id);
    if (!st) { st = { people: new Map(), lastSeen: null, mineStickers: new Map() }; spaces.set(c.id, st); }
    if (initial) { try { st.lastSeen = await backend.seen(c.id, true); } catch {} }
    if (!light || !st.loaded) { await syncMeta(c, st); light = false; }
    const cur0 = backend.cursors.get(c.id);
    const res = await backend.catchUp(c.id, c.purged);
    res.moved = backend.cursors.get(c.id) !== cur0;   // anything changed (a save counts too): "saved by N" is asked again
    if (light && res.arrivals.some(r => !st.people.has(r.added_by))) await syncMeta(c, st);
    return syncItems(c, st, res, initial, before, light);
  }

  async function syncMeta(c, st) {
    const [members, titles, stick, events, info] = await Promise.all([
      backend.people(c.id).catch(() => []), backend.weekTitles(c.id).catch(() => new Map()), backend.myStickers(c.id).catch(() => new Map()),
      backend.calendar(c.id).catch(() => null), backend.courseInfo(c.id).catch(() => null)]);
    if (events) c.events = events;   // the course calendar: Essentials and Coming up read it (dates-ui.js adds to it)
    if (info) Object.assign(c, infoCard(info, hub.lang));   // lecturer, TA, office hours, links (the Mac's Class card; launch QA B4)
    st.people = new Map(members.map(p => [p.person_id, p.display_name]));
    st.myName = members.find(p => p.person_id === backend.me)?.display_name ?? null;
    st.mineStickers = stick;
    c.people = Math.max(1, members.length);
    c.allNames = members.filter(p => p.person_id !== backend.me).map(p => ({ name: p.display_name, role: p.role }));
    c.names = c.allNames.map(p => p.name).slice(0, 2);
    c.myName = members.find(p => p.person_id === backend.me)?.display_name || "";
    c.myRole = members.find(p => p.person_id === backend.me)?.role || "member";
    if (looksOn !== false) {   // colour or photo per person (migration 20261026_shared_profile); keyed by the name the page shows
      const lk = await backend.looks(c.id).catch(() => undefined);
      if (lk === null) looksOn = false;
      else if (lk) { looksOn = true; c.looks = new Map(members.filter(p => lk.has(p.person_id) && (p.person_id === backend.me || p.display_name !== ME)).map(p => [p.person_id === backend.me ? ME : p.display_name, lk.get(p.person_id)])); }
    }
    const owner = members.find(p => p.role === "owner");
    c.owner = owner ? (owner.person_id === backend.me ? ME : owner.display_name) : "";
    c.weekTitles = Object.fromEntries([...titles]);
    if (!st.invited) await loadInvite(c, st);
    st.loaded = true;
  }

  /** Your invite for this course: the personal link (joins through it are credited to you) and the class code to read
   *  out. ch_invite without a channel only looks; the old invite_code when the server doesn't have the new API. */
  async function loadInvite(c, st = spaces.get(c.id)) {
    try {
      const r = await backend.invite(c.id);
      if (r?.status === "not_allowed") { c.mayInvite = false; }
      else if (r) { c.invite = r.code || c.invite; c.inviteUrl = r.url || ""; c.inviteLink = r.link_code || ""; c.mayInvite = true; }
      const s = await backend.inviteStats(c.id).catch(() => null);
      if (s) c.joinedViaMe = s.joined_via_me || 0;
    } catch (e) {
      if (!e.missing) { if (st) st.invited = true; return; }
      try { c.invite = (await backend.inviteCode(c.id))?.code || c.invite; } catch { /* a member who may not invite */ }
    }
    if (st) st.invited = true;
  }

  async function syncItems(c, st, res, initial, before, light) {
    const rows = [...res.materials.values()].filter(r => r.ready && !r.hidden && !r.deleted_at)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    if (!light || res.moved || st.groups === undefined) st.groups = await backend.itemGroups(c.id).catch(() => st.groups ?? null);
    const all = foldCopies(rows.map(r => itemFrom(r, { people: st.people, me: backend.me, lastSeen: st.lastSeen, mine: st.mineStickers.get(r.id) || [], ME, lang: hub.lang })).filter(Boolean),
                           st.groups, o => o.by);

    const weeks = all.map(i => i.week).filter(w => w != null);
    const weekNow = weeks.length ? Math.max(...weeks) : 1;
    c.week = initial ? weekNow : Math.max(c.week, weekNow);
    for (const i of all) i.week ??= c.week;
    c.weekTitles[c.week] ??= "";

    await signImages(all);
    const known = new Map([...c.items, ...c.files].map(i => [i.id, i]));
    const sending = c.items.filter(i => i.sending && i.live);
    for (const o of sending) { const m = all.find(x => x.cid === o.cid); if (m) { o.id = m.id; o.sending = false; } }   // the row got here before the upload call returned
    const stillSending = sending.filter(o => o.sending);
    const keep = i => { const o = known.get(i.id); if (!o) return i; return Object.assign(o, { stickers: i.stickers, mine: light ? o.mine : i.mine, title: i.title, text: i.text, week: i.week, ago: i.ago, src: o.src || i.src, thumb: o.thumb || i.thumb, due: i.due, dueAt: i.dueAt, dueTitle: i.dueTitle, dueSort: i.dueSort, pinned: i.pinned,
      savedBy: i.savedBy, savedByMe: i.savedByMe || o.savedByMe, also: i.also, copies: i.copies, foldedIds: i.foldedIds }); };
    const arrivals = initial ? [] : all.filter(i => !known.has(i.id) && !sending.some(o => o.cid === i.cid));
    c.items = [...stillSending, ...all.filter(i => !i.pinned).map(keep)];
    c.files = all.filter(i => i.pinned).map(keep);
    return { arrivals, removed: res.removed, changed: before !== sig(c) };
  }

  async function signImages(items) {
    // photos: the picture; PDFs: their first-page thumbnail when the adder made one (Mac or this page)
    const need = items.filter(i => (i.kind === "photo" && i.filePath && !i.src) || (i.kind === "pdf" && i.thumbPath && !i.thumb));
    if (!need.length) return;
    try {
      const { data } = await (await backend.client()).storage.from("spaces").createSignedUrls(need.map(i => i.kind === "pdf" ? i.thumbPath : i.filePath), 3600);
      for (const d of data || []) {
        const i = need.find(x => (x.kind === "pdf" ? x.thumbPath : x.filePath) === d.path);
        if (i && d.signedUrl) { if (i.kind === "pdf") i.thumb = d.signedUrl; else i.src = d.signedUrl; }
      }
    } catch { /* the sheet shows without its picture; the next check tries again */ }
  }

  // ——— staying up to date (every 15 s while the page is open; a refresh when you come back to it) ———
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(async () => { if (!document.hidden) { await sendWaiting(); await poll(); } schedule(); }, document.hidden ? 120_000 : 15_000);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && S.courses.length) poll(); });

  async function poll({ only = null, light = false } = {}) {
    if (busy || hub.$(".panel")) { if (light) pokeMissed = true; return; }   // never redraw under an open sheet
    busy = true;
    try {
      const cur = course();
      for (const c of [...S.courses]) {
        if (only && c.id !== only) continue;
        const { arrivals, removed, changed } = await syncSpace(c, false, light);
        if (c !== cur || S.view !== "course") { if (changed) hub.renderSide(); continue; }
        const grid = hub.$("#grid-now");
        const fly = c.items.filter(i => arrivals.some(a => a.id === i.id));
        if (fly.length && !removed.length && grid && fly.every(i => i.week === c.week)) {
          c.items = c.items.filter(x => !fly.includes(x));
          for (const i of fly.reverse()) hub.addItem(i);       // flies in with "Omer added …"
          hub.renderSide();
        } else if (changed) render();
      }
    } catch { /* offline: the next check tries again */ }
    busy = false;
    if (pokeMissed) { pokeMissed = false; poke(); }
  }

  // ——— instant: the server pokes the course on screen when something in it changes (shared.sql space_broadcast) ———
  // A burst of pokes (five people adding at once; a photo pokes twice) becomes one light check, at most one every
  // 1.5 s; the 15 s check above stays as the safety net (no socket, other courses' badges).
  let pokeTimer = null, pokeLast = 0, pokeMissed = false, pokeStop = null, pokeFor = null;
  function poke() {
    if (pokeTimer || !pokeFor) return;
    pokeTimer = setTimeout(async () => { pokeTimer = null; pokeLast = Date.now(); await poll({ only: pokeFor, light: true }); },
                           Math.max(250, 1500 - (Date.now() - pokeLast)));
  }
  function followPokes(c) {
    const want = c && !document.hidden ? c.id : null;
    if (want === pokeFor) return;
    pokeStop?.then(stop => stop?.()); pokeStop = null; pokeFor = want;
    if (want) pokeStop = backend.pokes(want, poke).catch(() => null);   // no Realtime: the 15 s check still runs
  }

  // ——— who's here now (Realtime Presence on the course channel; docs/shared/PRESENCE-REMINDERS.md) ———
  // Only in the course on screen, only while the page is in front: hidden or closed = gone at once. "Show me as here"
  // off = this device sends nothing (it still sees who's here). People you hid are never shown.
  let here = null, hereFor = null, hereBusy = Promise.resolve();
  const hides = new Map();   // course → people you hid there (both ways: then this device sends nothing in that course)
  const myPayload = id => Presence.payload(backend.me, spaces.get(id)?.myName, null, hub.showHere(), (hides.get(id)?.size ?? 0) > 0);
  let sent = "";
  function followHere(c) {
    const want = c && !document.hidden ? c.id : null;
    if (want === hereFor) {   // same course: send again only when what we send changed (a render is not news)
      const p = want ? myPayload(want) : null, key = JSON.stringify(p);
      if (here && key !== sent) { sent = key; here.set(p); }
      return;
    }
    hereFor = want;
    hereBusy = hereBusy.then(async () => {
      here?.stop(); here = null;
      for (const x of S.courses) if (x.present?.length) { x.present = []; }
      hub.renderPresence();
      if (!want || hereFor !== want) return;
      try {
        const hidden = await backend.myHides(want).catch(() => new Set());
        hides.set(want, hidden);
        const h = await backend.here(want, myPayload(want), state => {
          const cc = S.courses.find(x => x.id === want); if (!cc) return;
          cc.present = Presence.people(state, { me: backend.me, members: spaces.get(want)?.people ?? new Map(), hidden });
          if (course()?.id === want) hub.renderPresence();
        });
        if (hereFor === want) here = h; else h.stop();
        sent = JSON.stringify(myPayload(want));
      } catch { /* no Realtime: no circles; everything else works */ }
    });
  }
  const opened = new Set();
  const noteOpened = c => {
    if (!c?.id || opened.has(c.id)) return; opened.add(c.id);
    const day = new Date().toDateString(), seen = store.get("opened", {});
    if (seen[c.id] === day) return;
    store.set("opened", { ...Object.fromEntries(Object.entries(seen).filter(([, d]) => d === day)), [c.id]: day });
    backend.track(c.id, "class_opened");
  };
  hub.hooks.course = c => { followHere(c); followPokes(c); noteOpened(c); };
  hub.hooks.showHere = () => followHere(S.view === "class" ? null : course());
  document.addEventListener("visibilitychange", () => { const c = S.view === "class" ? null : course(); followHere(c); followPokes(c); });
  addEventListener("pagehide", () => { here?.set(null); });
  if (SERVER.vapidPublicKey) hub.pwa?.(P => P.configure({ vapidPublicKey: SERVER.vapidPublicKey, pushSave: r => backend.savePush(r), pushDelete: e => backend.deletePush(e) }));
  hub.hooks.reminders = (c, on) => { backend.setReminders(c.id, on).catch(() => { /* the server switch isn't there yet: kept on this device */ }); };

  // ——— the page's actions ———
  async function send(it, c, wk, due) {
    const tmp = it.id;
    try {
      let row;
      if (it.kind === "pdf" && it.file && it.thumbBlob === undefined) {   // the real first page (launch QA S4), shown at once on your sheet
        it.thumbBlob = await PDFThumb.make(it.file).catch(() => null);
        if (it.thumbBlob) { it.thumb = URL.createObjectURL(it.thumbBlob); const el = hub.$(`.sheet[data-id="${CSS.escape(it.id)}"]`); if (el) el.outerHTML = hub.sheet(it); }
      }
      if (it.kind === "photo" || it.kind === "pdf") row = await backend.shareFile(c.id, it.file, null, it.cid, undefined, it.title, it.thumbBlob || null);
      else if (it.kind === "link") row = await backend.share(c.id, { kind: "link", title: it.title, url: it.url }, null, it.cid);
      else row = await backend.share(c.id, { kind: "text", body: it.text }, null, it.cid);
      if (!row?.id) throw new Error("The server didn’t answer.");
      if (it.cancelled) { await backend.remove(row.id); c.items = c.items.filter(x => x !== it); return; }
      if (wk && wk !== c.week) await backend.moveToWeek(row.id, wk).catch(() => {});
      if (due) await backend.setDue(row.id, new Date(due).toISOString(), it.dueTitle || null).catch(() => {});
      if (c.items.some(x => x !== it && x.id === row.id)) { c.items = c.items.filter(x => x !== it); render(); return; }   // a check got there first
      if (S.undo === tmp) S.undo = row.id;
      it.id = row.id; it.sending = false; it.ago = "now";
      const el = hub.$(`.sheet[data-id="${CSS.escape(tmp)}"]`);
      if (el) el.outerHTML = hub.sheet(it); else render();
    } catch (e) {
      if (!it.cancelled && noConnection(e)) { wait(it, c, wk, due); return; }   // offline: keep it, send it when the connection is back
      c.items = c.items.filter(x => x !== it); render();
      say(`<span>${ic("warn", "s")}</span><span>Couldn’t send “${esc(it.title || "your note")}”. ${esc(failText(e))}</span>`, 7000);
    } finally { if (!waiting.some(w => w.it === it)) saveWaiting(); }
  }

  // ——— waiting to send (27 Oct launch QA, B1): something added without a connection stays on the page as "Waiting to
  // send" and goes by itself when the connection is back (same client id, so a retry never makes a second copy). Notes
  // and links are also kept in this browser, so closing the page doesn't lose them; a file waits while the page is open.
  const noConnection = e => !navigator.onLine || /Failed to fetch|NetworkError|Load failed|network ?error|ERR_INTERNET/i.test(String(e?.message || e));
  const waiting = [];   // { it, c, wk, due }
  function saveWaiting() {
    const keep = waiting.filter(w => w.it.kind === "note" || w.it.kind === "link")
      .map(w => ({ course: w.c.id, wk: w.wk ?? null, due: w.due ?? null, it: { id: w.it.id, cid: w.it.cid, kind: w.it.kind, title: w.it.title, text: w.it.text, url: w.it.url, dom: w.it.dom, week: w.it.week } }));
    store.set("outbox", keep);
  }
  function wait(it, c, wk, due) {
    it.sending = true; it.live = true;   // the page has put (or is about to put) its sheet up: it only changes to "Waiting to send"
    if (!waiting.some(w => w.it === it)) waiting.push({ it, c, wk, due });
    saveWaiting();
    const el = hub.$(`.sheet[data-id="${CSS.escape(it.id)}"]`); if (el) el.outerHTML = hub.sheet(it);
  }
  let flushing = false;
  async function sendWaiting() {
    if (flushing || !waiting.length || !navigator.onLine) return;
    flushing = true;
    let sent = 0;
    try {
      for (const w of [...waiting]) {
        waiting.splice(waiting.indexOf(w), 1);
        const c = S.courses.find(x => x.id === w.c.id) || w.c;
        if (!S.courses.includes(c)) continue;             // you left that course meanwhile
        await send(w.it, c, w.wk, w.due);
        if (waiting.some(x => x.it === w.it)) break;      // still no connection: try again later
        if (!w.it.sending) sent++;
      }
    } finally { flushing = false; saveWaiting(); }
    if (sent) say(`<span>${ic("check", "s")}</span><span>${sent === 1 ? "Sent what you added while offline." : `Sent the ${sent} things you added while offline.`}</span>`, 3500);
  }
  function restoreWaiting() {   // from an earlier visit that ended offline
    for (const w of store.get("outbox", []) || []) {
      const c = S.courses.find(x => x.id === w.course);
      if (!c || !w.it?.cid || c.items.some(x => x.cid === w.it.cid)) continue;
      const it = { ...w.it, by: ME, ago: "now", stickers: {}, mine: [], live: true, sending: true };
      c.items.unshift(it); waiting.push({ it, c, wk: w.wk, due: w.due });
    }
  }
  addEventListener("online", () => { S.online = true; sendWaiting(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) sendWaiting(); });

  /** This browser keeps nothing: sign-in, saved state, unsent drafts, things shared in from other apps, kept files
   *  (a shared phone; 27 Oct review). After Forget and Delete my data. */
  async function wipeBrowser() {
    try { await (await backend.client()).auth.signOut(); } catch { /* quiet */ }
    for (const k of Object.keys(localStorage)) if (k.startsWith("stash.web") || k.startsWith("sb-") || k === "hub.outbox") localStorage.removeItem(k);
    waiting.length = 0;
    try { indexedDB.deleteDatabase("stash-pwa"); } catch { /* quiet */ }
    try { await caches?.delete("stash-hub-files-1"); } catch { /* quiet */ }
    S.courses = []; closeAll(true); render();
  }

  const live = {
    send, sendWaiting,
    backend,   // "Bring in your WhatsApp group" (import-ui.js) adds through the same calls
    setDue: (it, at, title) => backend.setDue(it.id, new Date(at).toISOString(), title),   // "Add to Essentials?" (essentials-ui.js)
    /** "Found 6 dates — add them?" → Add (dates-ui.js): the ticked rows, already in import_events' shape. */
    async importDates(c, events) { await backend.importEvents(c.id, events); c.events = await backend.calendar(c.id).catch(() => c.events); },
    /** "Here's what I found" → Add: a person or a link for Course info (set_info), unless it's already there. */
    async saveInfo(c, entries) {
      const have = await backend.courseInfo(c.id).catch(() => []);
      let sort = Math.max(0, ...have.map(e => e.sort ?? 0)), n = 0;
      for (const e of entries) {
        if (have.some(h => (e.kind === "person" ? h.name?.toLowerCase() === e.name.toLowerCase() : h.url === e.url))) continue;
        await backend.saveInfo(c.id, { ...e, sort: ++sort }); n++;
      }
      return n;
    },
    async sticker(it, sid, on) { try { await backend.sticker(it.id, sid, on); } catch (e) { say(`<span>${esc(failText(e))}</span>`, 4000); } },
    async remove(it) {
      const w = waiting.findIndex(x => x.it === it);
      if (w >= 0) { waiting.splice(w, 1); saveWaiting(); return; }   // never sent: nothing to delete on the server
      if (it.sending) { it.cancelled = true; return; }
      try { await backend.remove(it.id); } catch (e) { say(`<span>${esc(failText(e))}</span>`, 4000); }
    },
    async report(id) { try { await backend.report(id, null); } catch { /* quiet */ } },
    /** Save = keep it (counted on the server, and in "saved by N" for every copy). Quiet if the server says no. */
    async keep(it) {
      if (!it || it.savedByMe || it.sending) return;
      it.savedByMe = true; it.savedBy = (it.savedBy || 1) + 1;
      try { const r = await backend.saveItem(it.id, true); if (r?.status === "slow_down") { it.savedByMe = false; it.savedBy--; } }
      catch { it.savedByMe = false; it.savedBy--; }
    },
    /** The WhatsApp message for one item: your item link (classmates land on it; joining through it credits you).
     *  channel = "whatsapp" when the button is pressed (a content-free count); left out it only looks. */
    async itemShare(it, c, channel) {
      if (!it?.id || it.sending) return null;
      const r = await backend.itemLink(it.id, channel).catch(() => null);
      return r?.url ? waText("item", { title: it.kind === "note" ? String(it.text || "").split("\n")[0] : it.title, course: c?.name || "", url: r.url }, hub.lang) : null;
    },
    /** The WhatsApp invite: your personal link. channel = the button pressed (counted as invite_sent). */
    async inviteShare(c, channel) {
      if (channel) backend.invite(c.id, channel).catch(() => {});
      if (!c.inviteUrl) await loadInvite(c);
      return c.inviteUrl ? waText("invite", { course: c.name, url: c.inviteUrl }, hub.lang) : null;
    },
    loadInvite: c => loadInvite(c),
    async newCode(c) {
      try { const r = await backend.invite(c.id, undefined, true); if (r?.status === "slow_down") throw new Error("slow down"); c.inviteUrl = r?.url || c.inviteUrl; c.inviteLink = r?.link_code || c.inviteLink; return r?.code || c.invite; }
      catch (e) { if (!e.missing) { say(`<span>${esc(failText(e))}</span>`, 4000); return c.invite; } }
      try { return (await backend.inviteCode(c.id, true))?.code || c.invite; } catch (e) { say(`<span>${esc(failText(e))}</span>`, 4000); return c.invite; }
    },
    async leave(c) {
      try { await backend.leave(c.id); } catch (e) { say(`<span>${esc(failText(e))}</span>`, 4000); return; }
      S.courses = S.courses.filter(x => x !== c); S.current = S.courses[0]?.id; closeAll(true); render();
    },
    async forget() {
      for (const c of [...S.courses]) { try { await backend.leave(c.id); } catch { /* already out */ } }
      await wipeBrowser();
    },
    // ——— Your data (Profile → Download my data / Delete my data; shared.sql export_me / delete_me) ———
    myData: {
      exportMe: () => backend.exportMe(),
      /** Erases this person on the server, then this browser forgets everything, like Forget. Returns delete_me's answer. */
      async erase() {
        const r = await backend.deleteMe();
        await wipeBrowser();
        return r;
      },
    },
    /** Open (or save) a file or photo: a signed link that works for 10 minutes, never a public one.
     *  iPhone: Save hands the file to the share sheet ("Save to Files", "Save Image"); a download link there only opens it. */
    async open(it, download, share = true) {
      if (!it?.filePath) return;
      if (download && share && hub.shareSave()) return shareFile(it);
      const tab = download ? null : window.open("about:blank", "_blank");   // opened inside the tap, or iPhone blocks it
      if (tab) tab.opener = null;   // the file's page can't navigate this one
      try {
        const url = await backend.fileURL(it.filePath);
        if (!download) { if (tab) tab.location.href = url; else location.href = url; return; }
        const blob = await (await fetch(url)).blob();
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = it.fileName || it.title || "file"; document.body.append(a); a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
        say(`<span>Saved to this device.</span>`, 2000);
      } catch (e) { tab?.close(); say(`<span>${esc(failText(e))}</span>`, 4000); }
    },
    lookup,
    // ——— Profile (optional): profile-ui.js ———
    profile: {
      /** Your colour/photo; sets S.looksOn (false while the server doesn't have looks yet). */
      async load() {
        const look = await backend.myLook().catch(() => null);
        S.looksOn = look !== null && looksOn !== false; S.myLook = look && (look.color != null || look.photo) ? look : null;
        return S.myLook;
      },
      async setLook(color, photo) {
        await backend.setMyLook(color, photo);
        S.myLook = color != null || photo ? { color, photo } : null;
        for (const c of S.courses) { c.looks ??= new Map(); if (S.myLook) c.looks.set(ME, S.myLook); else c.looks.delete(ME); }
        render();
      },
      /** Rename in every course (only = one course id). Returns [{name, ok, taken}] per course touched. */
      async rename(name, ids) {
        const out = [];
        for (const id of ids) {
          const c = S.courses.find(x => x.id === id); if (!c) continue;
          try { await backend.setMyName(id, name); c.myName = name; out.push({ name: c.name, ok: true }); }
          catch (e) { out.push({ name: c.name, ok: false, taken: e.code === "23505" || /pick another name|duplicate/i.test(e.message) }); }
        }
        if (out.some(r => r.ok)) { store.set("liveName", name); await refreshSpaces(false).catch(() => {}); render(); }
        return out;
      },
      pairCode: () => backend.pairCode(),
      /** Typing another device's code: this browser becomes that person (its courses move over). */
      async claim(code) {
        const status = await backend.link(code);
        if (status === "linked") {
          await backend.whoAmI(); backend.cursors.clear(); backend.materials.clear(); spaces.clear(); looksOn = null;
          await refreshSpaces(true); await live.profile.load();
          S.current = S.courses.some(c => c.id === S.current) ? S.current : S.courses[0]?.id; render();
        }
        return status;
      },
    },
  };

  // ——— Save on iPhone: the share sheet with the file itself ———
  // Safari only lets share() run straight after a tap, so the file is fetched when its sheet opens (prepare) and is
  // usually ready by the time Save is tapped; if not, it's fetched then and a second tap shares it.
  const files = new Map();   // item id → Promise<File>
  function prepare(it) {
    if (!it?.filePath) return null;
    if (!files.has(it.id)) {
      const p = (async () => {
        const blob = await (await fetch(await backend.fileURL(it.filePath))).blob();
        const ext = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic", "image/webp": "webp" }[blob.type];
        const base = it.fileName || it.title || "file", name = ext && !/\.[a-z0-9]{2,5}$/i.test(base) ? `${base}.${ext}` : base;
        return new File([blob], name, { type: blob.type || "application/octet-stream" });
      })();
      p.catch(() => files.delete(it.id));   // a failed fetch is tried again on the next tap
      files.set(it.id, p);
    }
    return files.get(it.id);
  }
  async function shareFile(it) {
    let file;
    try { file = await prepare(it); } catch (e) { say(`<span>${esc(failText(e))}</span>`, 4000); return; }
    if (!navigator.canShare?.({ files: [file] })) return live.open(it, true, false);
    try { await navigator.share({ files: [file] }); }
    catch (e) {
      if (e?.name === "AbortError") return;   // closed the share sheet: nothing to say
      if (e?.name === "NotAllowedError") return say(`<span>Ready — tap <b>Save to Files</b> again.</span>`, 4000);
      say(`<span>${esc(failText(e))}</span>`, 4000);
    }
  }
  hub.hooks.openItem = (it, panel) => {
    if (hub.shareSave() && it.filePath) prepare(it)?.catch(() => {});
    // WhatsApp: your item link replaces the page address as soon as the server answers (the tap itself is counted)
    live.itemShare(it, it._c).then(text => {
      const a = text && panel?.querySelector(`[data-act="wa-item"][data-id="${CSS.escape(it.id)}"]`);
      if (a) a.href = `https://wa.me/?text=${encodeURIComponent(text)}`;
    });
  };

  // ——— joining (classhub/invite: ch_invite_preview + ch_join) ———
  // A class code (6) or someone's personal / item link (8): the card says who invited you; joining credits them.
  // Members who open an item link land on that item.
  const query = id => { const q = new URLSearchParams(location.search), keep = new URLSearchParams();
    for (const k of ["lang", "live", "backend"]) if (q.get(k)) keep.set(k, q.get(k));
    keep.set("c", id); return "?" + keep.toString(); };
  const joinWhy = { expired: "This invite has expired. Ask for a new one.", closed: "That course isn’t taking new people.",
    full: "This course is full.", not_found: "That code doesn’t match a course. Check it and try again.", slow_down: "Too many tries. Wait a few minutes and try again." };
  // The class privacy note (privacy-note.js): its styles once, then it sits on every join card.
  if (!document.getElementById("pn-css")) { const st = document.createElement("style"); st.id = "pn-css"; st.textContent = NOTE_CSS; document.head.append(st); }
  async function lookup(raw) {
    const code = joinCodeOf(raw);
    let p = null;
    if (code) { try { p = await backend.invitePreview(code); } catch (e) { say(`<span>${esc(failText(e))}</span>`, 5000); return; } }
    if (p?.already_member && p.space_id) {
      if (!S.courses.some(x => x.id === p.space_id)) await refreshSpaces(false).catch(() => {});
      S.current = p.space_id; closeAll(true); history.replaceState(null, "", query(p.space_id)); render();
      if (p.item_id) setTimeout(() => hub.openItem?.(p.item_id), 0);
      return;
    }
    if (!p || p.status !== "ok") {
      return openPanel(`${hub.head("Join a course")}<div class="p-body"><p style="margin:0;color:var(--ink2)">${esc(joinWhy[p?.status] || joinWhy.not_found)}</p></div>`, { w: 420, label: "Join a course" });
    }
    // ch_invite_preview gives a rough size ("under 10", "10+", "50+", "200"); the old preview an exact count
    const people = typeof p.people === "number" ? `${p.people} ${p.people === 1 ? "person" : "people"}` : p.people === "under 10" ? "Fewer than 10 people" : p.people ? `${p.people} people` : "";
    openPanel(`${hub.head(`Join ${esc(p.name)}?`)}<form data-live-join="${esc(code)}" style="display:flex;flex-direction:column;flex:1 1 auto;min-height:0"><div class="p-body" style="min-height:0">
      ${p.inviter ? `<p class="join-by" style="margin:0 0 6px;color:var(--ink)"><span>Invited by</span> <b><bdi>${esc(p.inviter)}</bdi></b></p>` : ""}
      <p style="margin:0 0 14px;color:var(--ink2)">${[people && `<span>${esc(people)}</span>`, p.owner && `<span>Started by</span> <bdi>${esc(p.owner)}</bdi>`, p.needs_approval && "<span>The owner approves new people</span>"].filter(Boolean).join(" · ")}</p>
      ${p.shared_item ? `<p style="margin:0 0 14px;color:var(--ink2)">Join to see what they shared.</p>` : ""}
      <div class="field" style="margin-top:0"><label for="f-name">Your name in this course</label><input class="input" id="f-name" name="name" maxlength="40" value="${esc(store.get("liveName", ""))}" autocomplete="given-name" autofocus required></div>
      ${noteHtml(hub.lang)}
      <p class="live-err" role="alert" style="color:var(--ink2);font-size:13px;margin:10px 0 0"></p></div>
      <div class="p-foot"><button class="btn quiet" type="button" data-act="close">Cancel</button><span class="grow"></span><button class="btn primary" type="submit" data-agree="privacy-note"><span lang="${hub.lang === "he" ? "he" : "en"}">${esc(noteWords(hub.lang).join)}</span></button></div></form>`, { w: 420, label: `Join ${p.name}` });
  }

  document.addEventListener("submit", async e => {
    const f = e.target.closest("[data-live-join]"); if (!f) return;
    e.preventDefault();
    const name = String(new FormData(f).get("name") || "").trim(), err = hub.$(".live-err", f);
    if (!name) return;
    const btn = hub.$('button[type="submit"]', f); btn.disabled = true;
    try {
      const r = await backend.joinBy(f.dataset.liveJoin, name, new URLSearchParams(location.search).get("via") === "qr" ? "qr" : "link");
      const msg = { name_taken: "Someone in this course already uses that name. Try another.", bad_name: "Pick another name.", slow_down: "Too many tries. Wait a few minutes and try again.",
                    full: "This course is full.", blocked: "You can’t join this course.", expired: "That code has expired.", closed: "That course isn’t taking new people.", not_found: "That code doesn’t match a course." };
      if (r?.status === "joined" || r?.status === "already" || r?.status === "waiting") {
        store.set("liveName", name);
        if (store.get("profileHint", "") !== "done") store.set("profileHint", "show");   // "Make it yours · Profile", once
        if (r.status === "waiting") { closeAll(); say(`<span>${ic("check", "s")}</span><span>Asked to join. You’ll be in once the owner says yes.</span>`, 6000); return; }
        await refreshSpaces(false);
        S.current = r.space_id; store.set("course", S.current); S.welcome = r.status === "joined";
        closeAll(true); history.replaceState(null, "", query(S.current)); render();
        // joined through an item link: show that item
        const p = await backend.invitePreview(f.dataset.liveJoin).catch(() => null);
        if (p?.item_id) hub.openItem?.(p.item_id);
        return;
      }
      err.textContent = msg[r?.status] || "Something went wrong. Try again."; btn.disabled = false;
    } catch (ex) { err.textContent = failText(ex); btn.disabled = false; }
  });
  document.addEventListener("click", e => { if (e.target.closest('[data-act="live-retry"]')) load(); });

  // ——— Join or start a course (course-ui.js): find_courses, a card's token, create_course ———
  hub.hooks.failText = failText;
  hub.hooks.findCourses = (university, query) => backend.findCourses(university, query);
  hub.hooks.joinFound = async (token, name) => backend.joinFound(token, name);
  hub.hooks.createCourse = (name, myName, university, findable) => backend.createCourse(name, myName, { university, findable });
  hub.hooks.arrive = async id => {
    if (store.get("profileHint", "") !== "done") store.set("profileHint", "show");
    await refreshSpaces(false);
    S.current = id; store.set("course", id); S.welcome = true;
    closeAll(true); history.replaceState(null, "", query(id)); render();
  };

  hub.live = live;
  await load();
}
