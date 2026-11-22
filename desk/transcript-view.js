// Class Hub · the lecture transcript, made to be read (22 Nov 2026, docs/design/lecture-transcript-2026-11/).
// Before: one row per speech piece, each with its own mm:ss — "too zoomed in, hard to follow".
// Now, like the best note apps (Granola, Otter, Apple Notes): readable paragraphs grouped by pauses and new points,
// a quiet time marker every few minutes (not per line), chapter headings when the recap has them, the newest piece
// shown as a soft live line that settles when the next one arrives, follow-live with a "Back to now" pill when you
// scroll up, click a paragraph to see its moment (and the drops shared then), Hebrew right-to-left in Rubik, and our
// own right-click menu (copy, quote to the board, ask about this).
//
// Pure grouping (`groupTranscript`) is separate from the drawing (`renderTranscriptView`) so node tests can check it:
// classhub/desk/test/transcript-view.test.mjs.

export const PARA = {
  /** A pause this long between pieces ends a paragraph (once it has `minWords`). */
  gapMs: 2_500,
  /** Paragraphs never grow past this many words / this long (cut at the next sentence end). */
  maxWords: 110,
  maxMs: 90_000,
  /** A paragraph is not cut below this many words (no one-line paragraphs from every pause). */
  minWords: 22,
};
/** A time marker at most every few minutes (and at every chapter). */
export const MARK_EVERY_MS = 3 * 60_000;

