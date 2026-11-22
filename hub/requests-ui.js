// Class Hub build 8 · requests on the phone hub (classhub/research/STUDENT-NEEDS-2026-11.md row 8).
//   - On the course: a "Requests" card. Open requests, newest first (yours first), each with "I have it"; "Ask the
//     class" at the top. With none open, one quiet line: "Looking for something? Ask the class."
//   - "I have it" → answer with a photo or file, a link or note, or something already in the course. The item is added
//     to the course as usual (everyone sees it) and attached to the request.
//   - The asker sees "Omer filled your request" on the card (and a toast when it arrives live) with Open and
//     "Thank Omer" (thanks + closes). The filler later sees "Noa thanked you".
//   - Live: the server's notice ({kind: "request"}) on the course channel refreshes the card within a second; a check
//     every 60 s while the page is in front is the safety net. A server without 1500_requests.sql: no card at all.
// Styling: hub tokens only (tokens.css; the cloud/phone-hub-look restyle swaps their values). Hebrew in Rubik (J18).
// Words and rules: requests.js (pure, unit-tested).
import { words, textOk, cleanText, sortForCard, stateLine, newsLine, ago, PretendRequests } from "./requests.js";

const SHOWN = 3;   // open requests on the card; the rest behind "+N more"

export function startRequests(hub) {
  const { S, esc, ic, say, course, openPanel, head, $, LIVE } = hub;
  const lang = hub.lang === "he" ? "he" : "en", he = lang === "he", w = words(lang);
  const ME = hub.ME;
  const be = () => (LIVE ? hub.live?.backend ?? null : null);
  const pretend = new PretendRequests({ myName: ME, people: ["Omer", "Noa"] });
  const data = new Map();      // course id → { requests, news, open_count, at }
  const shownNews = new Map(); // course id → news kept on the card until tapped (the server marks them seen then)
  let missing = false;         // the server doesn't have requests yet: no card

  const style = document.createElement("style");
  style.textContent = `
  @font-face { font-family:"Stash Rubik"; src:url("vendor/fonts/rubik-hebrew-wght-5.3.0.woff2") format("woff2"); font-weight:300 900; font-display:swap;
    unicode-range:U+0307-0308, U+0590-05FF, U+200C-2010, U+20AA, U+25CC, U+FB1D-FB4F; }
  .rq, .rq-panel { font-family:"Stash Rubik", var(--font); }
  .rq { margin:14px 0 0; padding:14px 14px 6px; border-radius:14px; background:var(--sheet); box-shadow:0 2px 8px rgb(var(--shade-rgb) / .07), 0 0 0 1px var(--hair); }
  .folio .rq { margin:12px 4px 0; }
  .rq-head { display:flex; align-items:center; gap:8px; margin:0 0 6px; }
  .rq-head h2 { margin:0; font:600 15px/1.2 "Stash Rubik", var(--display); letter-spacing:-.01em; }
  .rq-n { min-width:20px; height:20px; padding:0 6px; border-radius:10px; background:var(--well); color:var(--ink2); font:600 12px/20px var(--font); text-align:center; font-variant-numeric:tabular-nums; }
  .rq-head .grow { flex:1; }
  .rq-row { display:grid; grid-template-columns:auto 1fr; column-gap:10px; align-items:start; padding:12px 0; border-top:1px solid var(--hair); }
  .rq-row > .btn { grid-column:2; justify-self:start; margin-top:8px; }
  .rq-row:first-of-type { border-top:0; }
  .rq-row .ini { flex:none; }
  .rq-main { flex:1; min-width:0; border:0; padding:0; background:none; color:inherit; font:inherit; text-align:start; cursor:pointer; }
  .rq-text { display:block; font:500 15px/1.35 "Stash Rubik", var(--font); color:var(--ink); overflow-wrap:anywhere; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
  .rq-sub { display:block; margin-top:2px; font:400 12.5px/1.3 var(--font); color:var(--ink2); }
  .rq-sub .ok { color:var(--success); }
  .rq-row .btn { height:32px; padding:0 14px; font-size:13px; }
  .rq-empty { display:flex; align-items:center; gap:10px; width:100%; padding:6px 0 10px; border:0; background:none; color:var(--ink2); font:400 14px/1.35 "Stash Rubik", var(--font); text-align:start; cursor:pointer; }
  .rq-empty .ic { display:grid; place-items:center; flex:none; width:32px; height:32px; border-radius:9px; background:var(--well); color:var(--ink); }
  .rq-more { border:0; background:none; padding:6px 0 10px; color:var(--ink2); font:500 13px/1.2 var(--font); text-decoration:underline; text-decoration-color:var(--hair-strong); text-underline-offset:3px; cursor:pointer; }
  .rq-news { display:grid; grid-template-columns:auto 1fr auto; column-gap:10px; align-items:start; margin:2px 0 10px; padding:12px; border-radius:12px; background:var(--sky-fill); color:var(--ink); }
  .rq-news .acts { grid-column:2 / -1; display:flex; gap:8px; margin-top:10px; }
  .rq-news.rq-thx { background:var(--butter-fill); }
  .rq-news .t { flex:1; min-width:0; }
  .rq-news b { display:block; font:600 14px/1.3 "Stash Rubik", var(--font); }
  .rq-news small { display:block; margin-top:1px; font:400 12.5px/1.3 var(--font); color:var(--ink2); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .rq-news .btn { height:32px; padding:0 14px; font-size:13px; flex:none; }
  .rq-news .x { flex:none; width:28px; height:28px; margin:-4px -4px 0 0; border:0; border-radius:8px; background:none; color:var(--ink2); display:grid; place-items:center; cursor:pointer; }
  .rq-news.fresh { animation:rq-in .42s var(--spring, cubic-bezier(.2,.9,.3,1.2)) both; }
  @keyframes rq-in { from { transform:translateY(-6px) scale(.98); opacity:0; } to { transform:none; opacity:1; } }
  @media (prefers-reduced-motion: reduce) { .rq-news.fresh { animation:none; } }
  .rq-panel textarea { width:100%; min-height:92px; padding:12px 14px; border:0; border-radius:12px; background:var(--well); color:var(--ink); font:400 16px/1.45 "Stash Rubik", var(--font); resize:none; box-sizing:border-box; }
  .rq-panel textarea:focus-visible { outline:2px solid var(--focus); outline-offset:2px; }
  .rq-count { display:block; margin:6px 2px 0; text-align:end; font:400 12px/1 var(--font); color:var(--ink-3); font-variant-numeric:tabular-nums; }
  .rq-hint { display:flex; gap:8px; align-items:flex-start; margin:12px 0 16px; color:var(--ink2); font-size:13px; line-height:1.45; }
  .rq-hint .i { flex:none; margin-top:2px; }
  .rq-quote { margin:0 0 14px; padding:12px 14px; border-radius:12px; background:var(--well); }
  .rq-quote p { margin:0; font:500 16px/1.4 "Stash Rubik", var(--font); overflow-wrap:anywhere; }
  .rq-quote small { display:block; margin-top:4px; color:var(--ink2); font-size:12.5px; }
  .rq-h3 { margin:16px 0 8px; font:600 12px/1 var(--font); color:var(--ink2); letter-spacing:.02em; }
  .rq-way { display:flex; align-items:center; gap:12px; width:100%; min-height:52px; margin:0 0 8px; padding:8px 12px; border:0; border-radius:12px; background:var(--sheet); box-shadow:0 0 0 1px var(--hair); color:var(--ink); font:500 15px/1.3 "Stash Rubik", var(--font); text-align:start; cursor:pointer; }
  .rq-way:active { transform:scale(.985); }
  .rq-way .ic { display:grid; place-items:center; flex:none; width:34px; height:34px; border-radius:9px; background:var(--well); }
  .rq-way input[type=file] { display:none; }
  .rq-pick { display:flex; flex-direction:column; gap:2px; max-height:240px; overflow:auto; margin:0 0 8px; }
  .rq-pick button { display:flex; align-items:center; gap:10px; padding:9px 10px; border:0; border-radius:10px; background:none; color:var(--ink); font:400 14px/1.3 "Stash Rubik", var(--font); text-align:start; cursor:pointer; }
  .rq-pick button:hover, .rq-pick button:focus-visible { background:var(--well); }
  .rq-pick small { color:var(--ink2); margin-inline-start:auto; flex:none; font-size:12px; }
  .rq-fill { display:flex; align-items:center; gap:10px; padding:10px 0; border-top:1px solid var(--hair); }
  .rq-fill:first-of-type { border-top:0; }
  .rq-fill .open { flex:1; min-width:0; border:0; background:none; padding:0; color:inherit; font:inherit; text-align:start; cursor:pointer; }
  .rq-fill b { display:block; font:500 14px/1.3 "Stash Rubik", var(--font); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .rq-fill small { display:block; color:var(--ink2); font-size:12.5px; }
  .rq-fill .btn { flex:none; height:32px; font-size:13px; }
  .rq-acts { display:flex; gap:8px; margin-top:16px; } .rq-acts .btn { flex:1; }
  .rq-panel .btn[aria-busy="true"] { opacity:.6; pointer-events:none; }`;
  document.head.append(style);

  // ——— the server (or the made-up class) ———
  const api = {
    list: c => (be() ? be().requests(c) : pretend.list(c)),
    ask: (c, t, cid) => (be() ? be().askClass(c, t, cid) : pretend.ask(c, t)),
    fill: (r, it) => (be() ? be().fillRequest(r, it.id) : pretend.fill(r, it)),
    thank: (r, item) => (be() ? be().thankRequest(r, item) : pretend.thank(r, item)),
    close: (r, how) => (be() ? be().closeRequest(r, how) : pretend.close(r, how)),
    seen: c => (be() ? be().requestsSeen(c) : pretend.seen(c)),
  };
  const ready = () => !missing && (!LIVE || !!be());

  async function load(c, { fresh = false } = {}) {
    if (!c || !ready()) return;
    try {
      const r = await api.list(c.id);
      const before = data.get(c.id);
      data.set(c.id, { ...r, at: Date.now() });
      const kept = shownNews.get(c.id) || [];
      const add = (r.news || []).filter(n => !kept.some(k => k.request_id === n.request_id && k.item_id === n.item_id && k.kind === n.kind));
      if (add.length) {
        shownNews.set(c.id, [...kept, ...add.map(n => ({ ...n, fresh: true }))]);
        if (fresh && before) for (const n of add) say(`<span>${ic(n.kind === "thanked" ? "thumb" : "check", "s")}</span><span>${esc(newsLine(n, lang))}</span>`, 5000);
      }
      redraw(c);
    } catch (e) {
      if (e?.missing) { missing = true; redraw(c); }
    }
  }
  const refreshSoon = (() => { let t = null; return c => { clearTimeout(t); t = setTimeout(() => load(c, { fresh: true }), 120); }; })();

  // ——— the card ———
  const nameOf = p => (p?.user_id && p.user_id === be()?.me) || p?.user_id === "me" ? ME : p?.name || (he ? "מישהו" : "Someone");
  const faceOf = (c, p) => hub.face?.(nameOf(p), c.looks?.get?.(nameOf(p))) ?? "";

  /** The news line with the name isolated (a Hebrew name must not flip an English line, nor a Latin one a Hebrew line). */
  const lineHTML = n => {
    const name = n.by?.name || "", mark = (/^[A-Za-z0-9]/.test(name) ? "X" : "א") + "\u0001";   // keeps the maqaf rule (ל־Omer)
    return esc(newsLine({ ...n, by: { name: mark } }, lang)).replace(mark, `<bdi>${esc(name)}</bdi>`);
  };
  function newsHTML(c) {
    return (shownNews.get(c.id) || []).map((n, i) => {
      const thanks = n.kind === "thanked";
      const sub = thanks ? `“${n.text}”` : [n.item_title, `“${n.text}”`].filter(Boolean).join(" · ");
      const acts = thanks ? "" : `<button class="btn" data-act="rq-open" data-rq="${esc(n.request_id)}" data-item="${esc(n.item_id)}">${esc(w("open"))}</button>
        <button class="btn primary" data-act="rq-thank" data-rq="${esc(n.request_id)}" data-item="${esc(n.item_id)}">${esc(w("thank", { name: n.by?.name || "" }))}</button>`;
      return `<div class="rq-news ${thanks ? "rq-thx" : ""} ${n.fresh ? "fresh" : ""}" role="status" data-n="${i}">
        ${faceOf(c, n.by)}<span class="t"><b>${lineHTML(n)}</b><small dir="auto">${esc(sub)}</small></span>
        <button class="x" data-act="rq-dismiss" data-n="${i}" aria-label="${he ? "סגירה" : "Dismiss"}">${ic("x", "s")}</button>${acts ? `<span class="acts">${acts}</span>` : ""}</div>`;
    }).join("");
  }

  function rowHTML(c, r) {
    const sub = [r.mine ? esc(w("yourRequest")) : `<bdi>${esc(nameOf(r.asked_by))}</bdi>`, esc(ago(r.created_at, Date.now(), lang)),
      r.fills?.length ? `<span class="ok">${esc(stateLine(r, lang))}</span>` : esc(stateLine(r, lang))].join(" · ");
    const act = r.mine ? "" : `<button class="btn" data-act="rq-have" data-rq="${esc(r.request_id)}">${esc(w("have"))}</button>`;
    return `<div class="rq-row">${faceOf(c, r.mine ? { user_id: "me" } : r.asked_by)}
      <button class="rq-main" data-act="rq-detail" data-rq="${esc(r.request_id)}"><span class="rq-text" dir="auto">${esc(r.text)}</span><span class="rq-sub">${sub}</span></button>${act}</div>`;
  }

  function inner(c) {
    const d = data.get(c.id);
    if (!d) return "";
    const { open } = sortForCard(d.requests);
    const more = open.length - SHOWN;
    return `<div class="rq-head"><h2 id="rq-h-${esc(c.id)}">${esc(w("title"))}</h2>${open.length ? `<span class="rq-n" aria-label="${open.length}">${open.length}</span>` : ""}<span class="grow"></span>
      ${open.length ? `<button class="btn quiet" data-act="rq-ask">${ic("plus", "s")}<span>${esc(w("askShort"))}</span></button>` : ""}</div>
      ${newsHTML(c)}
      ${open.length ? open.slice(0, SHOWN).map(r => rowHTML(c, r)).join("")
        : `<button class="rq-empty" data-act="rq-ask"><span class="ic">${ic("chat", "s")}</span><span>${esc(w("emptyLine"))}</span></button>`}
      ${more > 0 ? `<button class="rq-more" data-act="rq-all">${esc(w("more", { n: more }))}</button>` : ""}`;
  }

  const card = c => (ready() && data.has(c.id) ? `<section class="rq" data-rq-course="${esc(c.id)}" aria-labelledby="rq-h-${esc(c.id)}" lang="${lang}">${inner(c)}</section>` : "");
  function redraw(c) {
    const el = document.querySelector(`.rq[data-rq-course="${CSS.escape(c.id)}"]`);
    if (el) { const html = card(c); if (html) el.outerHTML = html; else el.remove(); }
    else if (c === course() && card(c)) hub.render();   // first load: the card has no place yet
    for (const n of shownNews.get(c.id) || []) n.fresh = false;
  }
  hub.hooks.requestsCard = c => { if (c && !data.has(c.id)) load(c); return c ? card(c) : ""; };

  // ——— live: follow the course on screen (wraps whatever live.js puts in hooks.course) ———
  let innerCourse = hub.hooks.course, followFor = null, stop = null, timer = null;
  Object.defineProperty(hub.hooks, "course", { configurable: true, enumerable: true,
    get: () => c => { innerCourse?.(c); follow(c); }, set: f => { innerCourse = f; } });
  function follow(c) {
    const want = c && !document.hidden && !missing ? c.id : null;
    if (want === followFor) { if (want && !stop && be()) listen(c); return; }
    followFor = want; stop?.then(f => f?.()); stop = null; clearInterval(timer);
    if (!want) return;
    if (be()) listen(c);
    timer = setInterval(() => { if (!document.hidden && !hub.$(".panel")) load(c, { fresh: true }); }, 60_000);
  }
  function listen(c) { stop = be().notices(c.id, p => { if (p?.kind === "request") refreshSoon(c); }).catch(() => null); }
  document.addEventListener("visibilitychange", () => { const c = S.view === "class" ? null : course(); follow(c); if (c && !document.hidden) load(c, { fresh: true }); });

  // ——— sheets ———
  const findReq = (c, id) => data.get(c.id)?.requests?.find(r => r.request_id === id);
  const fail = st => say(`<span>${esc(w(st in { bad_text: 1, too_many_open: 1, slow_down: 1, own_request: 1, not_found: 1, full: 1, already: 1 } ? st : st === "closed" ? "closedNow" : "failed"))}</span>`, 5000);

  function askSheet(from) {
    const c = course(); if (!c) return;
    openPanel(`${head(esc(w("ask")))}<div class="p-body">
      <label class="rq-label"><textarea id="rq-text" aria-label="${esc(w("ask"))}" maxlength="200" dir="auto" placeholder="${esc(w("placeholder"))}" enterkeyhint="send"></textarea></label>
      <span class="rq-count" id="rq-count" aria-live="polite">0/200</span>
      <p class="rq-hint">${ic("people", "s")}<span>${esc(w("askHint"))}</span></p>
      <button class="btn primary big" style="width:100%" data-act="rq-send-ask" disabled>${esc(w("askShort"))}</button></div>`,
      { w: 460, label: w("ask"), from, cls: "rq-panel", onMount: p => {
        const ta = p.querySelector("#rq-text"), btn = p.querySelector("[data-act='rq-send-ask']");
        ta.addEventListener("input", () => { p.querySelector("#rq-count").textContent = `${cleanText(ta.value).length}/200`; btn.disabled = !textOk(ta.value); });
        ta.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && textOk(ta.value)) { e.preventDefault(); btn.click(); } });
        setTimeout(() => ta.focus(), 60);
      } });
  }
  async function sendAsk(btn) {
    const c = course(), ta = document.querySelector("#rq-text"); if (!c || !ta || !textOk(ta.value)) return;
    btn.setAttribute("aria-busy", "true");
    const cid = btn.dataset.cid || (btn.dataset.cid = crypto.randomUUID());   // a second tap is the same request
    try {
      const r = await api.ask(c.id, cleanText(ta.value), cid);
      if (r.status !== "ok" && r.status !== "duplicate") { btn.removeAttribute("aria-busy"); return fail(r.status); }
      hub.closeAll(); await load(c);
      say(`<span>${ic("check", "s")}</span><span>${esc(w("askedOk"))}</span>`, 4500);
    } catch { btn.removeAttribute("aria-busy"); fail("failed"); }
  }

  const KIND_IC = { photo: "photo", pdf: "file", file: "file", screenshot: "photo", link: "link", note: "note" };
  function haveSheet(id, from) {
    const c = course(), r = c && findReq(c, id); if (!r) return;
    const items = [...(c.items || []), ...(c.files || [])].filter(i => !i.sending && i.uploading == null && i.id && (!LIVE || i.live)).slice(0, 12);
    openPanel(`${head(esc(w("have")))}<div class="p-body">
      <div class="rq-quote"><p dir="auto">${esc(r.text)}</p><small>${esc(nameOf(r.asked_by))} · ${esc(ago(r.created_at, Date.now(), lang))}</small></div>
      <p class="rq-h3">${esc(w("answerWith"))}</p>
      <label class="rq-way"><span class="ic">${ic("photo", "s")}</span><span>${esc(w("photoOrFile"))}</span><input type="file" id="rq-file" accept="image/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.zip,.key,.pages,.numbers"></label>
      <button class="rq-way" data-act="rq-way-text"><span class="ic">${ic("link", "s")}</span><span>${esc(w("linkOrNote"))}</span></button>
      <div id="rq-textway" hidden><textarea id="rq-answer" maxlength="5000" dir="auto" placeholder="${esc(w("linkOrNoteHint"))}"></textarea>
        <div class="rq-acts"><button class="btn primary" data-act="rq-send-text" data-rq="${esc(r.request_id)}" disabled>${esc(w("send"))}</button></div></div>
      <p class="rq-h3">${esc(w("alreadyHere"))}</p>
      <div class="rq-pick" role="list">${items.length ? items.map(i => `<button role="listitem" data-act="rq-pick" data-rq="${esc(r.request_id)}" data-item="${esc(i.id)}">${ic(KIND_IC[i.kind] || "note", "s")}<span dir="auto">${esc(i.title || (i.text || "").slice(0, 60))}</span><small>${esc(i.by === ME ? w("yours") : i.by || "")}</small></button>`).join("")
        : `<p class="rq-hint">${esc(w("nothingHere"))}</p>`}</div></div>`,
      { w: 460, label: w("have"), from, cls: "rq-panel", onMount: p => {
        const ta = p.querySelector("#rq-answer"), send = p.querySelector("[data-act='rq-send-text']");
        ta.addEventListener("input", () => { send.disabled = !ta.value.trim(); });
        p.querySelector("#rq-file").addEventListener("change", e => { const f = e.target.files?.[0]; if (f) answerWith(r, { file: f }, e.target.closest("label")); });
      } });
  }

  /** Add the answer to the course (as any item: everyone sees it), then attach it to the request. */
  async function answerWith(r, { file = null, text = null, item = null }, btn) {
    const c = course(); if (!c) return;
    btn?.setAttribute("aria-busy", "true");
    try {
      let it = item;
      if (!it) {
        const t = String(text || "").trim();
        const isLink = !file && /^(https?:\/\/\S+|[^\s/:@]+\.[a-z]{2,}(\/\S*)?)$/i.test(t);
        const url = isLink ? (/^https?:\/\//i.test(t) ? t : "https://" + t) : null;
        if (be()) {
          const cid = crypto.randomUUID();
          const row = file ? await be().shareFile(c.id, file, null, cid, undefined, file.name)
            : await be().share(c.id, isLink ? { kind: "link", url } : { kind: "text", body: t.slice(0, 5000) }, null, cid);
          const id = row?.duplicate_of || row?.id;
          if (!id) throw new Error("no item");
          it = { id };
        } else {
          it = hub.m({ kind: file ? (file.type.startsWith("image/") ? "photo" : "pdf") : isLink ? "link" : "note", title: file ? file.name : isLink ? url : "",
                       text: file || isLink ? undefined : t, url: url || undefined, dom: isLink ? url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0] : undefined, by: ME, ago: "now" });
          hub.addItem(it, false);
        }
      }
      const res = await api.fill(r.request_id, it);
      if (res.status !== "ok") { btn?.removeAttribute("aria-busy"); return fail(res.status); }
      hub.closeAll(); await load(c);
      say(`<span>${ic("check", "s")}</span><span>${esc(w("sentTo", { name: nameOf(r.asked_by) }))}</span>`, 5000);
    } catch { btn?.removeAttribute("aria-busy"); fail("failed"); }
  }

  function detailSheet(id, from) {
    const c = course(), r = c && findReq(c, id); if (!r) return;
    const open = r.state === "open", staff = ["owner", "helper"].includes(c.myRole);
    const fills = (r.fills || []).map(f => `<div class="rq-fill">${faceOf(c, f.by)}
      <button class="open" data-act="rq-open" data-rq="${esc(r.request_id)}" data-item="${esc(f.item_id)}"><b dir="auto">${esc(f.item?.title || f.item?.body?.slice(0, 60) || f.item?.url || "")}</b><small>${esc(f.mine ? w("yours") : nameOf(f.by))} · ${esc(ago(f.created_at, Date.now(), lang))}</small></button>
      ${r.mine && open && !f.thanked ? `<button class="btn primary" data-act="rq-thank" data-rq="${esc(r.request_id)}" data-item="${esc(f.item_id)}">${esc(w("thank", { name: nameOf(f.by) }))}</button>` : f.thanked ? `<span class="rq-sub">${ic("check", "s")}</span>` : ""}</div>`).join("");
    const acts = r.mine && open ? `<div class="rq-acts"><button class="btn" data-act="rq-close" data-how="withdrawn" data-rq="${esc(r.request_id)}">${esc(w("withdraw"))}</button>
        <button class="btn" data-act="rq-close" data-how="done" data-rq="${esc(r.request_id)}">${esc(w("close"))}</button></div>`
      : open && !r.mine ? `<div class="rq-acts"><button class="btn primary" data-act="rq-have" data-rq="${esc(r.request_id)}">${esc(w("have"))}</button>
        ${staff ? `<button class="btn" data-act="rq-close" data-how="removed" data-rq="${esc(r.request_id)}">${esc(w("takeDown"))}</button>` : ""}</div>` : "";
    openPanel(`${head(esc(w("title")))}<div class="p-body">
      <div class="rq-quote"><p dir="auto">${esc(r.text)}</p><small>${esc(r.mine ? w("yourRequest") : nameOf(r.asked_by))} · ${esc(ago(r.created_at, Date.now(), lang))} · ${esc(stateLine(r, lang))}</small></div>
      ${fills}${acts}</div>`, { w: 460, label: w("title"), from, cls: "rq-panel" });
  }

  function allSheet(from) {
    const c = course(), d = c && data.get(c.id); if (!d) return;
    const { open, closed } = sortForCard(d.requests);
    openPanel(`${head(esc(w("title")))}<div class="p-body rq">${[...open, ...closed].map(r => rowHTML(c, r)).join("")}</div>`, { w: 460, label: w("title"), from, cls: "rq-panel" });
  }

  async function thank(rid, item, btn) {
    const c = course(); if (!c) return;
    btn?.setAttribute("aria-busy", "true");
    const r = findReq(c, rid), f = r?.fills?.find(x => x.item_id === item);
    const name = f ? nameOf(f.by) : (shownNews.get(c.id) || []).find(n => n.request_id === rid)?.by?.name || "";
    try {
      const res = await api.thank(rid, item);
      if (res.status !== "ok") { btn?.removeAttribute("aria-busy"); return fail(res.status); }
      shownNews.set(c.id, (shownNews.get(c.id) || []).filter(n => n.request_id !== rid));
      if (hub.$(".rq-panel")) hub.closeAll();
      await load(c);
      say(`<span>${ic("thumb", "s")}</span><span>${esc(w("thanked", { name }))}</span>`, 4500);
    } catch { btn?.removeAttribute("aria-busy"); fail("failed"); }
  }

  async function close(rid, how, btn) {
    const c = course(); if (!c) return;
    btn?.setAttribute("aria-busy", "true");
    try { const res = await api.close(rid, how); if (res.status !== "ok" && res.status !== "closed") return fail(res.status); hub.closeAll(); await load(c); }
    catch { btn?.removeAttribute("aria-busy"); fail("failed"); }
  }

  async function dismiss(i) {
    const c = course(); if (!c) return;
    const list = shownNews.get(c.id) || [];
    list.splice(Number(i), 1); shownNews.set(c.id, list);
    if (!list.length) api.seen(c.id).catch(() => {});
    redraw(c);
  }

  function openFilled(rid, item, from) {
    const c = course(); if (!c) return;
    const list = shownNews.get(c.id) || [];
    if (list.some(n => n.request_id === rid && n.item_id === item)) { api.seen(c.id).catch(() => {}); }
    if (hub.findItem?.(item)) { hub.closeAll(true); return hub.openItem(item, from); }
    detailSheet(rid, from);   // not in this page's list yet: the request shows it
  }

  document.addEventListener("click", e => {
    const a = e.target.closest("[data-act]"); if (!a || !a.dataset.act.startsWith("rq-")) return;
    const id = a.dataset.rq;
    switch (a.dataset.act) {
      case "rq-ask": askSheet(a); break;
      case "rq-send-ask": sendAsk(a); break;
      case "rq-have": haveSheet(id, a); break;
      case "rq-detail": detailSheet(id, a); break;
      case "rq-all": allSheet(a); break;
      case "rq-way-text": { const box = document.querySelector("#rq-textway"); if (box) { box.hidden = false; a.hidden = true; box.querySelector("textarea")?.focus(); } break; }
      case "rq-send-text": { const t = document.querySelector("#rq-answer")?.value; const c = course(), r = c && findReq(c, id); if (r && t?.trim()) answerWith(r, { text: t }, a); break; }
      case "rq-pick": { const c = course(), r = c && findReq(c, id), it = hub.findItem?.(a.dataset.item); if (r && it) answerWith(r, { item: it }, a); break; }
      case "rq-thank": thank(id, a.dataset.item, a); break;
      case "rq-close": close(id, a.dataset.how, a); break;
      case "rq-dismiss": dismiss(a.dataset.n); break;
      case "rq-open": openFilled(id, a.dataset.item, a); break;
    }
  });

  hub.requests = { load, openFor: c => sortForCard(data.get(c?.id)?.requests || []).open, askSheet };
  const c = course(); if (c && S.view !== "class") { follow(c); load(c); }
}
