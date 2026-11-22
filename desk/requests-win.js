// Class Hub build 8 · requests on the web desk (round 3, ?design=r3): a "Requests" desk icon and window, a row in the
// sidebar with the open count, and a toast when someone fills your request ("Omer filled your request") or thanks you.
// Same server calls as the phone (classhub/db/migrations/1500_requests.sql) and the same words (../hub/requests.js).
// Live: the class topic's notice {kind: "request"} refreshes within a second; nothing polls while the window is shut
// except a 60 s check for your news. Tokens only (desk.css); Hebrew text in Rubik (J18).
import { words, textOk, cleanText, sortForCard, stateLine, newsLine, ago } from "../hub/requests.js";

const STYLE = `
@font-face { font-family: "Stash Rubik"; src: url("../hub/vendor/fonts/rubik-hebrew-wght-5.3.0.woff2") format("woff2"); font-weight: 300 900; font-display: swap;
  unicode-range: U+0307-0308, U+0590-05FF, U+200C-2010, U+20AA, U+25CC, U+FB1D-FB4F; }
.rqw { height: 100%; overflow: auto; padding: var(--s-m); font-family: "Stash Rubik", var(--font); }
.rqw form { display: flex; gap: var(--s-s); margin: 0 0 var(--s-m); }
.rqw input[type=text], .rqw textarea { flex: 1; min-width: 0; height: 32px; padding: 0 var(--s-m); border: 0; border-radius: var(--r-s); background: var(--well); color: var(--ink);
  font: 400 13px/32px "Stash Rubik", var(--font); }
.rqw textarea { height: 64px; padding: var(--s-s) var(--s-m); line-height: 18px; resize: none; width: 100%; box-sizing: border-box; }
.rqw input:focus-visible, .rqw textarea:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; }
.rqw .rq { padding: var(--s-m) 0; border-top: 1px solid var(--hairline); }
.rqw .rq:first-of-type { border-top: 0; }
.rqw .rq-t { margin: 0; font: 500 14px/20px "Stash Rubik", var(--font); overflow-wrap: anywhere; }
.rqw .rq-s { margin: 2px 0 0; color: var(--ink-2); font-size: 12px; line-height: 16px; }
.rqw .rq-s .ok { color: var(--success); }
.rqw .rq-a { display: flex; flex-wrap: wrap; gap: var(--s-xs); margin-top: var(--s-s); }
.rqw .btn.small { height: 24px; padding: 0 var(--s-s); font-size: 12px; }
.rqw .fill { display: flex; align-items: center; gap: var(--s-s); margin-top: var(--s-s); padding: var(--s-s); border-radius: var(--r-s); background: var(--well); font-size: 12px; }
.rqw .fill b { flex: 1; min-width: 0; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rqw .fill .sec { color: var(--ink-2); flex: none; }
.rqw .answer { margin-top: var(--s-s); padding: var(--s-s); border-radius: var(--r-m); box-shadow: inset 0 0 0 1px var(--hairline); }
.rqw .answer h5 { margin: var(--s-s) 0 var(--s-xs); font: 600 11px/14px var(--font); color: var(--ink-2); }
.rqw .pick { display: grid; gap: 2px; max-height: 150px; overflow: auto; }
.rqw .pick button { display: flex; gap: var(--s-s); align-items: center; padding: var(--s-xs) var(--s-s); border: 0; border-radius: var(--r-xs); background: none; color: var(--ink);
  font: 400 12px/16px "Stash Rubik", var(--font); text-align: start; cursor: pointer; }
.rqw .pick button:hover { background: var(--well); }
.rqw .empty { color: var(--ink-2); font-size: 13px; line-height: 18px; margin: var(--s-s) 0; }
.rqw .closed { opacity: .7; }
.rqw .news { display: flex; gap: var(--s-s); align-items: center; margin: 0 0 var(--s-m); padding: var(--s-s) var(--s-m); border-radius: var(--r-m); background: var(--sky-fill); font-size: 13px; }
.rqw .news.thanks { background: var(--butter-fill); }
.rqw .news span { flex: 1; min-width: 0; }
.rqw .fine { color: var(--ink-2); font-size: 11px; line-height: 15px; margin: var(--s-m) 0 0; }`;

