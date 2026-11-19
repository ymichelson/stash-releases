// Class Hub · the REAL phone page (Phone v2 screens, direction A "one timeline"), same data layer as the desk.
//   phone.html?c=CODE     the invite → your name → the class, live
//   phone.html#class=<id> the class: the lecturer's words and the class's drops on one clock; Photo / Note at the bottom
// The phone never listens and never draws cursors; it shows who's transcribing, adds photos (redrawn on the phone:
// no location or camera details) and notes, and shows the class board read-only in a sheet.
import { MARK, icon } from "./art.js";
import { createBackend } from "./realtime/backend.js";
import { resolveConfig } from "./realtime/config.js";
import { DeskSync } from "./realtime/desk-sync.js";
import { toCanvas, uuid } from "./realtime/board-sync.js";
import { prepareImage } from "./realtime/images.js";
import { noteParts, invitePreview } from "./realtime/notes.js";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const stamp = (ms) => `${String(Math.floor((ms || 0) / 60000)).padStart(2, "0")}:${String(Math.floor((ms || 0) / 1000) % 60).padStart(2, "0")}`;
const T = (ms) => `<bdi class="tnum">${stamp(ms)}</bdi>`;
const q = new URLSearchParams(location.search);
const TINT = ["c", "s", "b", "n"];
const tint = (id) => TINT[[...String(id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 4];
const initial = (n) => (String(n || "?").trim()[0] || "?").toUpperCase();
const BOARD_IC = `<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.8" y="2.6" width="12.4" height="10.8" rx="2"/><path d="M4.4 10.2c1.1-2.5 2.3-3.6 3.1-3.2.9.4-.3 2.5.6 2.8 1 .3 1.6-2.3 3.5-2.5"/></svg>`;

const app = $("#app"), screen = $("#screen");
const S = { be: null, cls: null, sync: null, ch: null, session: null, drops: [], lines: [], board: [], here: 0, sheet: null };
window.phone = S;

async function boot() {
  S.cfg = resolveConfig(location, q);
  try { S.be = await createBackend(S.cfg); } catch (e) { return say("Couldn't reach the class", e.message); }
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
  if (p.status !== "ok") return say("That invite doesn't work", { not_found: "Check the link.", expired: "Ask for a new link.", full: "The class is full.", closed: "The class isn't taking new people." }[p.status] || "Try again in a minute.");
  if (p.already_member && p.class_id) { S.joined = true; location.hash = `class=${p.class_id}`; return; }
  page("invite", `<section class="page" id="p-invite" aria-label="${esc(p.class_name)}"><div class="scroll">
    <div class="brand">${MARK}<b>Stash</b></div>
    <div class="hero" aria-hidden="true"><i style="inset-inline-start:16px;top:16px;width:78px;height:58px"></i><i style="inset-inline-start:104px;top:16px;width:96px;height:72px"></i>
      <i style="inset-inline-start:16px;top:82px;width:78px;height:24px"></i><i style="inset-inline-start:210px;top:16px;width:38px;height:30px"></i>
      <span class="cursor" style="inset-inline-start:188px;top:68px">${esc(initial(p.inviter_name))}</span><div class="strip"><span></span><span></span><span></span><span class="new"></span></div></div>
    <div class="kicker"><span class="av c">${esc(initial(p.inviter_name))}</span><span>${esc(p.inviter_name || "A classmate")} invited you to</span></div>
    <h1>${esc(p.class_name)}</h1>
    <ul class="facts">${p.live_now ? `<li><span class="dotw"><span class="dot"></span></span><span><span class="live">Live now</span> · the class is in session</span></li>` : ""}
      <li>${icon("people")}<span>${esc(String(p.people || "").replace(/^./, (c) => c.toUpperCase()))} classmates</span></li><li>${icon("open")}<span>Opens here in your browser. No app needed.</span></li></ul>
    <div class="grow"></div>
    <button class="btn primary block" id="open">Open class</button>
    <p class="fine">You'll choose the name the class sees. Nothing else leaves this phone.</p></div></section>`);
  $("#open").onclick = () => nameStep(code, p);
}

// ── 2 · your name ────────────────────────────────────────────────────────────────────────────────────────────
function nameStep(code, p) {
  page("name", `<section class="page" id="p-name" aria-label="Your name"><div class="nav"><button class="navbtn" id="back" aria-label="Back">${icon("chevL", "flip")}</button></div>
    <div class="body"><h1 class="ltitle">What should the class call you?</h1><p class="sub">It's shown next to what you add in ${esc(p.class_name)}. You can change it any time.</p>
      <div class="ident"><span class="face"><span class="av me" id="initial">?</span></span>
        <label class="namefield"><span class="sr">Your name in this class</span><input id="nm" autocomplete="given-name" enterkeyhint="go" maxlength="30" spellcheck="false" placeholder="First name"></label></div>
      <p class="hint" id="hint">Initials unless you add a photo.</p>
      <div class="act"><button class="btn primary block" id="join">Join ${esc(p.class_name)}</button></div></div></section>`, "none");
  const inp = $("#nm"); inp.focus();
  inp.oninput = () => { $("#initial").textContent = initial(inp.value); };
  $("#back").onclick = () => invite(code);
  const go = async () => {
    const name = inp.value.trim(); if (!name) return inp.focus();
    const r = await S.be.call("ch_join", { p_code: code, p_my_name: name, p_platform: "web", p_via: "link" }).catch(() => ({ status: "error" }));
    if (r.status === "joined" || r.status === "already") { S.joined = true; history.replaceState(null, "", location.pathname + location.search.replace(/([?&])c=[^&]*&?/, "$1").replace(/[?&]$/, "") + `#class=${r.class_id}`); return route(); }
    $("#hint").textContent = { name_taken: "Someone already uses that name — add an initial.", bad_name: "Letters only, up to 30.", waiting: "The class owner will let you in soon." }[r.status] || "Couldn't join. Try again.";
  };
  $("#join").onclick = go; inp.onkeydown = (e) => { if (e.key === "Enter") go(); };
}

async function myClasses() {
  const [{ classes }, { live }] = await Promise.all([S.be.call("ch_my_classes"), S.be.call("ch_live_now")]);
  const on = new Set(live.map((l) => l.class_id));
  page("classes", `<section class="page" id="p-invite"><div class="scroll"><div class="brand">${MARK}<b>Stash</b></div><h1>Your classes</h1>
    <ul class="facts">${classes.map((c) => `<li><a class="link" href="#class=${c.class_id}">${esc(c.name)}</a>${on.has(c.class_id) ? ` · <span class="live">Live now</span>` : ""}</li>`).join("") || "<li>Open an invite link from a classmate.</li>"}</ul></div></section>`);
}

// ── 3 · the class: one timeline ──────────────────────────────────────────────────────────────────────────────
async function openClass(id) {
  S.sync?.stop(); S.ch?.leave();
  try { S.cls = await S.be.call("ch_class", { p_class: id }); } catch { location.hash = ""; return; }
  const { live } = await S.be.call("ch_live_now");
  S.session = live.find((l) => l.class_id === id)?.session || null;
  S.ch = S.be.joinClass(id);
  S.ch.onPresence((list) => { S.here = list.filter((p) => p.u !== S.be.uid).length; const e = $("#here"); if (e) e.textContent = `${S.here + 1} here`; });
  S.ch.track({ u: S.be.uid, n: S.cls.my_name, t: "sky", d: "phone" });
  S.sync = new DeskSync({ call: S.be.call, channel: S.ch, classId: id, sessionId: S.session?.session_id || null,
    onLoad: (v) => { S.drops = [...v.drops.values()]; S.lines = [...v.segments.values()]; S.board = v.board; render(); },
    onChanges: (c) => { if (c.session) S.session = c.session; S.drops = S.sync.drops(); S.lines = S.sync.transcript(); mergeBoard(c.board); render(true); },
    onSession: () => openClass(id) });
  await S.sync.start();
}
function mergeBoard(list) {
  for (const o of list) { S.board = S.board.filter((x) => x.object_id !== o.object_id); if (!o.removed) S.board.push(o); }
  if (S.sheet === "board") boardSheet();
}
function render(keepScroll = false) {
  const live = S.session?.state === "live" && S.sync?.sessionId, L = S.session?.listening;
  const sc0 = $("#scroll"), atEnd = !sc0 || sc0.scrollTop + sc0.clientHeight > sc0.scrollHeight - 80;
  const status = live ? (L?.on ? `<button data-sheet="listen"><span class="dot"></span>Transcribing · ${esc(L.by?.name || "")}'s Mac</button>` : `<button data-sheet="listen">Live · <span id="here">${S.here + 1} here</span></button>`) : `<span>No lecture right now</span>`;
  const ev = [...S.lines.map((l) => ({ t: l.t_ms, l })), ...S.drops.map((d) => ({ t: d.t_ms, d }))].sort((a, b) => a.t - b.t || (a.l ? -1 : 1));
  const items = ev.map((e) => e.d ? drop(e.d) : `<li><time>${T(e.l.t_ms)}</time><div class="say" dir="auto">${esc(e.l.text)}</div></li>`).join("")
    || `<li><time></time><div class="say">${live ? "Nothing yet. Add a photo of the board or a note — the class sees it at this moment of the lecture." : "When a lecture starts, its words and the class's photos show up here."}</div></li>`;
  const page0 = $("#p-live");
  if (page0 && page0.dataset.live === String(!!live)) {          // same screen: update the list and the status only (keeps what you're typing)
    $(".ttl", page0).innerHTML = `<b>${esc(S.cls.name)}</b>${status}`;
    $("#tl").innerHTML = items;
  } else {
    page("live", `<section class="page a" id="p-live" data-live="${!!live}" aria-label="${esc(S.cls.name)}">
      <header class="topbar"><div class="bar"><span class="circ av me">${esc(initial(S.cls.my_name))}</span>
        <div class="ttl"><b>${esc(S.cls.name)}</b>${status}</div><button class="circ" data-sheet="board" aria-label="Board">${BOARD_IC}</button></div></header>
      <div class="scroll" id="scroll"><ol class="tl" id="tl">${items}</ol></div>
      ${live ? `<div class="compose"><input class="field" id="note" placeholder="A note for the class" enterkeyhint="send" maxlength="2000">
        <label class="pbtn">${icon("photo")}Photo<input type="file" accept="image/*" id="photo" hidden></label></div>` : ""}
    </section>`, "mini");
    $("#photo")?.addEventListener("change", (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) addPhoto(f); });
    $("#note")?.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.value.trim()) { addNote(e.target.value.trim()); e.target.value = ""; } });
  }
  const sc = $("#scroll"); if (!keepScroll || atEnd) sc.scrollTop = sc.scrollHeight;
  fillImages($("#tl"));
}
function drop(d) {
  const it = d.item;
  const body = it.kind === "screenshot" || /^image\//.test(it.file?.type || "") ? `<div class="pic"><img alt="${esc(it.title)}" data-path="${esc(it.file?.thumb_path || it.file?.path || "")}" data-full="${esc(it.file?.path || "")}" style="width:100%;height:100%;object-fit:cover"></div>`
    : it.kind === "link" ? `<div class="lnk"><span class="tile">${icon("link")}</span><div><b dir="auto">${esc(it.title || it.url)}</b><span>${esc(host(it.url))}</span></div></div>`
    : `<div class="note">${it.title ? `<b dir="auto">${esc(it.title)}</b>` : ""}${it.body ? `<p dir="auto">${esc(it.body)}</p>` : ""}</div>`;
  return `<li class="drop ${d.mine ? "mine" : ""}" data-drop="${d.drop_id}"><time>${T(d.t_ms)}</time><div>${body}
    <div class="by"><span class="av sm ${d.mine ? "me" : tint(d.dropped_by?.user_id)}">${esc(initial(d.dropped_by?.name))}</span><b>${esc(d.mine ? "You" : d.dropped_by?.name)}</b></div></div></li>`;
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
  banner("Sending…");
  try {
    const img = await prepareImage(file, { name: "photo" });
    const r = await S.be.call("ch_live_drop", { p_session: S.sync.sessionId, p_scope: "class", p_client_id: uuid(), p_kind: "screenshot", p_title: "Photo",
      p_file_name: img.name, p_file_size: img.blob.size, p_file_type: img.type, p_source: "web", p_has_thumb: true });
    if (r.status !== "ok") throw new Error(r.status);
    await S.be.upload(r.upload_path, img.blob, img.type);
    if (r.drop.item.file?.thumb_path) await S.be.upload(r.drop.item.file.thumb_path, img.thumb, "image/jpeg").catch(() => {});
    await S.be.call("ch_item_ready", { p_item: r.drop.item.item_id });
    banner(`Added at ${stamp(r.drop.t_ms)}`, async () => { await S.be.call("ch_delete_item", { p_item: r.drop.item.item_id }); S.sync.pull(); });
  } catch (e) { banner({ too_big: "That photo is too big", bad_type: "That isn't a photo we can share", ended: "The lecture has ended" }[e.code || e.message] || "Couldn't add the photo"); }
}
async function addNote(text) {
  const r = await S.be.call("ch_live_drop", { p_session: S.sync.sessionId, p_scope: "class", p_client_id: uuid(), p_kind: /^https?:\/\/\S+$/.test(text) ? "link" : "note",
    ...noteParts(text), p_source: "web" }).catch(() => ({ status: "error" }));
  banner(r.status === "ok" ? `Added at ${stamp(r.drop.t_ms)}` : "Couldn't add the note", r.status === "ok" ? async () => { await S.be.call("ch_delete_item", { p_item: r.drop.item.item_id }); S.sync.pull(); } : null);
}
let bannerT = 0;
function banner(text, undo) {
  $(".banner")?.remove(); clearTimeout(bannerT);
  const b = h(`<div class="banner" role="status">${icon("check", "s")}<span>${esc(text)}</span>${undo ? "<button>Undo</button>" : ""}</div>`);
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
    : `<p class="fine" style="margin:var(--s-l)">The board is empty. Classmates at a computer draw on it during the lecture.</p>`;
  const html = `<div class="grab"></div><div class="shead"><span></span><b>Board</b><button class="r" data-close>Done</button></div><div class="sbody">${body}<p class="fine">The class's board, as everyone sees it. Edit it from a computer.</p></div>`;
  if (S.sheet === "board") { const sb = $(".sheet .sbody"); if (sb) sb.outerHTML = h(`<div>${html}</div>`).querySelector(".sbody").outerHTML; return; }
  openSheet("board", html);
}
function listenSheet() {
  const L = S.session?.listening;
  openSheet("listen", `<div class="grab"></div><div class="cu-head"><span class="dot"></span><b>${L?.on ? "Transcribing this lecture" : "No transcript yet"}</b></div>
    <div class="cu"><p style="font-size:15px;line-height:21px;color:var(--ink-2);margin-top:var(--s-s)">${L?.on ? `${esc(L.by?.name)} is transcribing on their Mac. The sound stays on that Mac; only the words come here.` : "Anyone in the class can transcribe a lecture from Stash on their Mac. Everyone sees who."}</p>
      <ul class="rows" style="margin-top:var(--s-s)"><li>${icon("mic")}<span>Your microphone is off. This phone isn't listening.</span></li></ul>
      <button class="btn block" data-close style="background:var(--well);margin-top:var(--s-m)">Done</button></div>`, "inset");
}
document.addEventListener("click", (e) => {
  const s = e.target.closest("[data-sheet]"); if (s) return s.dataset.sheet === "board" ? boardSheet() : listenSheet();
  if (e.target.closest("[data-close]")) closeSheet();
});
boot();
