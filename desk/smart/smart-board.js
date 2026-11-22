// The lecture map (classhub/DECISIONS.md J21, ?board=smart): the class whiteboard builds itself from the lecture.
// Parts of the lecture become columns; under each, the lecturer's own words become cards — terms, examples, "likely on
// the exam", where people got lost and when it was explained again, questions, to-dos and the class's drops. Every card
// opens its minute. After class the same map is the study sheet.
//
// Where things run (J12 · J19):
//   · the cards: rules (builder.js) on EVERY device from the shared transcript + drops → the same map everywhere, $0
//   · one summary per part: the built-in AI of the computer that is transcribing (ai-writer.js → the Mac's `ai`
//     message), checked here and by the server (ch_map_gist_put), then shared; everyone sees it written word by word
//   · what the class adds (1600_lecture_map.sql): hidden cards, questions without names, "I'm lost" counts (≥ 2 people)
// Motion (docs/design/smart-board-2026-11/RESEARCH-live-ai.md): a card makes room, then rises in; one thing at a time;
// the AI writes at reading speed with the colour sphere where it writes; everything is still at rest.
// desk.js: createSmartBoard(api) → prepare(classId) before the canvas, ready() after a load, update() on changes.
import { buildBoard, studySheet, fmt } from "./builder.js";
import { lecture as enLecture, hebrewLecture } from "./lecture.js";
import { aiSample } from "./ai-sample.js";
import { pickWriter } from "./ai-writer.js";

const COL = 272, GAP = 28, PAD = 44, TOP = 112;
const SHEET_W = PAD * 2 + 7 * COL + 6 * GAP;
const SHEET = { x: 1120 - SHEET_W, y: 0, w: SHEET_W, h: 900 };   // grows to the left: its right edge stays where r3 puts your desktop
const WORD_MS = 190;                                              // the AI writes at reading speed (~5 words a second)
const NUM = /(\b\d[\d.,]*%?|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty(?:-two)?|thirty-eight|forty|fifty|hundred|percent|half|a fifth|twice)\b)/gi;

