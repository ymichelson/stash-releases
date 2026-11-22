// Class Hub build 7 on the web desk: the "Study guide" card on the term canvas (r3.js) and the guide sheet it opens.
// The same guide as the phone hub (../hub/examguide.js): past exams and classmates' tips on top, then the full guide a
// classmate's computer wrote (marked "Outdated" when the class saved more since) or the quick rules-only guide built
// here, then practice questions and flashcards (with the Anki / Quizlet file). Real calls: ch_exam_guide, ch_exams,
// ch_smart_guide, ch_local_ai_status. Nothing is sent anywhere; the server AI switches are not touched.
import { loadGuide, rulesGuide, guideView, guideHTML, flashcardsTsv, cardsFileName, cardFaces, guideWords, GUIDE_CSS } from "../hub/examguide.js";

const DESK_CSS = `
.xg-sheet .sheet { width:min(680px, calc(100vw - 48px)); max-height:calc(100vh - 80px); overflow:auto; }
.xg-sheet .sheet > h4 { display:flex; align-items:center; gap:8px; }
.xg-sheet .xg .btn { display:inline-flex; align-items:center; gap:6px; }
.xg-sheet .xg-foot { position:sticky; bottom:calc(-1 * var(--s-l, 16px)); display:flex; justify-content:flex-end; gap:8px; margin-top:12px; padding:10px 0 0; background:var(--surface); }`;

/** What the desk card says, from the real calls. Returns { title, line, sub, kind, ready } — never throws. */
export async function guideCardState(call, classId, lang = "en") {
  try {
    const data = await loadGuide(call, classId, null);
    const view = guideView(data, await rulesGuide(data.rules), { lang });
    const w = guideWords(lang);
    if (view.mode === "empty") return { kind: "empty", line: view.status.text, ready: false };
    const top = [view.pastExams.length && `${view.pastExams.length} ${view.pastExams.length === 1 ? "past exam" : "past exams"}`,
      view.tips.length && `${view.tips.length} ${view.tips.length === 1 ? "exam tip" : "exam tips"}`].filter(Boolean).join(" · ");
    return { kind: view.status.kind, line: view.status.text, sub: view.status.sub || top || null, outdated: view.mode === "full" && view.outdated, full: view.mode === "full",
      ready: true, label: view.mode === "full" ? w.full : w.quick };
  } catch {
    return { kind: "error", line: "The study guide isn't on this server yet.", ready: false };
  }
}

export async function guideSheet({ S, h, esc, toast, icon, lang = "en" }) {
  if (!document.getElementById("xg-style")) document.head.append(Object.assign(document.createElement("style"), { id: "xg-style", textContent: GUIDE_CSS + DESK_CSS }));
  const w = guideWords(lang), call = S.be.call, classId = S.cls.class_id;
  const G = { examId: null, prefer: null, data: null, view: null, card: 0 };
  const ic = (n, c = "s") => icon({ file: "exam", people: "people", check: "check", note: "note", down: "share" }[n] || n, c);
  const sc = h(`<div class="scrim open xg-sheet" role="dialog" aria-modal="true" aria-label="${esc(w.title)}"><div class="sheet">
    <h4><span class="sph" aria-hidden="true"></span>${esc(w.title)}</h4>
    <div class="xg" lang="${lang}"><div class="xg-body" aria-live="polite" aria-busy="true"><p class="sec">Reading what the class saved…</p></div></div>
    <div class="xg-foot"><button class="btn primary" data-x="no">Done</button></div></div></div>`);
  document.body.append(sc);
  const body = sc.querySelector(".xg-body");

  async function load() {
    body.setAttribute("aria-busy", "true");
    try { G.data = await loadGuide(call, classId, G.examId); await draw(); }
    catch { body.textContent = w.error; }
  }
  async function draw() {
    const exam = (G.data.exams?.exams || []).find((e) => e.exam_id === G.examId) || null;
    G.view = guideView(G.data, await rulesGuide(G.data.rules, exam), { lang, prefer: G.prefer });
    G.card = 0;
    const chips = G.view.exams.length ? `<div class="xg-exams" role="group">${[{ id: "", title: w.whole }, ...G.view.exams].map((e) =>
      `<button data-xg-exam="${esc(e.id)}" aria-pressed="${(G.view.exam?.id || "") === e.id}"><bdi>${esc(e.title)}</bdi></button>`).join("")}</div>` : "";
    body.innerHTML = chips + guideHTML(G.view, { esc, ic });
    body.setAttribute("aria-busy", "false");
    body.setAttribute("lang", G.view.guideLang);
  }
  // On the desk an item opens where it lives: a link in a new tab; a note or a file is named (the class's files are on
  // the phone hub and in Stash).
  function openItem(id) {
    const it = (G.data?.rules?.items || []).find((i) => i.item_id === id);
    if (!it) return toast("That item isn't in the class any more.");
    if (/^https?:\/\//i.test(it.url || "")) { window.open(it.url, "_blank", "noopener,noreferrer"); return; }
    const words = String(it.body || it.text || "").replace(/\s+/g, " ").trim();
    toast(`${it.title || "Note"}${words ? `: ${words.slice(0, 120)}${words.length > 120 ? "…" : ""}` : ""}`);
  }
  sc.addEventListener("click", (e) => {
    if (e.target === sc || e.target.closest('[data-x="no"]')) { sc.remove(); return; }
    const t = e.target.closest("[data-xg-item],[data-xg-exam],[data-xg-mode],[data-xg-card],[data-xg-flip],[data-xg-export]"); if (!t) return;
    if (t.dataset.xgItem) return openItem(t.dataset.xgItem);
    if (t.dataset.xgExam != null) { G.examId = t.dataset.xgExam || null; return load(); }
    if (t.dataset.xgMode) { G.prefer = t.dataset.xgMode; return draw(); }
    const deck = sc.querySelector(".xg-deck");
    if (t.dataset.xgCard && deck) {
      const n = G.view.cards.length; G.card = (G.card + +t.dataset.xgCard + n) % n;
      const f = cardFaces(G.view, G.card, esc);
      deck.querySelector(".front").innerHTML = f.front; deck.querySelector(".back").innerHTML = f.back;
      deck.querySelector(".front").hidden = false; deck.querySelector(".back").hidden = true;
      deck.querySelector(".xg-count").textContent = w.of(G.card + 1, n); return;
    }
    if (t.hasAttribute("data-xg-flip") && deck) { const fr = deck.querySelector(".front"); fr.hidden = !fr.hidden; deck.querySelector(".back").hidden = !fr.hidden; return; }
    if (t.hasAttribute("data-xg-export")) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([flashcardsTsv(G.view.cards)], { type: "text/plain;charset=utf-8" }));
      a.download = cardsFileName(S.cls.name, G.view.exam?.title);
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      toast(`${G.view.cards.length} flashcards saved to a file`);
    }
  });
  addEventListener("keydown", function esc_(e) { if (e.key === "Escape" && sc.isConnected) { sc.remove(); removeEventListener("keydown", esc_); } });
  await load();
  if (G.data?.rules?.version) call("ch_exam_guide_seen", { p_class: classId, p_version: G.data.rules.version }).catch(() => {});
}