// A sentence that opens a new point: "So…", "Now…", "Next…", "אז…", "עכשיו…", "נעבור ל…".
const OPENER_EN = /^(?:so|now|okay|ok|alright|all right|next|another|let'?s|let us|moving on|first(?:ly)?|second(?:ly)?|third(?:ly)?|finally|in summary|to summari[sz]e|right,? so)\b/i;
const OPENER_HE = /^(?:אז|עכשיו|בסדר|טוב|הלאה|נעבור|בואו|דבר נוסף|ראשית|שנית|שלישית|לסיכום|לבסוף|קודם כל|נקודה נוספת)(?=[\s,.:]|$)/;
// The lecturer flags it ("this will be on the exam", "חשוב", "שימו לב"): a small mark beside the paragraph.
const CUE = /\b(?:on the exam|for the exam|exam question|important|the key (?:idea|point)|remember this|pay attention|crucial|bottom line)\b|(?:יהיה במבחן|למבחן|שאלת מבחן|חשוב|שימו לב|תזכרו|הנקודה המרכזית|בשורה התחתונה)/i;

const words = (s) => (String(s).match(/\S+/g) || []).length;
const endsSentence = (s) => /[.!?…؟。]["”’)\]]*$/.test(String(s).trim());
const langOf = (l) => l.lang || (/[א-ת]/.test(l.text) && ((l.text.match(/[א-ת]/g) || []).length >= (l.text.match(/[A-Za-z]/g) || []).length) ? "he" : "en");
export const opensPoint = (text) => OPENER_EN.test(String(text).trim()) || OPENER_HE.test(String(text).trim());

/**
 * Lines (server segments: { segment_id?, t_ms, end_ms?, text, lang? }) → blocks to draw, in order:
 *   { kind: "chapter", title, t_ms }   from the recap
 *   { kind: "mark", t_ms }              a quiet time every ~3 minutes
 *   { kind: "para", t_ms, end_ms, lang, lines, cue }
 * `live`: the newest line is still settling (drawn soft). Never changes any words.
 */
export function groupTranscript(lines, { chapters = [], live = false } = {}) {
  const segs = [...(lines || [])].filter((l) => l && String(l.text ?? "").trim()).sort((a, b) => a.t_ms - b.t_ms || (a.segment_id ?? 0) - (b.segment_id ?? 0));
  const chaps = [...(chapters || [])].filter((c) => c && c.title && Number.isFinite(+c.t_ms)).sort((a, b) => a.t_ms - b.t_ms);
  const out = [];
  let para = null, nWords = 0, lastMark = -Infinity;
  // each chapter starts on its own line: the recap names it (segment_id), else the first line by its time (± 3 s)
  const startAt = new Map();
  for (const c of chaps) {
    let i = c.segment_id != null ? segs.findIndex((l) => l.segment_id === c.segment_id) : -1;
    if (i < 0) i = segs.findIndex((l) => l.t_ms + 3_000 >= c.t_ms);
    if (i >= 0) startAt.set(i, c);   // two on one line: the later title wins
  }
  const close = () => { if (para) { para.cue = CUE.test(para.lines.map((l) => l.text).join(" ")); out.push(para); } para = null; nWords = 0; };
  for (const [i, l] of segs.entries()) {
    const t = l.t_ms | 0, lang = langOf(l), w = words(l.text);
    const chapter = startAt.get(i) || null;
    if (chapter) { close(); out.push({ kind: "chapter", title: String(chapter.title), t_ms: t }); lastMark = t; }
    if (para) {
      const prev = para.lines.at(-1), prevEnd = prev.end_ms ?? prev.t_ms, gap = t - prevEnd, sentenceDone = endsSentence(prev.text);
      const cut = lang !== para.lang
        || (gap >= PARA.gapMs && nWords >= PARA.minWords && sentenceDone)
        || (opensPoint(l.text) && sentenceDone && nWords >= PARA.minWords)
        || ((nWords >= PARA.maxWords || t - para.t_ms >= PARA.maxMs) && sentenceDone)
        || nWords >= PARA.maxWords * 1.6;
      if (cut) close();
    }
    if (!para) {
      if (t - lastMark >= MARK_EVERY_MS) { out.push({ kind: "mark", t_ms: t }); lastMark = t; }
      para = { kind: "para", t_ms: t, end_ms: l.end_ms ?? t, lang, lines: [] };
    }
    para.lines.push({ ...l, settling: live && i === segs.length - 1 });
    para.end_ms = Math.max(para.end_ms, l.end_ms ?? t);
    nWords += w;
  }
  close();
  return out;
}

/** How readable a transcript is (for the report): blocks the eye has to parse, time labels, words per paragraph. */
export function readability(lines, opts) {
  const blocks = groupTranscript(lines, opts), paras = blocks.filter((b) => b.kind === "para");
  const ws = paras.map((p) => p.lines.reduce((a, l) => a + words(l.text), 0));
  return { lines: (lines || []).length, paragraphs: paras.length, timeLabels: blocks.filter((b) => b.kind !== "para").length,
    wordsPerParagraph: ws.length ? Math.round(ws.reduce((a, b) => a + b, 0) / ws.length) : 0 };
}

// ── the summary on top (after class, J21) ─────────────────────────────────────────────────────────────────────
// The recap's main points above the transcript, like Granola's notes over its transcript: each point jumps to its
// paragraph. The recap is the class's own (ch_live_recap: made on a Mac after the lecture, classhub/live/recap.mjs).
const WORDS = {
  en: { summary: "Summary", moments: "Key moments", exam: "On the exam", flagged: "Flagged", made: "Made from the transcript",
        madeNoAi: "Made from the transcript (no AI)", hide: "Hide summary", show: "Show summary", copyPoint: "Copy point",
        copy: "Copy", copyPara: "Copy paragraph", quote: "Quote on the whiteboard", ask: "Ask Stash about this", jump: "Go to this moment",
        copied: "Copied", notCopied: "Couldn't copy" },
  he: { summary: "סיכום", moments: "רגעים חשובים", exam: "למבחן", flagged: "סומן", made: "נוצר מהתמליל",
        madeNoAi: "נוצר מהתמליל, בלי AI", hide: "הסתרת הסיכום", show: "הצגת הסיכום", copyPoint: "העתקת הנקודה",
        copy: "העתקה", copyPara: "העתקת הפסקה", quote: "ציטוט על הלוח", ask: "לשאול את Stash על זה", jump: "מעבר לרגע הזה",
        copied: "הועתק", notCopied: "לא הצלחנו להעתיק" },
};
export const wordsFor = (lang) => WORDS[lang === "he" ? "he" : "en"];
const isHebrew = (s) => /[א-ת]/.test(s || "") && (String(s).match(/[א-ת]/g) || []).length >= (String(s).match(/[A-Za-z]/g) || []).length;

/** recap (ch_live_recap's `recap`) → what the summary shows, or null when there's nothing to show. */
// A recap line can start mid-sentence ("this will be on the exam."): shown with a capital (words unchanged).
const capital = (s) => s.replace(/^(\p{Ll})/u, (c) => c.toUpperCase());
export function summaryOf(recap) {
  if (!recap || typeof recap !== "object") return null;
  const points = (recap.chapters || []).filter((c) => c && String(c.title ?? "").trim() && Number.isFinite(+c.t_ms))
    .map((c) => ({ title: String(c.title).trim(), text: String(c.summary ?? "").trim(), t_ms: +c.t_ms, segment_id: c.segment_id ?? null }))
    .map((c) => ({ ...c, title: capital(c.title), text: c.text && c.text !== c.title ? capital(c.text) : "" }))
    .sort((a, b) => a.t_ms - b.t_ms);
  const moments = (recap.key_moments || []).filter((m) => m && String(m.text ?? "").trim() && Number.isFinite(+m.t_ms))
    .map((m) => ({ text: capital(String(m.text).trim()), t_ms: +m.t_ms, segment_id: m.segment_id ?? null, why: m.why === "exam" ? "exam" : "flagged" }))
    .sort((a, b) => a.t_ms - b.t_ms);
  if (!points.length && !moments.length) return null;
  const headline = String(recap.headline ?? "").trim();
  const lang = recap.lang === "he" || recap.lang === "en" ? recap.lang : isHebrew(headline + points.map((p) => p.title).join(" ")) ? "he" : "en";
  return { lang, headline, points, moments, noAi: recap.made_by === "extractive" };
}

/** The paragraph a summary point jumps to: the one holding its line (segment id), else the last one starting by then. */
export function paragraphFor(blocks, t_ms, segment_id = null) {
  const paras = blocks.filter((b) => b.kind === "para");
  if (segment_id != null) { const hit = paras.find((p) => p.lines.some((l) => l.segment_id === segment_id)); if (hit) return hit; }
  let best = paras[0] || null;
  for (const p of paras) if (p.t_ms <= t_ms + 500) best = p;
  return best;
}

// ── drawing ─────────────────────────────────────────────────────────────────────────────────────────────────────
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const reduceMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const STATE = new WeakMap();   // per window body: follow-live, what was already drawn, the chosen paragraph

/**
 * Draws the transcript into a window body. `o`:
 *   lines, live, header (HTML string), empty (text), chapters, drops ([{ drop_id, t_ms, item }]),
 *   stamp(ms), icon(name, size), pic(item) → HTML,
 *   onMoment(from_ms, to_ms) — a paragraph was chosen (the desk lights up the drops of that moment),
 *   menu(x, y, items) — the desk's own menu (r3.js) if there is one, else a small one here,
 *   quote(text, t_ms) — put a quote on the class whiteboard, ask(text, t_ms) — ask Stash about it, toast(text),
 *   recap — the lecture's recap (after class: its points are drawn on top, each jumping to its paragraph).
 */
export function renderTranscriptView(body, o) {
  if (!body) return;
  let st = STATE.get(body);
  if (!st) { st = { follow: true, seen: new Set(), first: true, chosen: null }; STATE.set(body, st); }
  const old = body.querySelector(".tv-scroll"), keep = old ? old.scrollTop : 0;
  const blocks = groupTranscript(o.lines, { chapters: o.chapters, live: o.live });
  const drops = [...(o.drops || [])].sort((a, b) => a.t_ms - b.t_ms);
  const stamp = o.stamp, icon = o.icon || (() => "");
  const html = blocks.map((b) => {
    if (b.kind === "chapter") return `<h4 class="tv-chapter" dir="auto"><span>${esc(b.title)}</span><time>${stamp(b.t_ms)}</time></h4>`;
    if (b.kind === "mark") return `<div class="tv-mark" aria-hidden="true"><time>${stamp(b.t_ms)}</time></div>`;
    const ds = drops.filter((d) => d.t_ms >= b.t_ms - 2_000 && d.t_ms <= b.end_ms + 2_000);
    const spans = b.lines.map((l) => {
      const key = l.segment_id ?? `${l.t_ms}`, fresh = !st.first && !st.seen.has(key);
      return `<span class="tv-s${l.settling ? " settling" : ""}${fresh ? " fresh" : ""}" data-at="${l.t_ms | 0}">${esc(l.text)}</span>`;
    }).join(" ");
    return `<div class="tv-p${b.cue ? " cue" : ""}${st.chosen === b.t_ms ? " chosen" : ""}" data-at="${b.t_ms}" data-end="${b.end_ms}" lang="${b.lang}" dir="${b.lang === "he" ? "rtl" : "ltr"}" tabindex="0">
      <p>${spans}</p>${ds.length ? `<div class="tv-drops" dir="ltr">${ds.slice(0, 4).map((d) => `<button class="tv-drop" data-drop="${esc(d.drop_id)}" title="${esc(d.item?.title || "Drop")} · ${stamp(d.t_ms)}">${o.pic ? o.pic(d.item || {}) : icon("photo", "xs")}</button>`).join("")}${ds.length > 4 ? `<span class="more">+${ds.length - 4}</span>` : ""}</div>` : ""}</div>`;
  }).join("");
  // after class: the recap's points on top (not while the lecture is live: then the newest words matter)
  const sum = !o.live && o.lines?.length ? summaryOf(o.recap) : null, W = sum ? wordsFor(sum.lang) : null;
  const sumHtml = sum ? `<section class="tv-sum${st.folded ? " folded" : ""}" lang="${sum.lang}" dir="${sum.lang === "he" ? "rtl" : "ltr"}" aria-label="${esc(W.summary)}">
      <button class="tv-sum-head" aria-expanded="${!st.folded}"><span>${esc(W.summary)}</span><i aria-hidden="true"></i></button>
      <div class="tv-sum-body">
        ${sum.headline ? `<h3 dir="auto">${esc(sum.headline)}</h3>` : ""}
        ${sum.points.length ? `<ol class="tv-points">${sum.points.map((p) => `<li><button class="tv-pt" data-at="${p.t_ms}" data-seg="${p.segment_id ?? ""}" title="${esc(W.jump)}">
          <span class="t" dir="auto">${esc(p.title)}</span>${p.text ? `<span class="d" dir="auto">${esc(p.text)}</span>` : ""}</button><time dir="ltr">${stamp(p.t_ms)}</time></li>`).join("")}</ol>` : ""}
        ${sum.moments.length ? `<h4>${esc(W.moments)}</h4><ul class="tv-points tv-moments">${sum.moments.map((m) => `<li><button class="tv-pt" data-at="${m.t_ms}" data-seg="${m.segment_id ?? ""}" title="${esc(W.jump)}">
          ${m.why === "exam" ? `<span class="tag">${esc(W.exam)}</span>` : ""}<span class="d" dir="auto">${esc(m.text)}</span></button><time dir="ltr">${stamp(m.t_ms)}</time></li>`).join("")}</ul>` : ""}
        <p class="made">${esc(sum.noAi ? W.madeNoAi : W.made)}</p>
      </div></section>` : "";
  const root = document.createElement("div");
  root.className = "tv";
  root.innerHTML = `<div class="tx-head">${o.header || ""}</div>
    <div class="tv-scroll tx" role="log" aria-live="polite" aria-label="Transcript">${sumHtml}${html || `<p class="empty">${esc(o.empty || "No transcript yet")}</p>`}</div>
    <button class="tv-now" hidden><span class="tv-dot"></span><span>Back to now</span></button>`;
  body.replaceChildren(root);
  for (const b of blocks) if (b.kind === "para") for (const l of b.lines) st.seen.add(l.segment_id ?? `${l.t_ms}`);
  const sc = root.querySelector(".tv-scroll"), pill = root.querySelector(".tv-now");
  const atEnd = () => sc.scrollHeight - sc.scrollTop - sc.clientHeight < 48;
  const showPill = () => { pill.hidden = st.follow || !o.live; };
  // follow live: stay at the newest text unless you scrolled up to read; then a pill brings you back
  requestAnimationFrame(() => {
    if (st.first && !o.live) sc.scrollTop = 0;
    else if (st.first || (st.follow && o.live)) sc.scrollTop = sc.scrollHeight; else sc.scrollTop = keep;
    st.first = false; showPill();
  });
  sc.addEventListener("scroll", () => { st.follow = atEnd(); showPill(); }, { passive: true });
  pill.addEventListener("click", () => { st.follow = true; showPill(); sc.scrollTo({ top: sc.scrollHeight, behavior: reduceMotion() ? "auto" : "smooth" }); });

  // click a paragraph: that moment (and its drops) — click again to let go
  sc.addEventListener("click", (e) => {
    if (e.target.closest(".tv-sum-head")) { st.folded = !st.folded; const box = sc.querySelector(".tv-sum");
      box.classList.toggle("folded", st.folded); e.target.closest(".tv-sum-head").setAttribute("aria-expanded", String(!st.folded)); return; }
    const pt = e.target.closest(".tv-pt");
    if (pt) { jump(+pt.dataset.at, pt.dataset.seg); return; }
    const drop = e.target.closest(".tv-drop");
    if (drop) { o.onDrop?.(drop.dataset.drop); return; }
    if (String(getSelection?.() || "").trim()) return;   // selecting text to copy, not choosing
    const p = e.target.closest(".tv-p"); if (!p) return;
    choose(p);
  });
  sc.addEventListener("keydown", (e) => { const p = e.target.closest?.(".tv-p"); if (p && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); choose(p); } });
  // a summary point → its paragraph, picked and brought to the top
  function jump(at, seg) {
    const para = paragraphFor(blocks, at, seg === "" || seg == null ? null : (isNaN(+seg) ? seg : +seg));
    const p = para && sc.querySelector(`.tv-p[data-at="${para.t_ms}"]`); if (!p) return;
    if (st.chosen !== para.t_ms) choose(p);
    const head = p.previousElementSibling?.matches(".tv-chapter, .tv-mark") ? p.previousElementSibling : p;   // keep its heading in view
    const top = head.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 8;
    sc.scrollTo({ top, behavior: reduceMotion() ? "auto" : "smooth" });
    p.focus({ preventScroll: true });
  }
  function choose(p) {
    const on = st.chosen !== +p.dataset.at;
    st.chosen = on ? +p.dataset.at : null;
    for (const x of sc.querySelectorAll(".tv-p.chosen")) x.classList.remove("chosen");
    if (on) p.classList.add("chosen");
    o.onMoment?.(on ? +p.dataset.at : null, on ? +p.dataset.end : null);
  }

  // our own right-click: copy, quote to the board, ask about this (text you selected, else the paragraph)
  sc.addEventListener("contextmenu", (e) => {
    const pt = e.target.closest(".tv-pt"), p = pt ? null : e.target.closest(".tv-p");
    if (!pt && !p) return;
    e.preventDefault(); e.stopPropagation();
    const host = pt || p, w = wordsFor(host.closest("[lang]")?.getAttribute("lang"));
    const sel = String(getSelection?.() || "").trim(), inside = sel && host.contains(getSelection().anchorNode);
    const text = inside ? sel : pt ? [...pt.querySelectorAll(".t, .d")].map((x) => x.textContent.trim()).join(" — ") : p.querySelector("p").textContent.trim();
    const at = pt ? +pt.dataset.at : +(e.target.closest(".tv-s")?.dataset.at ?? p.dataset.at);
    const items = [
      ...(pt ? [{ label: w.jump, icon: "transcript", run: () => jump(at, pt.dataset.seg) }] : []),
      { label: inside ? w.copy : pt ? w.copyPoint : w.copyPara, icon: "paste", run: () => navigator.clipboard?.writeText(text).then(() => o.toast?.(w.copied), () => o.toast?.(w.notCopied)) },
      { label: w.quote, icon: "board", run: () => o.quote?.(text, at) },
      "-",
      { label: w.ask, icon: "chat", run: () => o.ask?.(text, at) },
    ];
    (o.menu || ((x, y, its) => miniMenu(x, y, its, icon)))(e.clientX, e.clientY, items);
  });
}

// The same look as the desk's own menu (r3.css .r3-menu), so the transcript needs nothing from r3.js.
function miniMenu(x, y, items, icon) {
  document.querySelector(".tv-menu")?.remove();
  const m = document.createElement("div");
  m.className = "tv-menu r3-menu"; m.setAttribute("role", "menu");
  m.innerHTML = items.map((it, i) => it === "-" ? "<hr>" : `<button role="menuitem" data-i="${i}">${it.icon ? icon(it.icon, "s") : ""}<span dir="auto">${esc(it.label)}</span></button>`).join("");
  document.body.append(m);
  const r = m.getBoundingClientRect();
  Object.assign(m.style, { position: "fixed", left: `${Math.max(8, Math.min(x, innerWidth - r.width - 8))}px`, top: `${y + r.height > innerHeight - 8 ? Math.max(8, y - r.height) : y}px` });
  const done = () => { m.remove(); removeEventListener("pointerdown", away, true); };
  const away = (e) => { if (!m.contains(e.target)) done(); };
  addEventListener("pointerdown", away, true);
  m.addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (b) { done(); items[+b.dataset.i].run(); } });
  m.addEventListener("keydown", (e) => { if (e.key === "Escape") done(); });
  m.querySelector("button")?.focus();
}
