// "Bring in your WhatsApp group" (Class Hub build 2, classhub/DECISIONS.md J13): the class rep exports the course chat
// (WhatsApp → Export chat → Include media: a .zip, or the bare .txt) and drops it on the hub. Everything here runs ON THE
// DEVICE: the raw chat never leaves it. What comes out is a plan: the files, photos, videos and links, each dated by its
// message's day and the semester week, copies folded, chit-chat dropped. Message text and phone numbers never make it
// into the plan; a sender's name only travels if the rep ticks "Show who shared each one".
// Pure (no DOM): the browser (import-ui.js), Node tests (test/chatimport.test.mjs, cases test/chat-cases.json) and the
// e2e on the local Supabase (classhub/desk/e2e/chat-import.test.mjs). Twin: StashCore SharedChatImport.swift.

// ——— reading the chat ———
// Direction marks WhatsApp sprinkles around names, numbers and attachments (U+200E/F, embeddings, isolates, BOM).
const BIDI = /[‎‏‪-‮⁦-⁩﻿]/g;
// [3/11/2026, 10:15:22] Dana: …   (iPhone)        3.11.2026, 10:15 - Dana: …   (Android)        2026-11-03 10:15 - …
const STAMP = String.raw`(\d{1,4})[./-](\d{1,2})[./-](\d{1,4}),? (\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?: ?([AaPp])\.? ?[Mm]\.?| ?(לפנה["״]צ|אחה["״]צ))?`;
const IPHONE = new RegExp(String.raw`^\[${STAMP}\] (.*)$`);
const ANDROID = new RegExp(String.raw`^${STAMP} [-–] (.*)$`);
const ATTACHED_IOS = /<(?:attached|מצורף|מצורפת|קובץ מצורף): ([^>]+)>/;
const ATTACHED_ANDROID = /^(.+?\.[A-Za-z0-9]{1,8}) \((?:file attached|קובץ מצורף)\)/;
const OMITTED = /^(?:<Media omitted>|<המדיה לא נכללה>|<מדיה הושמטה>|(?:.* )?(?:image|video|audio|document|sticker|GIF|Contact card) omitted|(?:.* )?(?:התמונה|הסרטון|השמע|המסמך|המדבקה|ה־GIF|ה-GIF|כרטיס איש הקשר) הושמט(?:ה)?)$/i;
const PHONE_NAME = /^[+(]?[\d][\d\s\-().]{5,}$/;

const pad = n => String(n).padStart(2, "0");
const clean = s => s.replace(BIDI, "").replace(/[  ]/g, " ");

/** One header line → its raw parts, or null. */
function header(line) {
  const ios = IPHONE.exec(line), m = ios ?? ANDROID.exec(line);
  if (!m) return null;
  const [, a, b, c, h, mi, s, ap, apHe, rest] = m;
  return { os: ios ? "iphone" : "android", a: +a, b: +b, c: +c, aLen: a.length, cLen: c.length, h: +h, mi: +mi, s: +(s ?? 0),
           pm: ap ? /p/i.test(ap) : apHe ? /^אחה/.test(apHe) : null, rest };
}

/** Which of the first two date numbers is the day: decided once for the whole chat (dates only move forward). */
function dateOrder(heads, hint) {
  if (heads.some(x => x.aLen === 4)) return "ymd";
  if (heads.some(x => x.a > 12)) return "dmy";
  if (heads.some(x => x.b > 12)) return "mdy";
  const at = (x, o) => { const [d, mo] = o === "dmy" ? [x.a, x.b] : [x.b, x.a]; return (x.c < 100 ? 2000 + x.c : x.c) * 400 + mo * 32 + d; };
  const back = o => { let n = 0; for (let i = 1; i < heads.length; i++) if (at(heads[i], o) < at(heads[i - 1], o)) n++; return n; };
  const dmy = back("dmy"), mdy = back("mdy");
  if (dmy !== mdy) return dmy < mdy ? "dmy" : "mdy";
  return hint;   // every date ≤ 12/12 and in order both ways: the chat's own look decides (12-hour clock with "/" → US)
}

/**
 * The chat text → { os, order, messages: [{ day: "YYYY-MM-DD", time: "HH:MM", sender, text, attachment, omitted, system }] }.
 * sender is null for a phone number (never kept) and for WhatsApp's own lines.
 */
export function parseChat(raw) {
  const lines = clean(String(raw ?? "")).split(/\r\n|\r|\n/);
  const rows = [];
  for (const line of lines) {
    const h = header(line);
    if (h) rows.push({ h, text: [h.rest] });
    else if (rows.length) rows[rows.length - 1].text.push(line);
  }
  const heads = rows.map(r => r.h);
  const os = heads.filter(x => x.os === "iphone").length > heads.length / 2 ? "iphone" : "android";
  const usHint = heads.some(x => x.pm !== null) && /\d{1,2}\/\d{1,2}\/\d{2}\b/.test(lines.find(l => header(l)) ?? "");
  const order = dateOrder(heads, usHint ? "mdy" : "dmy");
  const messages = [];
  for (const { h, text } of rows) {
    let [y, mo, d] = order === "ymd" ? [h.a, h.b, h.c] : order === "dmy" ? [h.c, h.b, h.a] : [h.c, h.a, h.b];
    if (y < 100) y += 2000;
    if (mo < 1 || mo > 12 || d < 1 || d > 31) continue;
    let hour = h.h; if (h.pm === true && hour < 12) hour += 12; if (h.pm === false && hour === 12) hour = 0;
    const body = text.join("\n");
    // "Name: text" — a name never has a line break; WhatsApp's own lines ("Dana added Avi") have no ": ".
    const sep = body.indexOf(": ");
    const first = body.split("\n")[0];
    const system = sep < 0 || sep > first.length || sep > 80;
    let sender = system ? null : body.slice(0, sep).trim();
    if (sender !== null && (PHONE_NAME.test(sender) || sender === "")) sender = null;
    const said = system ? body : body.slice(sep + 2);
    let attachment = null, omitted = false;
    const ai = ATTACHED_IOS.exec(said), aa = ai ? null : ATTACHED_ANDROID.exec(said.split("\n")[0].trim());
    if (ai) attachment = ai[1].trim(); else if (aa) attachment = aa[1].trim();
    else if (OMITTED.test(said.split("\n")[0].trim())) omitted = true;
    messages.push({ day: `${y}-${pad(mo)}-${pad(d)}`, time: `${pad(hour)}:${pad(h.mi)}`, sender: sender?.slice(0, 60) ?? null,
                    text: said, attachment, omitted, system });
  }
  return { os, order, messages };
}

// ——— what each attachment is ———
const EXT = {
  photo: ["jpg", "jpeg", "png", "heic", "heif", "webp", "gif", "bmp", "tif", "tiff", "avif"],
  video: ["mp4", "mov", "m4v", "3gp"],
  voice: ["opus", "ogg", "m4a", "aac", "mp3", "amr", "wav"],
  file: ["pdf", "doc", "docx", "ppt", "pptx", "pps", "ppsx", "xls", "xlsx", "csv", "txt", "rtf", "odt", "odp", "ods", "key", "pages",
         "numbers", "zip", "epub", "md", "tex", "ipynb", "py", "r", "sql", "json"],
};
const MIME = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", heic: "image/heic", heif: "image/heif", webp: "image/webp",
  gif: "image/gif", bmp: "image/bmp", tif: "image/tiff", tiff: "image/tiff", avif: "image/avif", mp4: "video/mp4", mov: "video/quicktime",
  m4v: "video/mp4", "3gp": "video/3gpp", pdf: "application/pdf", doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", csv: "text/csv", txt: "text/plain", rtf: "application/rtf",
  zip: "application/zip", epub: "application/epub+zip", md: "text/markdown", json: "application/json" };