export function createSmartBoard(api) {
  const { S, h, $, $$, esc, icon, sphere, toast } = api;
  const params = new URLSearchParams(location.search);
  const demoLang = params.get("demo") === "he" ? "he" : "en";
  const SAMPLE = demoLang === "he" ? hebrewLecture : enLecture;
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!document.querySelector("link[data-sb]")) { const l = Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL("./smart.css", import.meta.url).href });
    l.setAttribute("data-sb", ""); document.head.append(l); }

  const SB = { sid: null, map: { hidden: [], questions: [], gists: [], lost: [], ai_on: false }, board: null, inp: null, el: null,
    seen: new Set(), sig: new Map(), streams: new Map(), shown: new Set(), showHidden: new Set(), writing: null, failed: new Map(),
    writer: null, writerEl: null, mapT: 0, offNotice: null, room: null, follow: params.has("demo"), lastCol: -1,
    demo: { clock: -1, playing: false, speed: Number(params.get("speed")) || 36, sent: 0, drops: new Set(), marks: new Set(), asks: new Set(), people: null } };

  // ── setup ───────────────────────────────────────────────────────────────────────────────────────────────────
  // a whiteboard wide enough for a lecture's parts (the r3 sheet reads its size from this key once, at load)
  function prepare(classId) {
    try { const k = `classhub-r3-sheet:${classId}`, cur = JSON.parse(localStorage.getItem(k) || "null");
      if (!cur || cur.w < SHEET.w || cur.x > SHEET.x) localStorage.setItem(k, JSON.stringify(SHEET)); } catch { /* private window */ }
  }
  function mount() {
    const world = $(".surface .canvas"), sheet = world && $(".r3-sheet", world);
    if (!sheet) return false;
    if (SB.el?.isConnected) return true;
    SB.el = h(`<div class="sb-layer" aria-label="The lecture map: built from the lecture"></div>`);
    sheet.after(SB.el); SB.seen.clear(); SB.sig.clear(); SB.writerEl = null;
    SB.el.addEventListener("pointerdown", (e) => { if (e.target.closest(".sb-card, .sb-head, .sb-col-head, .sb-foot, button, input")) e.stopPropagation(); });
    SB.el.addEventListener("click", onClick);
    SB.el.addEventListener("contextmenu", onMenu);
    SB.el.addEventListener("keydown", (e) => { if ((e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) && e.target.closest(".sb-card")) { e.preventDefault(); const r = e.target.getBoundingClientRect(); openMenu(e.target.closest(".sb-card"), r.left + 24, r.top + 24); } });
    if (params.has("demo") && S.be?.kind === "mock") demoBar();
    return true;
  }
  // after every load of the desk (a lecture opened, ended, reloaded)
  function ready() {
    if (!mount()) return;
    const sid = S.sync?.sessionId || null;
    if (sid !== SB.sid) { SB.sid = sid; SB.map = { hidden: [], questions: [], gists: [], lost: [], ai_on: false }; SB.shown.clear(); SB.streams.clear(); SB.failed.clear(); }
    if (S.room && S.room !== SB.room) { SB.offNotice?.(); SB.room = S.room;
      SB.offNotice = S.room.onNotice((p) => { if (p.session_id === SB.sid && (p.kind === "map" || p.kind === "marks")) loadMapSoon(); }); }
    SB.writer ||= pickWriter({ params, sample: sampleAnswers() });
    loadMap(); update();
    if (params.has("play") && !SB.autoplayed && S.session?.state === "live") { SB.autoplayed = true; setTimeout(play, Number(params.get("delay")) || 1200); }
  }
  async function loadMap() {
    if (!SB.sid) return;
    SB.mapAt = Date.now();
    try { SB.map = await S.be.call("ch_map_state", { p_session: SB.sid }); } catch { return; }
    // a summary written in the last 40 s is written again on screen, word by word, for everyone
    for (const g of SB.map.gists) { const k = String(g.part); if (!SB.shown.has(k)) { SB.shown.add(k); if (Date.now() - Date.parse(g.at) < 40_000 && !SB.streams.has(k)) stream(k, g.gist, true); } }
    update();
  }
  function loadMapSoon() { clearTimeout(SB.mapT); SB.mapT = setTimeout(loadMap, 250); }

  // ── what goes in: the shared transcript and drops (real sync) + what the class added (ch_map_state) ─────────────
  function input() {
    const lines = [...(S.lines || [])].sort((a, b) => a.t_ms - b.t_ms).map((l) => ({ segment_id: String(l.segment_id), n: l.n, t_ms: l.t_ms, text: l.text, lang: l.lang }));
    const live = S.session?.state === "live" && !!S.sync?.sessionId && S.sync.sessionId === S.session.session_id;
    const drops = (S.drops || []).filter((d) => d.item).map((d) => { const it = d.item, img = it.kind === "screenshot" || /^image\//.test(it.file?.type || "");
      return { id: d.drop_id, t_ms: d.anchor?.t_ms ?? d.t_ms, who: d.dropped_by?.name || "Someone", mine: d.mine, kind: img ? "slide" : it.kind === "link" ? "link" : "note",
        title: it.title || it.body || "", url: it.url, item: it }; });
    const ai = {}; for (const g of SB.map.gists || []) ai[String(g.part)] = { title: g.title, gist: g.gist, sources: (g.sources || []).map(String) };
    const lang = lines.filter((l) => /[א-ת]/.test(l.text)).length > lines.length / 2 ? "he" : "en";
    return { lines, live, lang, drops, ai, focus: [], lostMoments: SB.map.lost || [], questions: (SB.map.questions || []).map((q) => ({ ...q })) };
  }

  function update() {
    if (!mount()) return;
    // the class's additions ride on notices; without a live channel they still arrive with the transcript (≤ 1 per 5 s)
    // and every 15 s while the lecture is live
    if (SB.sid && Date.now() - (SB.mapAt || 0) > 5000) { SB.mapAt = Date.now(); loadMapSoon(); }
    const live = S.session?.state === "live";
    if (live && !SB.poll) SB.poll = setInterval(() => { if (!document.hidden) loadMap(); }, 15000);
    if (!live && SB.poll) { clearInterval(SB.poll); SB.poll = 0; }
    const inp = input();
    SB.inp = inp; SB.board = buildBoard(inp);
    draw(SB.board, inp);
    writeNext();
  }

  // ── the AI: the computer that is transcribing writes each part's summary once the part is over ───────────────────
  const iWrite = () => !!SB.writer && SB.map.ai_on && (S.session?.listening?.mine || (S.session?.state === "ended" && ["owner", "helper"].includes(S.cls?.role)));
  async function writeNext() {
    if (SB.writing || !iWrite()) return;
    const done = new Set((SB.map.gists || []).map((g) => String(g.part)));
    const chs = SB.board.chapters;
    const ch = chs.find((c, i) => (!SB.inp.live || i < chs.length - 1) && c.by !== "ai" && !done.has(c.id.slice(3)) && (SB.failed.get(c.id) || 0) < 2);
    if (!ch) return;
    const part = ch.id.slice(3), lines = SB.inp.lines.filter((l) => l.t_ms >= ch.t_ms && l.t_ms < ch.end_ms);
    if (lines.length < 2) return;
    SB.writing = part; stream(part, "", false); update();
    const r = await SB.writer.write(lines, SB.inp.lang, (p) => { if (p.gist) stream(part, p.gist, false); }).catch(() => null);
    let ok = false;
    if (r) {
      stream(part, r.gist, true);
      const put = await S.be.call("ch_map_gist_put", { p_session: SB.sid, p_part: part, p_title: r.title, p_gist: r.gist, p_sources: r.sources,
        p_lang: SB.inp.lang, p_model: r.model }).catch(() => ({ status: "error" }));
      ok = put.status === "ok"; if (ok) SB.shown.add(part);
    }
    if (!ok) { SB.failed.set(ch.id, (SB.failed.get(ch.id) || 0) + 1); const s = SB.streams.get(part); clearInterval(s?.timer); SB.streams.delete(part); }
    SB.writing = null; await loadMap(); setTimeout(writeNext, 400);
  }
  // A summary on screen grows at reading speed, whatever speed the model writes at: `text` is what exists so far.
  function stream(part, text, final) {
    let s = SB.streams.get(part);
    if (!s) { s = { words: [], shown: 0, final: false, timer: 0 }; SB.streams.set(part, s); }
    s.words = String(text).split(/\s+/).filter(Boolean); s.final = final;
    if (reduce()) s.shown = s.words.length;
    if (!s.timer) s.timer = setInterval(() => {
      if (s.shown < s.words.length) { s.shown++; paintStream(part); }
      else if (s.final) { clearInterval(s.timer); s.timer = 0; setTimeout(() => { SB.streams.delete(part); presence(null, false); update(); }, 900); }
    }, WORD_MS);
    paintStream(part);
  }
  function paintStream(part) {
    const s = SB.streams.get(part), col = SB.el && $(`.sb-col[data-id="ch:${CSS.escape(part)}"]`, SB.el); if (!s || !col) return;
    const g = $(".sb-gist", col); if (!g) return;
    g.className = "sb-gist ai writing";
    if (!g.querySelector(".sb-txt") || $$(".w", g).length > s.shown) g.innerHTML = `<span class="sb-txt" dir="auto"></span>`;
    const txt = $(".sb-txt", g);
    if (!s.shown) txt.innerHTML = `<span class="sb-wait">${SB.writing === part && S.session?.listening?.mine ? "Stash is writing on your computer…" : "Stash is writing…"}</span>`;
    else { $(".sb-wait", txt)?.remove(); for (let i = $$(".w", g).length; i < s.shown; i++) txt.append(Object.assign(document.createElement("span"), { className: "w", textContent: s.words[i] + " " })); }
    presence(g, true);
  }
  // the colour sphere sits where the AI writes and glides from part to part; it rests (and stops drawing) when done
  function presence(target, on) {
    if (!SB.el) return;
    if (!SB.writerEl || !SB.writerEl.isConnected) { SB.writerEl = h(`<div class="sb-writer" aria-hidden="true"></div>`); SB.el.append(SB.writerEl);
      if (sphere) { SB.writerSph = sphere(18); SB.writerEl.append(SB.writerSph.cv); } }
    if (!on || !target || !SB.streams.size) { SB.writerEl.classList.remove("on"); SB.writerSph?.done(); return; }
    const lr = SB.el.getBoundingClientRect(), tr = target.getBoundingClientRect(), z = S.cv?.C.cam.z || 1;
    SB.writerEl.style.transform = `translate(${(tr.left - lr.left) / z - 26}px, ${(tr.top - lr.top) / z}px)`;
    if (!SB.writerEl.classList.contains("on")) { SB.writerEl.classList.add("on"); SB.writerSph?.work(); }
  }

  // ── drawing ───────────────────────────────────────────────────────────────────────────────────────────────────
  const hiddenSet = () => new Set((SB.map.hidden || []).map((x) => x.card));
  function draw(board, inp) {
    const sheet = $(".r3-sheet"); if (!sheet) return;
    Object.assign(SB.el.style, { left: `${parseFloat(sheet.style.left) || 0}px`, top: `${parseFloat(sheet.style.top) || 0}px` });
    head(board, inp);
    const hidden = hiddenSet(), first = !SB.seen.size;
    const cols = $$(".sb-col", SB.el), byId = new Map(cols.map((e) => [e.dataset.id, e])), keep = new Set();
    let stagger = 0;
    board.chapters.forEach((ch, i) => {
      keep.add(ch.id);
      let col = byId.get(ch.id);
      if (!col) { col = h(`<section class="sb-col" data-id="${esc(ch.id)}" aria-label="Part ${ch.n}"><header class="sb-col-head"></header><div class="sb-cards"></div><footer class="sb-foot"></footer></section>`);
        SB.el.append(col); if (!reduce() && !first) col.classList.add("enter"); }
      Object.assign(col.style, { left: `${PAD + i * (COL + GAP)}px`, top: `${TOP}px`, width: `${COL}px` });
      col.classList.toggle("open", ch.open);
      const part = ch.id.slice(3), streaming = SB.streams.has(part);
      const hs = JSON.stringify([ch.title, ch.gist, ch.by, ch.open, streaming]);
      const hd = $(".sb-col-head", col);
      if (hd.dataset.sig !== hs) {
        hd.dataset.sig = hs;
        hd.innerHTML = `<div class="sb-num"><span>Part ${ch.n}</span>${chip(ch.t_ms)}${ch.open ? `<span class="sb-now"><i></i>Now</span>` : ""}</div>
          <h3 dir="auto">${esc(ch.title)}</h3>
          ${ch.open ? `<p class="sb-gist wait">Listening…</p>`
            : streaming ? `<p class="sb-gist ai writing"></p>`
            : ch.by === "ai" ? `<p class="sb-gist ai" dir="auto" title="Summed up by the built-in AI on the transcribing computer, from the lines it names">${esc(ch.gist)}</p>`
            : `<p class="sb-gist" dir="auto">${esc(ch.gist)}</p>`}`;
        if (streaming) paintStream(part);
      }
      const list = $(".sb-cards", col), have = new Map($$(".sb-card:not(.gone)", list).map((e) => [e.dataset.id, e]));
      const showing = SB.showHidden.has(ch.id);
      const els = ch.cards.filter((c) => !hidden.has(c.id) || showing).map((cd) => {
        const isHidden = hidden.has(cd.id), sig = JSON.stringify([cd, isHidden, ticks().filter((t) => t.startsWith(cd.id))]);
        const el = have.get(cd.id);
        if (el && SB.sig.get(cd.id) === sig) return el;
        const was = el && SB.sig.get(cd.id);
        const nel = h(card(cd, isHidden)); SB.sig.set(cd.id, sig);
        if (el) el.replaceWith(nel);
        if (!SB.seen.has(cd.id)) { SB.seen.add(cd.id); if (!first) nel.dataset.enter = String(stagger++); }
        else if (was && cd.answer && !JSON.parse(was)[0].answer && !reduce()) nel.classList.add("flip");
        if (cd.kind === "drop" && cd.drop.kind === "slide") requestAnimationFrame(() => api.fillImages?.(nel));
        return nel;
      });
      for (const [, el] of have) if (!els.includes(el) && el.isConnected) collapse(el);
      els.forEach((e, k) => { const at = [...list.children].filter((x) => !x.classList.contains("gone"))[k]; if (at !== e) list.insertBefore(e, at || null); });
      const nh = ch.cards.filter((c) => hidden.has(c.id)).length;
      const foot = $(".sb-foot", col), fs = `${nh}|${showing}`;
      if (foot.dataset.sig !== fs) { foot.dataset.sig = fs; foot.innerHTML = nh ? `<button type="button" class="sb-link" data-sb="hidden">${showing ? "Hide them again" : `${nh} hidden · Show`}</button>` : ""; }
    });
    for (const [id, el] of byId) if (!keep.has(id)) el.remove();
    // new cards: room first, then the card rises in, one after another
    for (const el of $$(".sb-card[data-enter]", SB.el)) { const k = Number(el.dataset.enter); delete el.dataset.enter; grow(el, k); }
    const n = board.chapters.length - 1;
    if (SB.follow && SB.demo.playing && n >= 0 && n !== SB.lastCol) { SB.lastCol = n; followTo(n); }
  }
  function grow(el, k) {
    if (reduce()) return;
    const hgt = el.offsetHeight, d = k * 160;
    el.animate([{ height: "0px", marginTop: "-10px", paddingTop: "0px", paddingBottom: "0px", opacity: 0 }, { height: `${hgt}px`, marginTop: "0px", opacity: 0 }],
      { duration: 300, delay: d, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" });
    el.animate([{ opacity: 0, transform: "translateY(10px) scale(.98)" }, { opacity: 1, transform: "none" }],
      { duration: 440, delay: d + 220, easing: "cubic-bezier(.2,.9,.25,1.04)", fill: "backwards" });
  }
  function collapse(el) {
    if (el.classList.contains("gone")) return;
    el.classList.add("gone");
    if (reduce()) return el.remove();
    const hgt = el.offsetHeight;
    el.animate([{ height: `${hgt}px`, opacity: 1 }, { height: "0px", opacity: 0, marginTop: "-10px", paddingTop: "0px", paddingBottom: "0px" }],
      { duration: 260, easing: "cubic-bezier(.4,0,.2,1)" }).finished.then(() => el.remove(), () => el.remove());
  }
  function head(board, inp) {
    let hd = $(".sb-head", SB.el);
    if (!hd) { hd = h(`<div class="sb-head"><span class="sb-sph" aria-hidden="true"></span><div class="sb-head-t"><b></b><span></span></div><span class="grow"></span><span class="sb-head-act"></span></div>`);
      SB.el.prepend(hd); if (sphere) $(".sb-sph", hd).replaceChildren(sphere(18).cv); }
    const c = board.counts, any = board.chapters.length;
    const sig = JSON.stringify([c, any, inp.live]);
    if (hd.dataset.sig === sig) return;
    hd.dataset.sig = sig;
    $(".sb-head-t b", hd).textContent = inp.live && any ? "The lecture map · building as the lecturer talks" : "The lecture map";
    $(".sb-head-t span", hd).textContent = any ? [c.terms && `${c.terms} term${c.terms > 1 ? "s" : ""}`, c.examples && `${c.examples} example${c.examples > 1 ? "s" : ""}`,
      c.exam && `${c.exam} likely on the exam`, c.questions && `${c.questions} question${c.questions > 1 ? "s" : ""}${c.open ? ` · ${c.open} open` : " · all explained"}`].filter(Boolean).join(" · ") || "Listening…"
      : inp.live ? "It builds itself as the lecturer talks: parts, terms, examples, exam hints. Start transcribing in Stash on your Mac." : "Nothing was transcribed in this lecture.";
    $(".sb-head-act", hd).innerHTML = `${inp.live ? `<button type="button" class="sb-btn" data-sb="lost" title="Tell the class, without your name">${icon("info", "s")}I'm lost</button>` : ""}
      ${any ? `<button type="button" class="sb-btn ${inp.live ? "" : "primary"}" data-sb="study">${icon("note", "s")}Study sheet</button>` : ""}`;
  }
  function followTo(i) {
    const sheet = $(".r3-sheet"); if (!sheet || !S.cv) return;
    const sx = parseFloat(sheet.style.left) || 0, sy = parseFloat(sheet.style.top) || 0, from = Math.max(0, i - 2);
    S.cv.fitTo([{ x: sx + PAD + from * (COL + GAP) - 24, y: sy, w: (i - from + 1) * (COL + GAP) + 24, h: 760 }], { pad: 32, maxZ: 1.05, ms: reduce() ? 0 : 900 });
  }
  function overview() {
    const sheet = $(".r3-sheet"); if (!sheet || !S.cv) return;
    const sx = parseFloat(sheet.style.left) || 0, sy = parseFloat(sheet.style.top) || 0;
    const hgt = Math.max(...$$(".sb-col", SB.el).map((c) => c.offsetHeight), 500) + TOP + 40;
    S.cv.fitTo([{ x: sx, y: sy, w: PAD * 2 + Math.max(4, SB.board?.chapters.length || 0) * (COL + GAP), h: hgt }], { pad: 24, maxZ: 1, ms: reduce() ? 0 : 1100 });
  }

  // ── cards ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const chip = (t) => `<button type="button" class="sb-chip" data-t="${t}" aria-label="Open the lecture at ${fmt(t)}">${icon("play", "xs")}${fmt(t)}</button>`;
  const quote = (s) => `<q dir="auto">${esc(s).replace(NUM, "<b>$1</b>")}</q>`;
  function card(c, isHidden) {
    const acts = `<div class="sb-acts" role="group" aria-label="Card"><button type="button" data-sb="ask" title="Ask the class about this">${icon("chat", "xs")}</button>
      <button type="button" data-sb="more" title="More" aria-haspopup="menu">${icon("more", "xs")}</button></div>`;
    const tail = isHidden ? `<button type="button" class="sb-link" data-sb="unhide">Show again</button>` : acts;
    const ex = c.exam ? `<span class="sb-exam-tag">${c.exam === "twice" ? "Said twice" : "On the exam"}</span>` : "";
    const ans = (a, open) => a ? `<div class="sb-ans">${icon("check", "xs")}<div><span>Explained again ${chip(a.t_ms)}</span>${quote(a.text)}</div></div>`
      : `<div class="sb-ans open"><span>${open}</span></div>`;
    const wrap = (kind, kicker, label, body, foot = "") => `<article class="sb-card k-${kind} ${isHidden ? "is-hidden" : ""}" data-id="${esc(c.id)}" tabindex="0" aria-label="${esc(label)}">
      <div class="sb-kick">${kicker}${ex}</div>${body}<footer>${chip(c.t_ms)}${foot}<span class="grow"></span>${tail}</footer><div class="sb-askbox"></div></article>`;
    switch (c.kind) {
      case "term": return wrap("term", `${icon("text", "xs")}Term`, `Term: ${c.title}`, `<h4 dir="auto">${esc(c.title)}</h4>${quote(c.quote)}`, c.mentions?.length ? `<span class="sb-meta">said ${c.mentions.length + 1}×</span>` : "");
      case "example": return wrap("example", `${icon("compare", "xs")}Example`, "Example", `<h4 class="sm" dir="auto">${esc(c.title)}</h4>
        ${c.facts.length ? `<ul>${c.facts.map((f) => `<li dir="auto">${esc(f.text).replace(NUM, "<b>$1</b>")}</li>`).join("")}</ul>` : ""}`);
      case "exam": return wrap("exam", `${icon("exam", "xs")}Likely on the exam`, "Likely on the exam", `${quote(c.quote)}
        <p class="sb-why">${c.why === "said" ? "The lecturer said it will be on the exam." : `Said twice${c.earlier ? `, first at ${chip(c.earlier.t_ms)}` : ""}${c.why === "both" ? ", and “on the exam”." : "."}`}</p>`);
      case "lost": return wrap("lost", `<i class="dot"></i>${c.count} classmates were lost here`, `${c.count} classmates were lost here`, `${quote(c.quote)}${ans(c.answer, "Not explained again yet")}`);
      case "question": return wrap("question", `${icon("chat", "xs")}${c.mine ? "Your question · shown without your name" : "A question from the class"}`, "A question",
        `<h4 class="sm" dir="auto">${esc(c.text)}</h4>${ans(c.answer, "Open · it turns green when the lecturer covers it")}`);
      case "asked": return wrap("asked", `${icon("people", "xs")}The lecturer asked the room`, "The lecturer asked", `${quote(c.quote)}${c.answer ? `<div class="sb-ans">${icon("check", "xs")}<div><span>Answer ${chip(c.answer.t_ms)}</span>${quote(c.answer.text)}</div></div>` : ""}`);
      case "todo": return wrap("todo", `${icon("calendar", "xs")}To do`, "To do", `<ul class="sb-todo">${c.items.map((t, k) => { const id = `${c.id}#${k}`, on = ticks().includes(id);
        return `<li><button type="button" class="sb-tick ${on ? "on" : ""}" data-tick="${esc(id)}" aria-pressed="${on}" aria-label="Done">${on ? icon("check", "xs") : ""}</button><span dir="auto">${esc(t.text)}</span></li>`; }).join("")}</ul>`,
        `<span class="sb-meta">ticks are only yours</span>`);
      case "drop": { const d = c.drop;
        const body = d.kind === "slide" ? `<div class="sb-slide">${d.item ? api.pic(d.item) : ""}</div>${d.title && !/\.(png|jpe?g|heic|webp)$/i.test(d.title) ? `<p class="sb-cap" dir="auto">${esc(d.title)}</p>` : ""}`
          : d.kind === "link" ? `<div class="sb-linkp">${icon("link", "s")}<div><b dir="auto">${esc(d.title || d.url)}</b><small>${esc(hostOf(d.url))}</small></div></div>`
          : `<p class="sb-note" dir="auto">${esc(d.title)}</p>`;
        return `<article class="sb-card k-drop ${isHidden ? "is-hidden" : ""}" data-id="${esc(c.id)}" tabindex="0" aria-label="A drop"><div class="sb-kick">${icon(d.kind === "slide" ? "photo" : d.kind === "link" ? "link" : "note", "xs")}<span dir="auto">${esc(d.who)}</span>&nbsp;dropped ${d.kind === "slide" ? "a picture" : d.kind === "link" ? "a link" : "a note"}</div>
          ${body}<footer>${chip(c.t_ms)}<span class="grow"></span>${isHidden ? tail : `<div class="sb-acts"><button type="button" data-sb="more" title="More" aria-haspopup="menu">${icon("more", "xs")}</button></div>`}</footer></article>`; }
    }
    return "";
  }
  const hostOf = (u) => { try { return new URL(u).host; } catch { return ""; } };

  // ── what you do on the map ────────────────────────────────────────────────────────────────────────────────────
  const tickKey = () => `classhub-map-ticks:${SB.sid}`;
  const ticks = () => { try { return JSON.parse(localStorage.getItem(tickKey()) || "[]"); } catch { return []; } };
  const findCard = (id) => SB.board?.chapters.flatMap((c) => c.cards).find((x) => x.id === id);
  function onClick(e) {
    const t = e.target.closest(".sb-chip"); if (t) { e.stopPropagation(); return minute(Number(t.dataset.t), t); }
    const tk = e.target.closest("[data-tick]");
    if (tk) { const all = ticks(), id = tk.dataset.tick; try { localStorage.setItem(tickKey(), JSON.stringify(all.includes(id) ? all.filter((x) => x !== id) : [...all, id])); } catch { /* private window */ } return update(); }
    const b = e.target.closest("[data-sb]"); if (!b) return;
    const el = b.closest(".sb-card"), id = el?.dataset.id, act = b.dataset.sb;
    if (act === "study") return openStudy();
    if (act === "lost") return lost();
    if (act === "hidden") { const ch = b.closest(".sb-col").dataset.id; if (SB.showHidden.has(ch)) SB.showHidden.delete(ch); else SB.showHidden.add(ch); return update(); }
    if (act === "unhide") return hide(id, false);
    if (act === "ask") return askBox(el, findCard(id));
    if (act === "more") { const r = b.getBoundingClientRect(); return openMenu(el, r.left, r.bottom + 4); }
  }
  async function hide(id, on = true) {
    if (!id || !SB.sid) return;
    const prev = SB.map.hidden || []; SB.map = { ...SB.map, hidden: on ? [...prev.filter((x) => x.card !== id), { card: id, mine: true }] : prev.filter((x) => x.card !== id) };
    update();
    const r = await S.be.call("ch_map_hide", { p_session: SB.sid, p_card: id, p_hidden: on }).catch(() => ({ status: "error" }));
    if (r.status !== "ok") { SB.map = { ...SB.map, hidden: prev }; update(); return toast("Couldn't change that card"); }
    if (on) toast("Hidden for the class", () => hide(id, false));
  }
  async function lost() {
    if (!SB.sid) return;
    const r = await S.be.call("ch_live_mark", { p_session: SB.sid, p_kind: "lost" }).catch(() => ({ status: "error" }));
    toast(r.status === "ok" ? "Marked, without your name. The class sees it once someone else is lost here too." : r.status === "already" ? "Already marked this moment" : "Couldn't mark that");
  }
  function askBox(el, cd) {
    if (!el || !cd) return;
    const box = $(".sb-askbox", el); if (!box) return; if (box.firstChild) return box.replaceChildren();
    box.append(h(`<form class="sb-askf"><input placeholder="Ask the class about this…" aria-label="Your question" maxlength="200" dir="auto"><span class="fine">Shown without your name</span></form>`));
    const inp = $("input", box); inp.focus();
    inp.addEventListener("keydown", (ev) => { if (ev.key === "Escape") box.replaceChildren(); });
    $("form", box).addEventListener("submit", async (ev) => { ev.preventDefault(); const text = inp.value.trim(); if (!text) return;
      inp.disabled = true;
      const r = await S.be.call("ch_map_ask", { p_session: SB.sid, p_text: text, p_card: cd.id, p_t_ms: cd.t_ms + 1 }).catch(() => ({ status: "error" }));
      if (r.status === "ok") { box.replaceChildren(); loadMap(); } else { inp.disabled = false; toast({ bad_text: "Plain words only: no links or phone numbers", slow_down: "That's a lot of questions for one lecture" }[r.status] || "Couldn't ask that"); } });
  }
  // our own menu (the same look and keys as the desk's, r3.css .r3-menu)
  let menuEl = null;
  function onMenu(e) {
    const el = e.target.closest(".sb-card"); if (!el || e.target.closest("input")) return;
    e.preventDefault(); e.stopPropagation(); openMenu(el, e.clientX, e.clientY);
  }
  function openMenu(el, x, y) {
    closeMenu();
    const id = el.dataset.id, cd = findCard(id); if (!cd) return;
    const isHidden = hiddenSet().has(id);
    const text = cd.quote || cd.text || cd.title || cd.drop?.title || (cd.items || []).map((t) => t.text).join("\n") || "";
    const items = [
      { icon: "play", label: `Open the lecture at ${fmt(cd.t_ms)}`, run: () => openTranscriptAt(cd.t_ms) },
      ...(cd.kind !== "drop" ? [{ icon: "chat", label: "Ask the class about this", run: () => askBox(el, cd) }] : []),
      ...(text ? [{ icon: "paste", label: "Copy the words", run: () => navigator.clipboard?.writeText(`${text} (${fmt(cd.t_ms)})`).then(() => toast("Copied"), () => {}) }] : []),
      "-",
      isHidden ? { icon: "eye", label: "Show again for the class", run: () => hide(id, false) } : { icon: "eye", label: "Hide for the class", run: () => hide(id, true) },
    ];
    menuEl = h(`<div class="r3-menu sb-menu" role="menu">${items.map((it, i) => it === "-" ? "<hr>" : `<button role="menuitem" data-i="${i}">${icon(it.icon, "s")}<span>${esc(it.label)}</span></button>`).join("")}</div>`);
    document.body.append(menuEl);
    const r = menuEl.getBoundingClientRect(), left = Math.max(8, Math.min(x, innerWidth - r.width - 8)), top = y + r.height > innerHeight - 8 ? Math.max(8, y - r.height) : y;
    Object.assign(menuEl.style, { left: `${left}px`, top: `${top}px`, transformOrigin: `${x - left}px ${y - top}px` });
    menuEl.animate(reduce() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "scale(.94)" }, { opacity: 1, transform: "none" }], { duration: reduce() ? 120 : 240, easing: "cubic-bezier(.2,.9,.25,1.02)" });
    const m = menuEl;
    m.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    m.addEventListener("click", (ev) => { const b = ev.target.closest("[data-i]"); if (!b) return; const it = items[+b.dataset.i]; closeMenu(); it.run(); });
    m.addEventListener("keydown", (ev) => { const bs = $$("button", m), i = bs.indexOf(document.activeElement);
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") { ev.preventDefault(); bs[(i + (ev.key === "ArrowDown" ? 1 : -1) + bs.length) % bs.length].focus(); }
      if (ev.key === "Escape") { ev.preventDefault(); closeMenu(); el.focus(); } });
    $("button", m)?.focus({ preventScroll: true });
    setTimeout(() => addEventListener("pointerdown", function away(ev) { if (!m.contains(ev.target)) { if (menuEl === m) closeMenu(); removeEventListener("pointerdown", away, true); } }, true), 0);
  }
  function closeMenu() { if (!menuEl) return; const m = menuEl; menuEl = null;
    if (reduce()) return m.remove(); m.animate([{ opacity: 1 }, { opacity: 0, transform: "scale(.98)" }], { duration: 110, easing: "ease-in" }).finished.then(() => m.remove(), () => m.remove()); }

  // a card's minute: the lines around it, the one it came from marked; "Open the transcript here" jumps there
  let pop = null;
  function closePop() { pop?.remove(); pop = null; }
  function minute(t, anchor) {
    closePop();
    const lines = SB.inp?.lines || [], i = Math.max(0, lines.findIndex((l) => l.t_ms >= t)), at = lines[i];
    pop = h(`<div class="sb-pop" role="dialog" aria-label="The lecture at ${fmt(t)}"><header><b>${fmt(t)}</b><span>in the transcript</span><button type="button" class="x" aria-label="Close">${icon("close", "s")}</button></header>
      ${lines.slice(Math.max(0, i - 1), i + 2).map((l) => `<p class="${l === at ? "on" : ""}" dir="auto"><time>${fmt(l.t_ms)}</time>${esc(l.text)}</p>`).join("")}
      <button type="button" class="sb-btn" data-go>${icon("transcript", "s")}Open the transcript here</button></div>`);
    document.body.append(pop);
    const r = anchor.getBoundingClientRect(), pw = 340;
    Object.assign(pop.style, { left: `${Math.min(innerWidth - pw - 12, Math.max(12, r.left - 20))}px`, top: `${Math.min(innerHeight - 260, r.bottom + 8)}px`, width: `${pw}px` });
    requestAnimationFrame(() => pop?.classList.add("in"));
    $(".x", pop).addEventListener("click", closePop);
    $("[data-go]", pop).addEventListener("click", () => { closePop(); openTranscriptAt(at?.t_ms ?? t); });
    pop.addEventListener("keydown", (ev) => { if (ev.key === "Escape") closePop(); });
    const p = pop; setTimeout(() => addEventListener("pointerdown", function away(ev) { if (!p.contains(ev.target)) { if (pop === p) closePop(); removeEventListener("pointerdown", away, true); } }, true), 0);
  }
  function openTranscriptAt(t) {
    if (!$('[data-win="transcript"]')) $('[data-r3="win:transcript"]')?.click();
    setTimeout(() => { const ln = $$('[data-win="transcript"] .line').find((l) => Number(l.dataset.at) >= t);
      if (!ln) return; ln.scrollIntoView({ block: "center", behavior: reduce() ? "auto" : "smooth" }); ln.classList.add("sb-hit"); setTimeout(() => ln.classList.remove("sb-hit"), 2400); }, 350);
  }

  // ── after class: the study sheet (the same map as one page, hidden cards left out; copy as text, print) ─────────
  function openStudy() {
    const hidden = hiddenSet(), b0 = SB.board; if (!b0) return;
    const b = { ...b0, chapters: b0.chapters.map((c) => ({ ...c, cards: c.cards.filter((x) => !hidden.has(x.id)) })) };
    const title = S.session?.title || "Lecture", cls = S.cls?.name || "";
    const exam = b.chapters.flatMap((c) => c.cards.filter((x) => x.kind === "exam" || x.exam));
    const open = b.chapters.flatMap((c) => c.cards.filter((x) => (x.kind === "question" || x.kind === "lost") && !x.answer));
    const todos = b.chapters.flatMap((c) => c.cards.filter((x) => x.kind === "todo"));
    const li = (t, s) => `<li><span dir="auto">${s}</span>${chip(t)}</li>`;
    const el = h(`<div class="sb-study" role="dialog" aria-modal="true" aria-label="Study sheet"><div class="sb-paper">
      <header><div><small>${esc(cls)} · study sheet</small><h2 dir="auto">${esc(title)}</h2>
        <p>${b.chapters.length} parts · built from the transcript, ${b.counts.drops} drops and the class's questions. Every line opens its minute.</p></div>
        <div class="sb-study-acts"><button type="button" class="sb-btn" data-copy>${icon("paste", "s")}Copy as text</button><button type="button" class="sb-btn" data-print>Print</button>
        <button type="button" class="sb-btn sq" data-shut aria-label="Close">${icon("close", "s")}</button></div></header>
      ${exam.length ? `<section class="sb-hot"><h3>${icon("exam", "s")}Likely on the exam</h3><ul>${exam.map((x) => li(x.t_ms, x.kind === "term" ? `<b>${esc(x.title)}</b> — ${esc(x.quote)}` : esc(x.quote))).join("")}</ul></section>` : ""}
      <div class="sb-study-cols"><div>${b.chapters.map((c) => `<section class="sb-part"><h3><span>${c.n}</span><span dir="auto" class="tt">${esc(c.title)}</span> ${chip(c.t_ms)}</h3>
        <p class="sb-gist ${c.by === "ai" ? "ai" : ""}" dir="auto">${esc(c.gist)}</p>
        <ul>${c.cards.map((x) => x.kind === "term" ? li(x.t_ms, `<b>${esc(x.title)}</b> — ${esc(x.quote)}`)
          : x.kind === "example" ? li(x.t_ms, `Example: ${esc(x.title)}${x.facts.length ? `<br><span class="sub">${x.facts.map((f) => esc(f.text)).join(" ")}</span>` : ""}`)
          : (x.kind === "lost" || x.kind === "question") && x.answer ? li(x.answer.t_ms, `${x.kind === "lost" ? `${x.count} were lost on “${esc(x.quote)}”` : `Q: ${esc(x.text)}`} → <span class="sub">${esc(x.answer.text)}</span>`)
          : x.kind === "asked" ? li(x.t_ms, `The lecturer asked: ${esc(x.quote)}${x.answer ? ` <span class="sub">${esc(x.answer.text)}</span>` : ""}`)
          : "").join("")}</ul></section>`).join("")}</div>
        <aside>${open.length ? `<section class="sb-side"><h3>Still open</h3><ul>${open.map((x) => li(x.t_ms, esc(x.text || x.quote))).join("")}</ul><p class="fine">Ask on the map, or ask Stash on your computer.</p></section>`
          : `<section class="sb-side"><h3>Questions</h3><p class="fine">Every question in class was explained again before the end.</p></section>`}
          ${todos.length ? `<section class="sb-side"><h3>To do</h3><ul>${todos.flatMap((x) => x.items).map((t) => li(t.t_ms, esc(t.text))).join("")}</ul></section>` : ""}</aside></div>
    </div></div>`);
    document.body.append(el);
    requestAnimationFrame(() => el.classList.add("in"));
    const onEsc = (e) => { if (e.key === "Escape") close(); };
    const close = () => { el.classList.remove("in"); setTimeout(() => el.remove(), reduce() ? 0 : 260); removeEventListener("keydown", onEsc); };
    addEventListener("keydown", onEsc);
    el.addEventListener("click", (e) => { if (e.target === el || e.target.closest("[data-shut]")) return close();
      const t = e.target.closest(".sb-chip"); if (t) { close(); openTranscriptAt(Number(t.dataset.t)); } });
    $("[data-copy]", el).addEventListener("click", async () => { try { await navigator.clipboard.writeText(studySheet(b, { title, className: cls })); toast("Copied the study sheet as text"); } catch { toast("Couldn't copy"); } });
    $("[data-print]", el).addEventListener("click", () => print());
    $("[data-shut]", el).focus();
  }

  // ── the demo (?backend=mock&board=smart&demo[=he]&play): a recorded lecture through the real desk + demo server ──
  // This browser is the transcribing computer; made-up classmates drop things, tap "I'm lost" and ask, through the same
  // endpoints a real class uses. The AI answers are the real model's, recorded (ai-sample.js), written at reading speed.
  function sampleAnswers() {
    if (!params.has("demo")) return null;
    const rec = aiSample[demoLang] || {};
    return { find(lines) { const n = SAMPLE.lines.find((l) => l.text === lines[0]?.text)?.n; return n == null ? null : rec[n] || null; } };
  }
  async function demoClass() {
    const r = await S.be.call("ch_create_class", { p_name: SAMPLE.className, p_my_name: demoLang === "he" ? "מאיה" : "Maya", p_platform: "web" });
    await S.be.call("ch_live_start", { p_class: r.class_id, p_title: SAMPLE.title, p_lang: SAMPLE.lang });
    history.replaceState(null, "", location.pathname + location.search + "#class=" + r.class_id);
  }
  function demoBar() {
    const stage = $(".r3-stage"); if (!stage || $(".sb-demo", stage)) return;
    const bar = h(`<div class="sb-demo" role="group" aria-label="Sample lecture"><span class="tag">Demo</span>
      <button type="button" class="sb-btn" data-demo="play">${icon("play", "s")}<span>Play the sample lecture</span></button>
      <span class="sb-clock">00:00 / ${String(SAMPLE.minutes).padStart(2, "0")}:00</span>
      <label class="sb-follow"><input type="checkbox" ${SB.follow ? "checked" : ""}> Follow</label>
      <button type="button" class="sb-btn" data-demo="all">See it all</button></div>`);
    stage.append(bar); SB.demo.bar = bar;
    $("[data-demo=play]", bar).addEventListener("click", () => (SB.demo.playing ? pause() : play()));
    $("[data-demo=all]", bar).addEventListener("click", () => { SB.follow = false; $(".sb-follow input", bar).checked = false; overview(); });
    $(".sb-follow input", bar).addEventListener("change", (e) => { SB.follow = e.target.checked; SB.lastCol = -1; update(); });
  }
  const end = () => SAMPLE.minutes * 60000;
  function clockUi() { const bar = SB.demo.bar; if (!bar) return;
    $(".sb-clock", bar).textContent = `${fmt(Math.max(0, SB.demo.clock))} / ${String(SAMPLE.minutes).padStart(2, "0")}:00`;
    $("[data-demo=play] span", bar).textContent = SB.demo.playing ? "Pause" : SB.demo.clock > 0 ? "Play" : "Play the sample lecture"; }
  async function people() {
    if (SB.demo.people) return SB.demo.people;
    const inv = await S.be.call("ch_invite", { p_class: S.cls.class_id });
    const names = [...new Set([...SAMPLE.drops.map((d) => d.who), ...(demoLang === "he" ? ["תמר", "איתי", "ליאור"] : ["Tamar", "Itai", "Ori"])])];
    SB.demo.people = {};
    for (const n of names) { const uid = `demo-${[...n].map((c) => c.charCodeAt(0).toString(16)).join("")}`; await S.be.callAs(uid, "ch_join", { p_code: inv.code, p_my_name: n }); SB.demo.people[n] = uid; }
    return SB.demo.people;
  }
  async function play() {
    if (!S.sync?.sessionId || S.session?.state !== "live" || !S.be.callAs) return toast("Start a lecture first");
    if (SB.demo.clock >= end()) return;
    const ppl = await people(), crowd = Object.values(ppl);
    SB.demo.playing = true; SB.lastCol = -1; clockUi();
    let last = performance.now(); const sid = S.sync.sessionId, D = SB.demo;
    clearInterval(D.timer);
    D.timer = setInterval(async () => {
      const t = performance.now(); D.clock = Math.max(0, D.clock) + (t - last) * D.speed; last = t;
      await S.be.call("ch_demo_clock", { p_session: sid, p_ms: Math.round(D.clock) });
      const due = SAMPLE.lines.slice(D.sent).filter((l) => l.t_ms <= D.clock);
      if (due.length) { D.sent += due.length; S.be.call("ch_live_transcript_push", { p_session: sid, p_segments: due.map(({ n, t_ms, end_ms, text }) => ({ n, t_ms, end_ms, text })) }).catch(() => {}); }
      for (const d of SAMPLE.drops) if (d.t_ms <= D.clock && !D.drops.has(d.id)) { D.drops.add(d.id); demoDrop(ppl[d.who], d, sid); }
      SAMPLE.lost.forEach((x, i) => { if (x.t_ms <= D.clock && !D.marks.has(i)) { D.marks.add(i); S.be.callAs(crowd[(i + 1) % crowd.length], "ch_live_mark", { p_session: sid, p_kind: "lost" }).catch(() => {}); } });
      for (const q of SAMPLE.questions) if (q.t_ms <= D.clock && !D.asks.has(q.id)) { D.asks.add(q.id); S.be.callAs(crowd[0], "ch_map_ask", { p_session: sid, p_text: q.text, p_t_ms: q.t_ms }).catch(() => {}); }
      if (D.clock >= end()) { D.clock = end(); pause();
        // the lecture ends: the last part closes, its summary is written, the map becomes the study sheet
        setTimeout(() => S.be.call("ch_live_end", { p_session: sid }).catch(() => {}), 900);
        setTimeout(() => { if (SB.follow) overview(); }, 1600); }
      clockUi();
    }, 100);
  }
  function pause() { SB.demo.playing = false; clearInterval(SB.demo.timer); clockUi(); update(); }
  async function demoDrop(uid, d, sid) {
    const base = { p_session: sid, p_scope: "class", p_client_id: crypto.randomUUID(), p_source: "web" };
    try {
      if (d.kind === "note") return await S.be.callAs(uid, "ch_live_drop", { ...base, p_kind: "note", p_title: "", p_body: d.title });
      if (d.kind === "link") return await S.be.callAs(uid, "ch_live_drop", { ...base, p_kind: "link", p_title: d.title, p_url: d.url });
      const blob = await svgToPng(slideArt(d.art)), name = "slide.png";
      const r = await S.be.callAs(uid, "ch_live_drop", { ...base, p_kind: "screenshot", p_title: d.title, p_file_name: name, p_file_size: blob.size, p_file_type: "image/png", p_has_thumb: false });
      await S.be.upload(r.upload_path, blob, "image/png");
      await S.be.callAs(uid, "ch_item_ready", { p_item: r.drop.item.item_id });
    } catch { /* the demo goes on without that drop */ }
  }
  // the demo's slides are drawn, then become real pictures (PNG) dropped like a phone photo; colours from the tokens
  function slideArt(kind) {
    if (kind === "chart") return `<svg viewBox="0 0 240 140"><text x="14" y="24" class="t">${demoLang === "he" ? "Elasticity" : "Referral Growth"}</text>
      ${[18, 24, 31, 42, 58, 80, 110].map((v, i) => `<rect x="${22 + i * 28}" y="${128 - v}" width="16" height="${v}" rx="3" class="${i > 3 ? "hi" : "lo"}"/>`).join("")}</svg>`;
    return `<svg viewBox="0 0 240 140"><text x="14" y="24" class="t">Referral loop</text>
      <g class="node"><rect x="16" y="56" width="62" height="28" rx="14"/><text x="47" y="74" text-anchor="middle">User</text></g>
      <g class="node"><rect x="90" y="38" width="62" height="28" rx="14"/><text x="121" y="56" text-anchor="middle">Invites</text></g>
      <g class="node"><rect x="164" y="56" width="62" height="28" rx="14"/><text x="195" y="74" text-anchor="middle">Joins</text></g>
      <path class="arr" d="M70 56 Q86 40 92 48"/><path class="arr" d="M150 48 Q166 42 176 56"/><path class="arr" d="M190 86 Q130 128 52 86"/></svg>`;
  }
  function svgToPng(svg) {
    const cs = getComputedStyle(document.documentElement), v = (n) => cs.getPropertyValue(n).trim();
    const styled = svg.replace("<svg ", `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="420" `).replace(/<text /, `<style>
      svg{background:${v("--white")}} text{font:600 11px -apple-system,sans-serif;fill:${v("--ink")}} .t{font:700 15px -apple-system,sans-serif}
      .lo{fill:${v("--sky-fill")}} .hi{fill:${v("--sky")}} .node rect{fill:${v("--butter-fill")};stroke:${v("--butter")}} .arr{fill:none;stroke:${v("--ink-3")};stroke-width:1.5}</style><text `);
    return new Promise((ok, no) => { const img = new Image(); img.onload = () => { const c = document.createElement("canvas"); c.width = 720; c.height = 420;
      c.getContext("2d").drawImage(img, 0, 0, 720, 420); c.toBlob((b) => (b ? ok(b) : no(new Error("png"))), "image/png"); };
      img.onerror = no; img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(styled); });
  }

  return { prepare, ready, update, refresh: loadMap, demoClass, openStudy, overview, state: SB };
}