export function createRequests({ S, h, esc, icon, toast }) {
  const w = words("en");
  const R = { data: null, chan: null, off: null, timer: null, answering: null, items: null, known: new Set(), first: true };
  if (!document.getElementById("rqw-style")) document.head.append(Object.assign(document.createElement("style"), { id: "rqw-style", textContent: STYLE }));
  const call = (n, a) => S.be.call(n, a);
  const cid = () => S.cls?.class_id;

  async function load() {
    if (!cid()) return;
    try { R.data = await call("ch_requests", { p_class: cid() }); }
    catch (e) { if (/ch_requests|does not exist|PGRST202/i.test(e.message || "")) R.data = { missing: true, requests: [], news: [] }; return; }
    // a toast for news that is new to this desk (not on the first load: the window shows those)
    for (const n of R.data.news || []) {
      const key = `${n.kind}:${n.request_id}:${n.item_id}`;
      if (!R.known.has(key) && !R.first) toast(newsLine(n, "en"));
      R.known.add(key);
    }
    R.first = false;
    draw(); api.onChange?.();
  }
  const soon = (() => { let t = null; return () => { clearTimeout(t); t = setTimeout(load, 120); }; })();

  /** Listen on the class's desk channel (it changes when the class changes or a member is removed). */
  function follow() {
    if (R.chan === S.ch) return;
    R.off?.(); R.chan = S.ch; R.known.clear(); R.first = true;
    R.off = S.ch?.onNotice?.((p) => { if (p?.kind === "request") soon(); }) || null;
    clearInterval(R.timer); R.timer = setInterval(() => { if (!document.hidden) load(); }, 60_000);
    load();
  }

  const body = () => document.querySelector('[data-win="requests"] .win-body');
  const nameOf = (p) => (p?.user_id === S.be.uid ? "You" : p?.name || "Someone");

  function draw(el = body()) {
    if (!el) return;
    const d = R.data;
    if (!d) { el.replaceChildren(h(`<div class="rqw"><p class="empty">Loading…</p></div>`)); return; }
    if (d.missing) { el.replaceChildren(h(`<div class="rqw"><p class="empty">Requests aren't on this server yet.</p></div>`)); return; }
    const { open, closed } = sortForCard(d.requests);
    const news = (d.news || []).map((n) => `<div class="news ${n.kind === "thanked" ? "thanks" : ""}" role="status">${icon(n.kind === "thanked" ? "check" : "chat", "s")}<span dir="auto">${esc(newsLine(n, "en"))}${n.item_title ? ` · ${esc(n.item_title)}` : ""}</span>
      ${n.kind === "filled" ? `<button class="btn primary small" data-rq="thank" data-id="${esc(n.request_id)}" data-item="${esc(n.item_id)}">${esc(w("thank", { name: n.by?.name || "" }))}</button>` : `<button class="btn secondary small" data-rq="seen">OK</button>`}</div>`).join("");
    const row = (r) => {
      const fills = (r.fills || []).map((f) => `<div class="fill">${icon(f.item?.kind === "link" ? "link" : f.item?.kind === "note" ? "note" : "photo", "xs")}<b dir="auto">${esc(f.item?.title || (f.item?.body || "").slice(0, 60) || f.item?.url || "")}</b>
        <span class="sec">${esc(nameOf(f.by))}</span>${r.mine && r.state === "open" && !f.thanked ? `<button class="btn primary small" data-rq="thank" data-id="${esc(r.request_id)}" data-item="${esc(f.item_id)}">${esc(w("thank", { name: nameOf(f.by) }))}</button>` : f.thanked ? icon("check", "xs") : ""}</div>`).join("");
      const acts = r.state !== "open" ? "" : r.mine
        ? `<button class="btn secondary small" data-rq="close" data-how="done" data-id="${esc(r.request_id)}">${esc(w("close"))}</button><button class="btn secondary small" data-rq="close" data-how="withdrawn" data-id="${esc(r.request_id)}">${esc(w("withdraw"))}</button>`
        : `<button class="btn primary small" data-rq="have" data-id="${esc(r.request_id)}">${esc(w("have"))}</button>${["owner", "helper"].includes(S.cls?.role) ? `<button class="btn secondary small" data-rq="close" data-how="removed" data-id="${esc(r.request_id)}">${esc(w("takeDown"))}</button>` : ""}`;
      return `<article class="rq ${r.state !== "open" ? "closed" : ""}" data-req="${esc(r.request_id)}"><p class="rq-t" dir="auto">${esc(r.text)}</p>
        <p class="rq-s">${esc(r.mine ? "Yours" : nameOf(r.asked_by))} · ${esc(ago(r.created_at))} · ${r.fills?.length && r.state === "open" ? `<span class="ok">${esc(stateLine(r, "en"))}</span>` : esc(stateLine(r, "en"))}</p>
        ${fills}${acts ? `<div class="rq-a">${acts}</div>` : ""}${R.answering === r.request_id ? answerBox(r) : ""}</article>`;
    };
    el.replaceChildren(h(`<div class="rqw">${news}
      <form data-rq="ask"><input type="text" maxlength="200" dir="auto" placeholder="${esc(w("placeholder"))}" aria-label="${esc(w("ask"))}"><button class="btn primary" type="submit">${esc(w("askShort"))}</button></form>
      ${open.length ? open.map(row).join("") : `<p class="empty">${esc(w("emptyLine"))}</p>`}
      ${closed.length ? closed.map(row).join("") : ""}
      <p class="fine">Everyone in the class sees requests, with first names. A request closes when its asker says thanks, or by itself after 14 days.</p></div>`));
    wire(el);
  }

  function answerBox(r) {
    const items = (R.items || []).slice(0, 15);
    return `<div class="answer"><h5>${esc(w("linkOrNote"))}</h5><textarea dir="auto" data-rq-answer placeholder="${esc(w("linkOrNoteHint"))}"></textarea>
      <div class="rq-a"><button class="btn primary small" data-rq="send" data-id="${esc(r.request_id)}">${esc(w("send"))}</button>
        <label class="btn secondary small">${icon("photo", "xs")}${esc(w("photoOrFile"))}<input type="file" hidden data-rq-file="${esc(r.request_id)}"></label></div>
      <h5>${esc(w("alreadyHere"))}</h5><div class="pick">${items.length ? items.map((it) => `<button data-rq="pick" data-id="${esc(r.request_id)}" data-item="${esc(it.item_id)}">${icon(it.kind === "link" ? "link" : it.kind === "note" ? "note" : "photo", "xs")}<span dir="auto">${esc(it.title || (it.body || "").slice(0, 60) || it.url || "")}</span></button>`).join("")
        : `<p class="empty">${R.items ? esc(w("nothingHere")) : "Loading…"}</p>`}</div></div>`;
  }

  function wire(el) {
    el.querySelector('form[data-rq="ask"]')?.addEventListener("submit", async (e) => {
      e.preventDefault(); const inp = e.target.querySelector("input"); const t = cleanText(inp.value);
      if (!textOk(t)) return toast(w("bad_text"));
      const r = await call("ch_request_ask", { p_class: cid(), p_text: t, p_client_id: crypto.randomUUID() }).catch(() => ({ status: "failed" }));
      if (r.status !== "ok" && r.status !== "duplicate") return toast(w(r.status));
      inp.value = ""; toast(w("askedOk")); load();
    });
    el.querySelector("[data-rq-file]")?.addEventListener("change", (e) => { const f = e.target.files?.[0]; if (f) answer(e.target.dataset.rqFile, { file: f }); });
    if (el._rqWired) return; el._rqWired = true;   // the window body stays; its contents are redrawn
    el.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-rq]"); if (!b || b.tagName === "FORM") return;
      const id = b.dataset.id, a = b.dataset.rq;
      if (a === "have") { R.answering = R.answering === id ? null : id; draw(); if (!R.items) { R.items = (await call("ch_items", { p_class: cid(), p_limit: 30 }).catch(() => ({ items: [] }))).items.filter((x) => x.ready !== false); draw(); } body()?.querySelector("[data-rq-answer]")?.focus(); }
      if (a === "send") { const t = body()?.querySelector("[data-rq-answer]")?.value?.trim(); if (t) answer(id, { text: t }); }
      if (a === "pick") answer(id, { item: b.dataset.item });
      if (a === "thank") { const r = await call("ch_request_thank", { p_request: id, p_item: b.dataset.item }).catch(() => ({ status: "failed" }));
        if (r.status !== "ok") return toast(w(r.status)); const f = r.request.fills.find((x) => x.item_id === b.dataset.item); toast(w("thanked", { name: nameOf(f?.by) })); load(); }
      if (a === "close") { const r = await call("ch_request_close", { p_request: id, p_how: b.dataset.how }).catch(() => ({ status: "failed" })); if (r.status !== "ok") toast(w(r.status === "closed" ? "closedNow" : r.status)); load(); }
      if (a === "seen") { await call("ch_requests_seen", { p_class: cid() }).catch(() => {}); load(); }
    });
  }

  /** Add the answer to the class as an ordinary item (everyone sees it), then attach it to the request. */
  async function answer(rid, { text = null, file = null, item = null }) {
    try {
      let id = item;
      if (!id) {
        const t = String(text || "").trim(), link = !file && /^(https?:\/\/\S+|[^\s/:@]+\.[a-z]{2,}(\/\S*)?)$/i.test(t);
        const args = file ? { p_kind: file.type.startsWith("image/") ? "screenshot" : "file", p_file_name: file.name, p_file_size: file.size, p_file_type: file.type || null, p_title: file.name }
          : link ? { p_kind: "link", p_url: t } : { p_kind: "note", p_body: t };
        const r = await call("ch_add_item", { p_class: cid(), p_client_id: crypto.randomUUID(), p_source: "web", ...args });
        if (r.status !== "ok" && r.status !== "duplicate") return toast(w(r.status === "slow_down" ? "slow_down" : "failed"));
        id = r.item.item_id;
        if (r.upload_path) { await S.be.upload(r.upload_path, file, file.type); await call("ch_item_ready", { p_item: id }); }
      }
      const f = await call("ch_request_fill", { p_request: rid, p_item: id });
      if (f.status !== "ok") return toast(w(f.status === "closed" ? "closedNow" : f.status));
      R.answering = null; R.items = null;
      toast(w("sentTo", { name: nameOf(f.request.asked_by) })); load();
    } catch { toast(w("failed")); }
  }

  const api = {
    follow, load, draw,
    fill: (el) => { draw(el); if (!R.data) load(); },
    openCount: () => R.data?.open_count || 0,
    onChange: null,
    stop: () => { R.off?.(); clearInterval(R.timer); R.chan = null; },
  };
  return api;
}