export const mimeOf = name => MIME[extOf(name)] ?? "application/octet-stream";
const extOf = name => (/\.([A-Za-z0-9]{1,8})$/.exec(name)?.[1] ?? "").toLowerCase();

/** What an attachment's name says it is: photo · video · file · voice · sticker · contact · other. */
export function kindOf(name) {
  const e = extOf(name), base = name.split("/").pop();
  if (e === "vcf") return "contact";                                       // a contact card is phone numbers: never
  if (/^(STK-|\d{8}-STICKER-)/i.test(base) || (e === "webp" && /sticker/i.test(base))) return "sticker";
  if (/^(PTT-|AUD-|\d{8}-AUDIO-)/i.test(base)) return "voice";
  if (/^\d{8}-GIF-/i.test(base)) return "sticker";                         // looping GIFs (iPhone names them) are chit-chat
  for (const k of ["photo", "video", "voice", "file"]) if (EXT[k].includes(e)) return k;
  return "other";
}

/** "00000013-Lecture 3.pdf" (iPhone numbers each attachment) → "Lecture 3.pdf". */
export const shownName = name => name.split("/").pop().replace(/^\d{8}-(?!(PHOTO|VIDEO|AUDIO|STICKER|GIF)-)/, "");

// ——— links ———
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"'‎‏]+/gi;
// Group invites and "chat with me" links lead to people, not course material, and would let anyone join the group.
const NEVER = /^(chat\.whatsapp\.com|wa\.me|api\.whatsapp\.com|whatsapp\.com|t\.me|telegram\.me)$/i;
const TRACKING = /^(utm_[a-z]+|fbclid|gclid|igshid|igsh|si|mc_cid|mc_eid|ref_src)$/i;
const X_TRACKING = /^(s|t)$/i;   // x.com / twitter.com share tags only ("s" and "t" mean other things elsewhere: a search, a time)
const isTracking = (host, k) => TRACKING.test(k) || (/(^|\.)(x|twitter)\.com$/i.test(host) && X_TRACKING.test(k));

