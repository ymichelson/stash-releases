// Class Hub build 7 · the exam guide on the phone hub (examguide.js has the rules, the order and the words).
// Where it shows:
//   - a quiet card on the course when an exam is within 3 weeks (from the course's dates);
//   - always, More → "Exam guide".
// The sheet: exam chips (whole course + each exam) → status line → past exams and classmates' tips on top → the guide
// (the full one a classmate's computer wrote, or the quick rules-only one built right here) → practice questions →
// flashcards (flip in place; "Flashcards for Anki or Quizlet" downloads a text file). Tapping a title or a small source
// number opens that item. Nothing here sends anything anywhere; the server AI switches are not touched.
import { CH } from "./backend.js";
import { loadGuide, rulesGuide, guideView, guideHTML, flashcardsTsv, cardsFileName, cardLine, cardFaces, guideWords, GUIDE_CSS } from "./examguide.js";

export function startExamGuide(hub) {
  const { esc, ic, say, course, openPanel, head, $, LIVE } = hub;
  const lang = hub.lang === "he" ? "he" : "en", w = guideWords(lang);
  let G = null;   // the open sheet: { c, examId, prefer, data, view, card }

  const style = document.createElement("style");
  style.textContent = GUIDE_CSS + `
  .xg-card-c { display:flex; align-items:center; gap:12px; width:100%; margin:12px 0 0; padding:14px; border:0; border-radius:14px;
    background:var(--sheet); box-shadow:0 2px 8px rgb(var(--shade-rgb) / .07), 0 0 0 1px var(--hair); color:var(--ink); text-align:start; font:inherit; font-family:"Stash Rubik", var(--font); cursor:pointer; }
  .xg-card-c:active { transform:scale(.985); } .xg-card-c .ic { display:grid; place-items:center; flex:none; width:36px; height:36px; border-radius:10px; background:var(--well); }
  .xg-card-c b { display:block; font:500 15px/1.3 "Stash Rubik", var(--font); } .xg-card-c small { display:block; margin-top:2px; font-size:12.5px; color:var(--ink2); }
  .folio .xg-card-c { width:calc(100% - 8px); margin:12px 4px 0; }
  .xg-panel .p-body { padding-bottom:28px; }
  .xg-loading { display:grid; gap:10px; padding:8px 0; } .xg-loading i { display:block; height:14px; border-radius:7px; background:var(--well); }
  .xg-loading i:nth-child(2) { width:70%; } .xg-loading i:nth-child(3) { height:64px; border-radius:12px; }`;
  document.head.append(style);

  // ——— where the data comes from ———
  const call = (name, params) => {
    const be = hub.live?.backend;
    if (!be) return Promise.reject(new Error("offline"));
    return be.ch(name, ...CH[name].map(k => params[k]));
  };
  // The made-up courses (no server): the same engine on the page's own items, rules only.
  const demoAnswer = c => ({ status: "ok", version: 1, new_item_ids: [], features: { export: false, ai: false },
    class: { class_id: c.id, name: c.name, lang, week_titles: c.weekTitles || {} },
    items: [...(c.items || []), ...(c.files || [])].filter(i => !i.sending && i.uploading == null).map(i => ({
      item_id: i.id, class_id: c.id, kind: { pdf: "file", photo: "screenshot", link: "link", note: "note" }[i.kind] || "file",
      title: i.title || "", body: i.kind === "note" ? i.text || "" : "", url: i.url || null, text: i.ocr || i.text || "",
      file_sha256: null, week: i.week ?? null, created_at: i.createdAt || new Date().toISOString(), save_count: Math.max(0, (i.savedBy || 1) - 1),
      stickers: [0, 0, 0, 0], pinned: !!i.pinned, replaces: null, group_id: null })) });

  async function fetchFor(c, examId) {
    if (!LIVE) return { rules: demoAnswer(c), exams: null, smart: null, local: null, examId: null };
    return loadGuide(call, c.id, examId);
  }

  // ——— drawing ———
  const examChips = v => v.exams.length ? `<div class="xg-exams" role="group" aria-label="${esc(w.title)}">${[{ id: "", title: w.whole }, ...v.exams].map(e =>
    `<button data-xg-exam="${esc(e.id)}" aria-pressed="${(v.exam?.id || "") === e.id}"><bdi>${esc(e.title)}</bdi>${e.date ? ` · ${esc(new Date(e.date + "T12:00:00").toLocaleDateString(lang === "he" ? "he-IL" : undefined, { day: "numeric", month: "short" }))}` : ""}</button>`).join("")}</div>` : "";

  async function draw() {
    const p = $(".panel.xg-panel"); if (!p || !G) return;
    const exam = (G.data.exams?.exams || []).find(e => e.exam_id === G.examId) || null;
    const rules = await rulesGuide(G.data.rules, exam);
    if (!$(".panel.xg-panel") || !G) return;
    G.view = guideView(G.data, rules, { lang, prefer: G.prefer });
    G.card = 0;
    const body = $(".xg-body", p);
    body.innerHTML = examChips(G.view) + guideHTML(G.view, { esc, ic });
    body.setAttribute("aria-busy", "false");
    body.setAttribute("lang", G.view.guideLang);
  }

  async function open(from, examId = null) {
    const c = course(); if (!c) return;
    G = { c, examId, prefer: null, data: null, view: null, card: 0 };
    openPanel(`${head(esc(w.title))}<div class="p-body xg" lang="${lang}"><div class="xg-body" aria-live="polite" aria-busy="true"><div class="xg-loading" aria-hidden="true"><i></i><i></i><i></i></div></div></div>`,
      { w: 600, label: w.title, from, cls: "xg-panel" });
    try {
      G.data = await fetchFor(c, examId);
      if (G.data.rules?.status === "not_allowed") { $(".panel.xg-panel .xg-body").textContent = w.notMember; return; }
      await draw();
      // "New" marks next time start from here (ch_exam_guide_seen; the server never moves it backwards)
      if (LIVE && G?.data?.rules?.version) call("ch_exam_guide_seen", { p_class: c.id, p_version: G.data.rules.version }).catch(() => {});
    } catch {
      const b = $(".panel.xg-panel .xg-body"); if (b) { b.setAttribute("aria-busy", "false"); b.textContent = w.error; }
    }
  }

  async function pickExam(id) {
    if (!G) return;
    G.examId = id || null;
    const b = $(".panel.xg-panel .xg-body"); if (b) b.setAttribute("aria-busy", "true");
    try { G.data = await fetchFor(G.c, G.examId); await draw(); } catch { if (b) b.textContent = w.error; }
  }

  function step(d) {
    const v = G?.view, deck = $(".panel.xg-panel .xg-deck"); if (!v?.cards.length || !deck) return;
    G.card = (G.card + d + v.cards.length) % v.cards.length;
    const f = cardFaces(v, G.card, esc);
    deck.querySelector(".front").innerHTML = f.front; deck.querySelector(".back").innerHTML = f.back;
    deck.querySelector(".front").hidden = false; deck.querySelector(".back").hidden = true;
    deck.querySelector(".xg-count").textContent = w.of(G.card + 1, v.cards.length);
  }
  function flip() {
    const deck = $(".panel.xg-panel .xg-deck"); if (!deck) return;
    const front = deck.querySelector(".front"), back = deck.querySelector(".back");
    front.hidden = !front.hidden; back.hidden = !front.hidden;
  }
  function exportCards() {
    const v = G?.view; if (!v?.cards.length) return;
    const blob = new Blob([flashcardsTsv(v.cards)], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = cardsFileName(G.c.name, v.exam?.title);
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    say(`<span>${ic("check", "s")}</span><span>${esc(lang === "he" ? `${v.cards.length} כרטיסיות ירדו לקובץ` : `${v.cards.length} flashcards saved to a file`)}</span>`, 4000);
  }

  // ——— the course card + the menu ———
  hub.hooks.guideCard = (c, ess) => {
    // the dates card (build 6) takes the exam out of Essentials, so its own exam dates count too
    const dated = (hub.hooks.datesRows?.(c) ?? []).filter(r => r.kind === "exam").map(r => ({ slot: "exam", at: r.at, title: r.title }));
    const line = cardLine([...(ess ?? []), ...dated], lang) ?? (new URLSearchParams(location.search).get("show") === "guide" ? w.cardAny : null);
    if (!line || (!LIVE && !(c.items || []).length)) return "";
    return `<button class="xg-card-c" data-act="exam-guide"><span class="ic">${ic("file")}</span><span><b>${esc(w.card)}</b><small>${esc(line)}</small></span></button>`;
  };

  document.addEventListener("click", e => {
    const a = e.target.closest("[data-act='exam-guide']"); if (a) { open(a); return; }
    if (!e.target.closest(".panel.xg-panel")) return;
    const t = e.target.closest("[data-xg-item],[data-xg-exam],[data-xg-mode],[data-xg-card],[data-xg-flip],[data-xg-export]"); if (!t) return;
    if (t.dataset.xgItem) { const id = t.dataset.xgItem; if (hub.findItem?.(id)) hub.openItem(id, t); else say(`<span>${esc(lang === "he" ? "הפריט הזה כבר לא בקורס." : "That item isn’t in the course any more.")}</span>`, 4000); return; }
    if (t.dataset.xgExam != null) { pickExam(t.dataset.xgExam); return; }
    if (t.dataset.xgMode) { G.prefer = t.dataset.xgMode; draw(); return; }
    if (t.dataset.xgCard) { step(+t.dataset.xgCard); return; }
    if (t.hasAttribute("data-xg-flip")) { flip(); return; }
    if (t.hasAttribute("data-xg-export")) exportCards();
  });

  hub.examGuide = { open };
  if (hub.S && hub.render) hub.render();   // the card and the menu item appear now that this module is here
  if (new URLSearchParams(location.search).get("open") === "guide") setTimeout(() => open(null), 400);
}