/** The links in a message, tidied; null host / invites dropped. */
export function linksIn(text) {
  const out = [];
  for (const raw of String(text ?? "").match(URL_RE) ?? []) {
    let u = raw.replace(/[),.;:!?\]}'"»”’*_~]+$/u, "");
    if (raw.length > u.length && raw[u.length] === ")" && (u.match(/\(/g)?.length ?? 0) > (u.match(/\)/g)?.length ?? 0)) u += ")";
    if (/^www\./i.test(u)) u = "https://" + u;
    let url; try { url = new URL(u); } catch { continue; }
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".") || u.length > 2000) continue;
    if (NEVER.test(url.hostname.replace(/^www\./i, ""))) { out.push({ invite: true }); continue; }
    const tidy = untracked(u, url);
    out.push({ url: tidy, key: linkKey(new URL(tidy)) });
  }
  return out;
}
/** The link without tracking tags (utm_…, fbclid, YouTube's "si" that names who shared it); everything else as written. */
function untracked(written, url) {
  if (![...url.searchParams.keys()].some(k => isTracking(url.hostname, k))) return written;
  const u = new URL(url.href);
  for (const k of [...u.searchParams.keys()]) if (isTracking(u.hostname, k)) u.searchParams.delete(k);
  return u.href;
}
/** Two spellings of one link fold together: case of the host, www., a trailing slash, youtu.be ↔ youtube.com/watch. */
function linkKey(url) {
  const u = new URL(url.href);
  u.hostname = u.hostname.toLowerCase().replace(/^(www\.|m\.)/, "");
  u.protocol = "https:";
  if (u.hostname === "youtu.be") { const id = u.pathname.slice(1), t = u.searchParams.get("t"); u.hostname = "youtube.com"; u.pathname = "/watch"; u.search = ""; u.searchParams.set("v", id); if (t) u.searchParams.set("t", t); }
  let s = u.toString();
  if (u.pathname === "/" && !u.search && !u.hash) s = s.replace(/\/$/, "");
  return s.replace(/\/(\?|#|$)/, "$1");
}

// ——— the plan ———
/** Which week a day is in: 1 from the term start, 0 before it, at most 30 (the server's week_of). */
export function weekOf(termStarts, day) {
  if (!termStarts || !day) return null;
  const ms = Date.parse(day + "T00:00:00Z") - Date.parse(termStarts + "T00:00:00Z");
  return Math.min(30, Math.max(0, Math.floor(ms / 86400000 / 7) + 1));
}
/** A guess at the term start when the course has none: the Sunday on or before the first thing worth keeping. */
export function guessTermStart(day) {
  if (!day) return null;
  const t = new Date(day + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() - t.getUTCDay());
  return t.toISOString().slice(0, 10);
}

export const MAX_FILE = 50 * 1024 * 1024;   // the hub's limit for one file (ch_add_item)

/**
 * The chat (+ the files that came with it) → what would be added.
 * @param {string} text  the chat's .txt
 * @param {object} opt
 *   files:      Map/obj name → { size, sha? }   the zip's other entries (sha: the content's SHA-256, when known, folds
 *               forwarded copies with different names)
 *   termStarts: "YYYY-MM-DD" | null
 *   keepNames:  false → no sender names at all
 * @returns { items, counts, skipped, from, to, os, order, termStarts, termGuessed }
 *   item: { key, kind: "file"|"photo"|"video"|"link", entry (zip name), title, url, size, mime, day, week, sender }
 */
export function planImport(text, opt = {}) {
  const parsed = parseChat(text);
  const files = opt.files instanceof Map ? opt.files : new Map(Object.entries(opt.files ?? {}));
  // a zip's attachments may sit in a folder; look them up by their last part too
  const byBase = new Map(); for (const [n, v] of files) byBase.set(n.split("/").pop(), { name: n, ...v });
  const skipped = { chat: 0, copies: 0, voice: 0, sticker: 0, contact: 0, other: 0, missing: 0, tooBig: 0, invites: 0 };
  const items = [], seen = new Set();
  const counts = { file: 0, photo: 0, video: 0, link: 0 };
  for (const m of parsed.messages) {
    if (m.omitted) { skipped.missing++; continue; }
    if (m.attachment) {
      const k = kindOf(m.attachment);
      if (k === "voice" || k === "sticker" || k === "contact" || k === "other") { skipped[k]++; continue; }
      const f = byBase.get(m.attachment.split("/").pop());
      if (!f) { skipped.missing++; continue; }
      if (f.size > MAX_FILE) { skipped.tooBig++; continue; }
      const key = f.sha ? `sha:${f.sha}` : `f:${shownName(m.attachment).toLowerCase()}:${f.size}`;
      if (seen.has(key)) { skipped.copies++; continue; }
      seen.add(key);
      const name = shownName(m.attachment);
      items.push({ key, kind: k, entry: f.name, title: k === "file" ? name : null, name, url: null, size: f.size, mime: mimeOf(name),
                   day: m.day, week: null, sender: m.sender });
      counts[k]++;
      // a caption with a link under a photo still brings the link
    }
    if (m.system) continue;
    const links = linksIn(m.attachment ? m.text.replace(ATTACHED_IOS, "").replace(ATTACHED_ANDROID, "") : m.text);
    if (!links.length && !m.attachment) { skipped.chat++; continue; }
    for (const l of links) {
      if (l.invite) { skipped.invites++; continue; }
      const key = `l:${l.key}`;
      if (seen.has(key)) { skipped.copies++; continue; }
      seen.add(key);
      items.push({ key, kind: "link", entry: null, title: null, name: null, url: l.url, size: 0, mime: null, day: m.day, week: null, sender: m.sender });
      counts.link++;
    }
  }
  const from = items[0]?.day ?? parsed.messages[0]?.day ?? null, to = items.reduce((a, i) => (i.day > a ? i.day : a), from);
  const termGuessed = !opt.termStarts;
  const termStarts = opt.termStarts || guessTermStart(items.map(i => i.day).sort()[0] ?? null);
  for (const it of items) {
    it.week = weekOf(termStarts, it.day);
    if (!opt.keepNames) it.sender = null;
  }
  return { items, counts, skipped, from, to, os: parsed.os, order: parsed.order, termStarts, termGuessed };
}

/** How many items each week: [{ week, n }] in order (the preview's strip). */
export function byWeek(items) {
  const m = new Map(); for (const i of items) m.set(i.week, (m.get(i.week) ?? 0) + 1);
  return [...m].sort((a, b) => (a[0] ?? -1) - (b[0] ?? -1)).map(([week, n]) => ({ week, n }));
}

/** The client id for one item in one course: the same chat dropped twice never adds anything twice (add_material
 *  answers "existed" for a known client id before counting it against the hour's limit, so an import can resume). */
export async function clientId(space, key) {
  const buf = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`chat-import:${space}:${key}`)));
  buf[6] = (buf[6] & 0x0f) | 0x50; buf[8] = (buf[8] & 0x3f) | 0x80;   // a v5-shaped UUID
  const h = [...buf.slice(0, 16)].map(b => b.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/** The name a file is stored under. Storage keys must be plain Latin letters (Supabase refuses "סילבוס.pdf" with
 *  "Invalid key", and add_material builds the key from the file name), so a Hebrew name is stored as
 *  "whatsapp-2026-11-01-k3x9a.pdf"; the title keeps the real name. */
export function storageName(it) {
  const name = it.name ?? "file";
  if (/^[A-Za-z0-9 ._()+,=@&$;!'*-]+$/.test(name)) return name;
  let h = 5381; for (const ch of it.key) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0;
  const ext = /\.([A-Za-z0-9]{1,8})$/.exec(name)?.[1]?.toLowerCase();
  return `whatsapp-${it.day}-${h.toString(36)}${ext ? "." + ext : ""}`;
}

/** The title an item gets: the file's own name, a photo by its day, a link none (the hub shows the page's title);
 *  plus "· Dana" only when the rep kept the names. */
export function titleFor(it, lang = "en") {
  const day = (() => { const [, m, d] = it.day.split("-").map(Number);
    return lang === "he" ? `${d}.${m}` : `${d} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]}`; })();
  const base = it.kind === "file" ? it.name : it.kind === "photo" ? (lang === "he" ? `תמונה מהקבוצה · ${day}` : `Photo from the group · ${day}`)
    : it.kind === "video" ? (lang === "he" ? `סרטון מהקבוצה · ${day}` : `Video from the group · ${day}`) : null;
  if (!it.sender) return base;
  return base ? `${base} · ${it.sender}` : (lang === "he" ? `שותף על ידי ${it.sender}` : `Shared by ${it.sender}`);
}

/**
 * Add the ticked items, oldest first, at most `limit` (the server's hour limit stays the referee).
 * api: { addFile(it, cid, title) → row, addLink(it, cid, title) → row, setWeek(rowId, week) }
 * Rows answer { id, existed, duplicate_of }. Stops at "slow down" and says how many are left; the same drop resumes.
 */
export async function sendPlan(space, items, api, { lang = "en", onStep = () => {}, signal } = {}) {
  const done = { added: 0, already: 0, failed: 0, left: 0, paused: false, errors: [] };
  const list = [...items].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  for (let i = 0; i < list.length; i++) {
    if (signal?.aborted) { done.left = list.length - i; break; }
    const it = list[i], cid = await clientId(space, it.key), title = titleFor(it, lang);
    try {
      const row = it.kind === "link" ? await api.addLink(it, cid, title) : await api.addFile(it, cid, title);
      if (row?.duplicate_of || (row?.existed && !row?.id)) done.already++;
      else {
        if (row?.existed) done.already++; else done.added++;
        // its week (again on a resume: the first try may have stopped between the two calls)
        if (it.week != null && row?.id) await api.setWeek(row.id, it.week).catch(() => {});
      }
    } catch (e) {
      if (/slow down|too many/i.test(e?.message ?? "")) { done.paused = true; done.left = list.length - i; break; }
      done.failed++; if (done.errors.length < 5) done.errors.push(`${it.name ?? it.url}: ${e?.message ?? e}`);
    }
    onStep(i + 1, list.length, done);
  }
  return done;
}
