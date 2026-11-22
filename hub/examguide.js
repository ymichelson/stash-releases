// Class Hub build 7 · the exam guide on the phone hub and the web desk (classhub/research/STUDENT-NEEDS-2026-11.md
// row 7; classhub/DECISIONS.md G2, G11, J12, LA6, LA10, J19). Pure: no DOM, no network of its own — unit-tested in
// test/examguide.test.mjs; examguide-ui.js (phone) and ../classhub-desktop/guide-sheet.js (desk) draw it.
//
// What a student sees, in this order:
//   1. Past exams, then classmates' exam tips ("will / won't be on the exam") — always on top.
//   2. The guide itself:
//      - the FULL guide when a classmate's computer has written one (the local AI, stored for the class after the
//        server's line-by-line checks: ch_smart_guide). Marked "outdated" when the class saved more since.
//      - otherwise the QUICK guide: the rules-only guide (no AI), built right here from ch_exam_guide by the same
//        engine as classhub/guide (copied into ./guide/, never stored), with a line saying whether a classmate's
//        computer is writing the full one (ch_local_ai_status).
//   3. Practice questions and flashcards (full guide only), with an Anki / Quizlet file.
// Student-facing words never say "Mac" (J19): "a classmate's computer". Never who (LA6).
import { buildGuide, roleOf } from "./guide/engine.mjs";
import { summarizeGuide } from "./guide/summarize.mjs";

const EN = {
  title: "Exam guide", whole: "Whole course", full: "Full guide", quick: "Quick guide",
  pastExams: "Past exams", tips: "Classmates’ exam tips", on: "Will be on the exam", off: "Won’t be on the exam",
  question: "Past exam question", overview: "In short", topics: "Topics", concepts: "Key concepts", formulas: "Formulas",
  example: "Worked example", answer: "Answer", showAnswer: "Show the answer", practice: "Practice questions",
  cards: "Flashcards", flip: "Tap to flip", next: "Next", prev: "Back", of: (a, b) => `${a} of ${b}`,
  exportCards: "Flashcards for Anki or Quizlet", exportHint: "A text file: in Anki, File → Import; in Quizlet, Create → Import (tab between term and definition).",
  gaps: "What’s missing", terms: "Key terms", from: "From:", open: "Open", savedBy: n => (n === 1 ? "saved by 1" : `saved by ${n}`), isNew: "New",
  outdated: "Outdated", weeks: (a, b) => (a === b ? `week ${a}` : `weeks ${a}–${b}`), lecture: n => `Lecture ${n}`,
  readyBy: when => `Written on a classmate’s computer from what the class saved${when ? `, ${when}` : ""}.`,
  outdatedLine: "The class saved more since. A newer version is written when a classmate’s computer is free.",
  newerComing: "Up to date with everything the class saved. A newer full guide is coming.",
  writing: (d, t) => `A classmate’s computer is writing the full guide${t ? ` (${d || 0} of ${t})` : ""}. Meanwhile, the quick guide.`,
  writingMine: (d, t) => `Your computer is writing the full guide for the class${t ? ` (${d || 0} of ${t})` : ""}. Meanwhile, the quick guide.`,
  waiting: "The full guide is written on a classmate’s computer when one is free. Meanwhile, the quick guide.",
  retry: "The full guide didn’t come out right this time; it’s tried again later. Meanwhile, the quick guide.",
  rulesLine: n => `Built from the ${n} ${n === 1 ? "thing" : "things"} the class saved most. No AI.`,
  quickChosen: "The quick guide: built on this phone from what the class saved. No AI.",
  aiNote: "Written with AI from this class’s items only. The small numbers show which items each line comes from.",
  laterParts: "Practice questions and flashcards come with the full guide.",
  empty: "Nothing saved yet. The guide fills in as the class adds and saves things.",
  examEmpty: "Nothing saved for these weeks yet.",
  card: "Exam guide", cardSoon: (t, d) => `${t} ${d === 0 ? "is today" : d === 1 ? "is tomorrow" : `in ${d} days`} · past exams and tips on top`,
  cardAny: "Past exams, tips and what the class saved, in one place",
  error: "Couldn’t open the guide. Try again in a minute.", notMember: "Join the course to see its guide.",
  ago: { now: "just now", m: n => `${n} min ago`, h: n => `${n} h ago`, d: n => (n === 1 ? "yesterday" : `${n} days ago`) },
};
const HE = {
  title: "מדריך למבחן", whole: "כל הקורס", full: "מדריך מלא", quick: "מדריך מהיר",
  pastExams: "מבחנים קודמים", tips: "טיפים למבחן מהכיתה", on: "יהיה במבחן", off: "לא יהיה במבחן",
  question: "שאלה ממבחן קודם", overview: "בקצרה", topics: "נושאים", concepts: "מושגי מפתח", formulas: "נוסחאות",
  example: "דוגמה פתורה", answer: "תשובה", showAnswer: "להציג תשובה", practice: "שאלות לתרגול",
  cards: "כרטיסיות", flip: "הקשה להפוך", next: "הבא", prev: "הקודם", of: (a, b) => `${a} מתוך ${b}`,
  exportCards: "כרטיסיות ל־Anki או ל־Quizlet", exportHint: "קובץ טקסט: ב־Anki, File ← Import; ב־Quizlet, Create ← Import (טאב בין מונח להגדרה).",
  gaps: "מה חסר", terms: "מושגי מפתח", from: "מתוך:", open: "פתיחה", savedBy: n => (n === 1 ? "נשמר פעם אחת" : `נשמר ${n} פעמים`), isNew: "חדש",
  outdated: "לא מעודכן", weeks: (a, b) => (a === b ? `שבוע ${a}` : `שבועות ${a}–${b}`), lecture: n => `הרצאה ${n}`,
  readyBy: when => `נכתב במחשב של מישהו מהכיתה, ממה שהכיתה שמרה${when ? `, ${when}` : ""}.`,
  outdatedLine: "הכיתה שמרה עוד מאז. גרסה חדשה תיכתב כשמחשב של מישהו מהכיתה יתפנה.",
  newerComing: "מעודכן לכל מה שהכיתה שמרה. מדריך מלא חדש בדרך.",
  writing: (d, t) => `מחשב של מישהו מהכיתה כותב עכשיו את המדריך המלא${t ? ` (${d || 0} מתוך ${t})` : ""}. בינתיים, המדריך המהיר.`,
  writingMine: (d, t) => `המחשב שלכם כותב עכשיו את המדריך המלא לכיתה${t ? ` (${d || 0} מתוך ${t})` : ""}. בינתיים, המדריך המהיר.`,
  waiting: "המדריך המלא נכתב במחשב של מישהו מהכיתה כשאחד מתפנה. בינתיים, המדריך המהיר.",
  retry: "המדריך המלא לא יצא טוב הפעם; ננסה שוב מאוחר יותר. בינתיים, המדריך המהיר.",
  rulesLine: n => `נבנה מ־${n === 1 ? "הדבר האחד" : `${n} הדברים`} שהכיתה שמרה הכי הרבה. בלי AI.`,
  quickChosen: "המדריך המהיר: נבנה בטלפון הזה ממה שהכיתה שמרה. בלי AI.",
  aiNote: "נכתב בעזרת AI רק מתוך הפריטים של הכיתה. המספרים הקטנים מראים מאילו פריטים כל שורה באה.",
  laterParts: "שאלות לתרגול וכרטיסיות מגיעות עם המדריך המלא.",
  empty: "עוד לא נשמר כלום. המדריך יתמלא ככל שהכיתה תוסיף ותשמור.",
  examEmpty: "עוד לא נשמר כלום לשבועות האלה.",
  card: "מדריך למבחן", cardSoon: (t, d) => `${t} ${d === 0 ? "היום" : d === 1 ? "מחר" : `בעוד ${d} ימים`} · מבחנים קודמים וטיפים למעלה`,
  cardAny: "מבחנים קודמים, טיפים ומה שהכיתה שמרה, במקום אחד",
  error: "לא הצלחנו לפתוח את המדריך. כדאי לנסות שוב בעוד דקה.", notMember: "מצטרפים לקורס כדי לראות את המדריך שלו.",
  ago: { now: "עכשיו", m: n => `לפני ${n} דק׳`, h: n => `לפני ${n} שע׳`, d: n => (n === 1 ? "אתמול" : `לפני ${n} ימים`) },
};
/** The page's words: Hebrew or English (the hub's own language, not the class's). */
export const guideWords = lang => (lang === "he" ? HE : EN);

/** "3 days ago" from an ISO time. */
export function agoWords(iso, lang, now = Date.now()) {
  const t = Date.parse(iso); if (!Number.isFinite(t)) return "";
  const a = guideWords(lang).ago, m = Math.max(0, Math.round((now - t) / 60000));
  return m < 2 ? a.now : m < 60 ? a.m(m) : m < 60 * 24 ? a.h(Math.round(m / 60)) : a.d(Math.round(m / 1440));
}

// ——— loading ———

/**
 * Everything the guide needs, through `call(name, params)` (the ch_* API). Each call may be missing on an older server
 * (→ that part is simply not shown); only ch_exam_guide is required.
 *   { rules: ch_exam_guide answer, exams: ch_exams answer|null, smart: ch_smart_guide answer|null, local: ch_local_ai_status|null }
 */
export async function loadGuide(call, classId, examId = null) {
  const soft = p => p.catch(() => null);
  const [rules, exams, smart, local] = await Promise.all([
    call("ch_exam_guide", { p_class: classId }),
    soft(call("ch_exams", { p_class: classId })),
    soft(call("ch_smart_guide", { p_class: classId, p_exam: examId })),
    soft(call("ch_local_ai_status", { p_class: classId, p_exam: examId })),
  ]);
  return { rules, exams, smart, local, examId };
}

/** The items for one exam (G11): its weeks, plus past exams, exam tips and anything without a week. Whole course: all. */
export function itemsForExam(items, exam) {
  if (!exam || (exam.week_from == null && exam.week_to == null)) return items ?? [];
  const lo = exam.week_from ?? -Infinity, hi = exam.week_to ?? Infinity;
  return (items ?? []).filter(i => !Number.isInteger(i.week) || (i.week >= lo && i.week <= hi) || ["past_exam", "exam_tips"].includes(roleOf(i)));
}

/** The rules-only guide for this exam (deterministic; never stored). */
export async function rulesGuide(answer, exam = null, now = new Date()) {
  if (!answer || answer.status === "not_allowed") return null;
  const bundle = { ...answer, items: itemsForExam(answer.items, exam) };
  return summarizeGuide(buildGuide(bundle, { now }));
}

// ——— the view: what to show, in what order ———

const sourceNums = cites => [...new Set((cites ?? []).map(c => Number(/^S(\d+)/.exec(String(c))?.[1])).filter(Number.isInteger))].sort((a, b) => a - b);

/**
 * @param data   loadGuide()'s answer
 * @param rules  rulesGuide()'s answer (may be null)
 * @param o      { lang: page language, prefer: 'full'|'quick' (a student's tap; null = not chosen), now }
 * An outdated full guide (the class saved more since) opens on the up-to-date quick guide first, with "a newer full
 * guide is coming" (Jonathan, 22 Nov); the full one stays one tap away.
 */
export function guideView(data, rules, { lang = "en", prefer = null, now = Date.now() } = {}) {
  const w = guideWords(lang);
  const exams = (data?.exams?.exams ?? []).map(e => ({ id: e.exam_id, title: e.title, date: e.exam_date, from: e.week_from, to: e.week_to }));
  const exam = exams.find(e => e.id === data?.examId) ?? null;
  const smart = data?.smart, local = data?.local;
  const aiReady = smart?.status === "ready" && smart.guide && typeof smart.guide === "object";
  const hasRules = !!rules && rules.counts.in_guide > 0;
  const newer = aiReady && !!smart.outdated && prefer == null && hasRules;   // outdated full guide: the fresh quick one first
  const mode = newer ? "quick" : aiReady && prefer !== "quick" ? "full" : hasRules ? "quick" : aiReady ? "full" : "empty";
  const view = { lang, mode, exams, exam, hasFull: aiReady, outdated: aiReady && !!smart.outdated, status: null,
    pastExams: [], tips: [], sections: [], terms: [], practice: [], cards: [], gaps: [], sources: [], note: null, guideLang: "en",
    newIds: new Set(data?.rules?.new_item_ids ?? []), version: data?.rules?.version ?? 0 };

  // 1. Past exams and classmates' tips: from the rules guide's Exam focus (it reads every item, AI or not).
  const titleOf = new Map((rules?.sections ?? []).flatMap(s => s.entries).map(e => [e.item_id, e.title]));
  const focus = rules?.sections.find(s => s.kind === "exam_focus");
  for (const e of focus?.entries ?? []) {
    const lines = e.blocks.flatMap(b => b.points.map(p => ({ text: p.text, flag: p.flag ?? null, item: p.item_id ?? e.item_id })));
    if (e.role === "past_exam") view.pastExams.push({ item: e.item_id, title: e.title, savedBy: e.saved_by, isNew: e.is_new,
      questions: lines.filter(l => l.flag === "exam_question").map(l => l.text) });
    else for (const l of lines) {
      const flagged = l.flag === "on_exam" || l.flag === "not_on_exam";
      if (!flagged && (e.role !== "exam_tips" || /[:：]\s*$/.test(l.text))) continue;   // "The lecturer said:" is a lead-in, not a tip
      const item = titleOf.has(l.item) ? l.item : e.item_id;
      view.tips.push({ text: flagged ? tipText(l.text) : l.text, on: l.flag !== "not_on_exam", flagged, item, itemTitle: titleOf.get(item) ?? e.title });
    }
  }
  view.tips = dedupe(view.tips.filter(t => t.flagged).concat(view.tips.filter(t => !t.flagged)), t => t.text);

  if (mode === "full") {
    const g = smart.guide;
    view.guideLang = g.lang === "he" ? "he" : "en";
    view.sources = (g.sources ?? []).map(s => ({ n: s.n, item: s.item_id, title: s.title }));
    const byN = new Map(view.sources.map(s => [s.n, s.item]));
    const refs = cites => sourceNums(cites).filter(n => byN.has(n)).map(n => ({ n, item: byN.get(n) }));
    // the AI's exam hints join the classmates' tips (theirs first: they are the class's own words)
    for (const h of g.exam_hints ?? []) view.tips.push({ text: h.text, on: h.kind !== "not_on_exam", flagged: true, refs: refs(h.cites), ai: true });
    view.tips = dedupe(view.tips, t => t.text);
    const past = (g.exam_questions ?? []).filter(q => q.kind === "past");
    if (past.length) view.pastQuestions = past.map(q => ({ q: q.question, a: q.answer, refs: refs(q.cites) }));
    view.overview = g.overview ? { text: g.overview.text, refs: refs(g.overview.cites) } : null;
    view.sections = (g.topics ?? []).map((t, i) => ({ id: `t${i}`, title: t.title,
      meta: t.weeks?.length ? w.weeks(t.weeks[0], t.weeks[t.weeks.length - 1]) : "",
      summary: t.summary ? { text: t.summary.text, refs: refs(t.summary.cites) } : null,
      blocks: (t.subtopics ?? []).map(st => ({ heading: st.title || null, points: (st.points ?? []).map(p => ({ text: p.text, refs: refs(p.cites) })) })),
      concepts: (t.concepts ?? []).map(c => ({ term: c.term, text: c.explanation, refs: refs(c.cites) })),
      formulas: (t.formulas ?? []).map(f => ({ name: f.name, expr: f.expression, text: f.meaning, refs: refs(f.cites) })),
      examples: (t.examples ?? []).map(x => ({ title: x.title, problem: x.problem, steps: (x.steps ?? []).map(s => s.text), answer: x.answer, refs: refs(x.cites) })) }));
    view.practice = (g.exam_questions ?? []).filter(q => q.kind !== "past").map(q => ({ q: q.question, a: q.answer, refs: refs(q.cites) }));
    view.cards = (g.flashcards ?? []).filter(f => f.front && f.back).map(f => ({ front: f.front, back: f.back }));
    view.gaps = (g.gaps ?? []).map(x => x.text).filter(Boolean);
    view.note = w.aiNote;
    view.status = { kind: smart.outdated ? "outdated" : "ready", text: w.readyBy(agoWords(smart.made_at, lang, now)),
      sub: smart.outdated ? w.outdatedLine : null };
  } else if (mode === "quick") {
    view.guideLang = rules.lang;
    view.sections = rules.sections.filter(s => s.kind !== "exam_focus").map(s => ({ id: s.id, title: s.title, meta: "",
      summary: s.summary ? { text: s.summary.text, refs: [] } : null,
      entries: s.entries.map(e => ({ item: e.item_id, title: e.title, role: e.role, savedBy: e.saved_by, isNew: e.is_new,
        blocks: e.blocks.map(b => ({ heading: b.heading, points: b.points.map(p => ({ text: p.text, flag: p.flag ?? null })) })).filter(b => b.points.length || b.heading) })) }));
    view.terms = (rules.key_terms ?? []).map(k => ({ term: k.term ?? k.text ?? String(k), items: k.item_ids ?? k.items ?? [] }));
    const st = aiReady ? null : local?.state;
    view.status = newer ? { kind: "newer", text: w.newerComing }
      : aiReady ? { kind: "chosen", text: w.quickChosen }
      : st === "writing" ? { kind: "writing", text: (local.mine ? w.writingMine : w.writing)(local.done, local.total) }   // only the writer is told it's theirs (LA6)
      : st === "waiting" ? { kind: "waiting", text: w.waiting }
      : st === "retry_later" || st === "gave_up" ? { kind: "retry", text: w.retry }
      : { kind: "rules", text: w.rulesLine(rules.counts.in_guide) };
    if (!aiReady && st && st !== "off") view.later = w.laterParts;
  } else {
    view.status = { kind: "empty", text: exam ? w.examEmpty : w.empty };
  }
  return view;
}

/** "יהיה במבחן: הוכחת תכונת החתך" → "הוכחת תכונת החתך" (the tag already says it). */
export const tipText = t => String(t).replace(/^\s*(?:(?:לא\s+)?יהיה\s+במבחן|(?:not|won[’']t be)\s+on\s+the\s+exam|on\s+the\s+exam|will\s+be\s+on\s+the\s+exam)\s*[:\-–—]\s*/iu, "") || String(t);

function dedupe(list, key) { const seen = new Set(); return list.filter(x => { const k = String(key(x)).trim().toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }); }

// ——— Anki / Quizlet ———

/** Flashcards as "front<TAB>back" lines: Anki (File → Import) and Quizlet (Import, tab between term and definition)
 *  both read it. The same rule as classhub/guide/smart/export.mjs flashcardsTsv. */
export function flashcardsTsv(cards) {
  const cell = s => String(s ?? "").replace(/[\t\r\n]+/g, " ").trim();
  return (cards ?? []).filter(c => cell(c.front) && cell(c.back)).map(c => `${cell(c.front)}\t${cell(c.back)}`).join("\n") + "\n";
}
/** A safe file name: "Algorithms 2 - flashcards.txt". */
export const cardsFileName = (course, exam) => `${[course, exam].filter(Boolean).join(" - ").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Stash"} - flashcards.txt`;

// ——— the course card ———

/** The quiet card on the course page: shown when an exam is within 3 weeks (ess = the hub's Essentials; e.at = Date). */
export function cardLine(ess, lang, now = Date.now()) {
  const w = guideWords(lang);
  const exam = (ess ?? []).filter(e => e.slot === "exam" && e.at).sort((a, b) => a.at - b.at)[0];
  if (!exam) return null;
  const startOf = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
  const days = Math.round((startOf(exam.at) - startOf(now)) / 864e5);
  if (days < 0 || days > 21) return null;
  return w.cardSoon(exam.title || (lang === "he" ? "המבחן" : "The exam"), days);
}

// ——— HTML (shared by the phone and the desk; every piece of text escaped) ———

/** Text with formula runs kept left-to-right inside Hebrew (the rule of classhub/web/smart-guide.js textWithFormulas). */
export function withFormulas(text, esc) {
  return String(text ?? "").split(/([^֐-׿]+)/u).map((part, i) => {
    if (!part) return "";
    if (i % 2 === 0) return esc(part);
    const m = /^([\s,.;:]*)(.*?)([\s,.;:?!]*)$/su.exec(part), core = m[2];
    const op = /[=<>≤≥≈^/*·×|]/.test(core) || /[\p{L}\d)]\s*[-−+]\s*[\p{L}\d(]/u.test(core);
    const balanced = (core.match(/\(/g) ?? []).length === (core.match(/\)/g) ?? []).length;
    return core && op && balanced && /[\p{L}\d]/u.test(core) ? `${esc(m[1])}<bdi dir="ltr" class="xg-f">${esc(core)}</bdi>${esc(m[3])}` : esc(part);
  }).join("");
}

/** The guide's body as HTML. `esc` escapes text; items open through [data-xg-item]; answers and cards through details. */
export function guideHTML(v, { esc, ic = () => "" }) {
  const w = guideWords(v.lang), gw = guideWords(v.guideLang);
  const t = s => withFormulas(s, esc);
  const refs = rs => (rs?.length ? ` <span class="xg-refs">${rs.map(r => `<button class="xg-ref" data-xg-item="${esc(r.item)}" aria-label="${esc(w.open)} ${r.n}">${r.n}</button>`).join("")}</span>` : "");
  const open = (item, title, extra = "") => `<button class="xg-open" data-xg-item="${esc(item)}"><bdi>${esc(title)}</bdi></button>${extra}`;
  const meta = (savedBy, isNew) => `<span class="xg-meta">${savedBy ? esc(w.savedBy(savedBy)) : ""}${isNew ? `${savedBy ? " · " : ""}<b class="xg-new">${esc(w.isNew)}</b>` : ""}</span>`;
  const h = [];
  const st = v.status;
  if (v.hasFull) h.push(`<div class="xg-seg" role="group" aria-label="${esc(w.title)}"><button data-xg-mode="full" aria-pressed="${v.mode === "full"}">${esc(w.full)}</button><button data-xg-mode="quick" aria-pressed="${v.mode === "quick"}">${esc(w.quick)}</button></div>`);
  // the AI's mark is the colour sphere (still: nothing moves at rest), never a sparkle; "writing" breathes softly
  if (st) h.push(`<div class="xg-status" data-kind="${esc(st.kind)}">${st.kind === "outdated" ? `<span class="xg-badge">${esc(w.outdated)}</span>` : st.kind === "writing" ? `<span class="xg-sph xg-pulse" aria-hidden="true"></span>` : st.kind === "ready" ? `<span class="xg-sph" aria-hidden="true"></span>` : ""}<p>${esc(st.text)}${st.sub ? `<br><span>${esc(st.sub)}</span>` : ""}</p></div>`);
  if (v.mode === "empty") return h.join("");
  const dir = v.guideLang === "he" ? "rtl" : "ltr";

  // 1. on top: past exams, then classmates' tips
  if (v.pastExams.length || v.pastQuestions?.length) {
    h.push(`<section class="xg-sec xg-top" aria-labelledby="xg-past"><h3 id="xg-past">${ic("file")}${esc(w.pastExams)}</h3>`);
    // with the full guide, its answered past questions replace the plain question lines (no question twice)
    for (const e of v.pastExams) h.push(`<div class="xg-card" dir="${dir}">${open(e.item, e.title)}${meta(e.savedBy, e.isNew)}${e.questions.length && !v.pastQuestions?.length ? `<ul class="xg-qs" dir="auto">${e.questions.map(q => `<li dir="auto">${t(q)}</li>`).join("")}</ul>` : ""}</div>`);
    if (v.pastQuestions?.length) h.push(`<ol class="xg-practice" dir="${dir}">${v.pastQuestions.map(q => qa(q)).join("")}</ol>`);
    h.push(`</section>`);
  }
  if (v.tips.length) {
    h.push(`<section class="xg-sec xg-top" aria-labelledby="xg-tips"><h3 id="xg-tips">${ic("people")}${esc(w.tips)}</h3><ul class="xg-tips" dir="${dir}">`);
    for (const x of v.tips) h.push(`<li class="${x.on ? "on" : "off"}">${x.flagged ? `<span class="xg-tag">${esc(x.on ? w.on : w.off)}</span>` : ""}<span dir="auto">${t(x.text)}${x.refs ? refs(x.refs) : ""}</span></li>`);
    h.push(`</ul>`);
    // where the tips come from, once each (not a button on every line)
    const from = [...new Map(v.tips.filter(x => x.item && x.itemTitle).map(x => [x.item, x.itemTitle])).entries()];
    if (from.length) h.push(`<p class="xg-from"><span>${esc(w.from)}</span>${from.map(([id, title]) => `<button class="xg-term" data-xg-item="${esc(id)}"><bdi>${esc(title)}</bdi></button>`).join("")}</p>`);
    h.push(`</section>`);
  }

  // 2. the guide
  if (v.overview) h.push(`<p class="xg-overview" dir="${dir}"><b>${esc(gw.overview)}</b> ${t(v.overview.text)}${refs(v.overview.refs)}</p>`);
  for (const s of v.sections) {
    h.push(`<section class="xg-sec xg-topic" dir="${dir}"><h3><bdi>${esc(s.title)}</bdi>${s.meta ? ` <small>${esc(s.meta)}</small>` : ""}</h3>`);
    if (s.summary) h.push(`<p class="xg-sum">${t(s.summary.text)}${refs(s.summary.refs)}</p>`);
    for (const b of s.blocks ?? []) h.push(`${b.heading ? `<h4 dir="auto">${t(b.heading)}</h4>` : ""}<ul>${b.points.map(p => `<li dir="auto">${t(p.text)}${refs(p.refs)}</li>`).join("")}</ul>`);
    if (s.concepts?.length) h.push(`<h4>${esc(gw.concepts)}</h4><ul>${s.concepts.map(c => `<li dir="auto"><b>${t(c.term)}</b> — ${t(c.text)}${refs(c.refs)}</li>`).join("")}</ul>`);
    if (s.formulas?.length) h.push(`<h4>${esc(gw.formulas)}</h4><ul class="xg-formulas">${s.formulas.map(f => `<li dir="auto"><bdi dir="ltr" class="xg-f">${esc(f.expr)}</bdi> <span>${esc(f.name)}${f.text ? `: ${t(f.text)}` : ""}</span>${refs(f.refs)}</li>`).join("")}</ul>`);
    for (const x of s.examples ?? []) h.push(`<details class="xg-ex"><summary>${esc(gw.example)}: <bdi>${esc(x.title)}</bdi></summary><p dir="auto">${t(x.problem)}</p><ol>${x.steps.map(z => `<li dir="auto">${t(z)}</li>`).join("")}</ol><p dir="auto"><b>${esc(gw.answer)}:</b> ${t(x.answer)}${refs(x.refs)}</p></details>`);
    for (const e of s.entries ?? []) {
      h.push(`<div class="xg-entry"><div class="xg-entry-h">${open(e.item, e.title)}${meta(e.savedBy, e.isNew)}</div>`);
      for (const b of e.blocks) h.push(`${b.heading ? `<h4 dir="auto">${t(b.heading)}</h4>` : ""}${b.points.length ? `<ul>${b.points.map(p => `<li dir="auto"${p.flag === "on_exam" ? ' class="on"' : ""}>${t(p.text)}</li>`).join("")}</ul>` : ""}`);
      h.push(`</div>`);
    }
    h.push(`</section>`);
  }

  // 3. practice and flashcards
  if (v.practice.length) h.push(`<section class="xg-sec" aria-labelledby="xg-prac"><h3 id="xg-prac">${ic("check")}${esc(w.practice)} <small>${v.practice.length}</small></h3><ol class="xg-practice" dir="${dir}">${v.practice.map(q => qa(q)).join("")}</ol></section>`);
  if (v.cards.length) h.push(`<section class="xg-sec" aria-labelledby="xg-cards"><h3 id="xg-cards">${ic("note")}${esc(w.cards)} <small>${v.cards.length}</small></h3>
    <div class="xg-deck" data-i="0" dir="${dir}"><button class="xg-flash" data-xg-flip aria-live="polite"><span class="xg-face front" dir="auto">${t(v.cards[0].front)}</span><span class="xg-face back" dir="auto" hidden>${t(v.cards[0].back)}</span><small>${esc(w.flip)}</small></button>
      <div class="xg-deck-nav"><button class="btn" data-xg-card="-1">${esc(w.prev)}</button><span class="xg-count">${esc(w.of(1, v.cards.length))}</span><button class="btn" data-xg-card="1">${esc(w.next)}</button></div></div>
    <button class="btn xg-export" data-xg-export>${ic("down", "s")}<span>${esc(w.exportCards)}</span></button><p class="xg-hint">${esc(w.exportHint)}</p></section>`);
  if (v.later) h.push(`<p class="xg-hint">${esc(v.later)}</p>`);
  if (v.terms.length) h.push(`<section class="xg-sec"><h3>${esc(w.terms)}</h3><p class="xg-terms" dir="auto">${v.terms.map(k => k.items[0] ? `<button class="xg-term" data-xg-item="${esc(k.items[0])}"><bdi>${esc(k.term)}</bdi></button>` : `<span class="xg-term"><bdi>${esc(k.term)}</bdi></span>`).join("")}</p></section>`);
  if (v.gaps.length) h.push(`<section class="xg-sec" dir="${dir}"><h3>${esc(gw.gaps)}</h3><ul>${v.gaps.map(g => `<li dir="auto">${t(g)}</li>`).join("")}</ul></section>`);
  if (v.note) h.push(`<p class="xg-hint">${esc(v.note)}</p>`);
  return h.join("");

  function qa(q) {   // the section already says "past exam" or "practice": no label on every question
    return `<li dir="auto"><p dir="auto">${t(q.q)}${refs(q.refs)}</p>${q.a ? `<details><summary>${esc(gw.showAnswer)}</summary>${String(q.a).split("\n").map(l => `<p dir="auto">${t(l)}</p>`).join("")}</details>` : ""}</li>`;
  }
}

/** One flashcard's faces (the deck flips and steps in place). */
export const cardFaces = (v, i, esc) => ({ front: withFormulas(v.cards[i].front, esc), back: withFormulas(v.cards[i].back, esc) });

/** The guide's styles, from tokens only (site/hub/tokens.css; the desk maps its own names onto the same tokens).
 *  Hebrew reads in Rubik (J18), bundled. */
export const GUIDE_CSS = `
@font-face { font-family:"Stash Rubik"; src:url("${new URL("./vendor/fonts/rubik-hebrew-wght-5.3.0.woff2", import.meta.url).href}") format("woff2"); font-weight:300 900; font-display:swap;
  unicode-range:U+0590-05FF, U+200C-2010, U+20AA, U+25CC, U+FB1D-FB4F; }
.xg { --xg-ink2:var(--ink-2); --xg-hair:var(--hairline); --xg-card:var(--surface); font-size:15px; line-height:1.5;
  /* Rubik first: its unicode-range is Hebrew only, so Latin stays in the page's own font (SF Pro / system) */
  --xg-font:"Stash Rubik", var(--font, system-ui); --xg-display:"Stash Rubik", var(--display, var(--font, system-ui)); font-family:var(--xg-font); }
.xg h3 { display:flex; align-items:center; gap:8px; margin:22px 0 8px; font:600 17px/1.3 var(--xg-display); }
.xg h3 small { color:var(--xg-ink2); font-weight:400; font-size:13px; }
.xg h4 { margin:12px 0 4px; font:600 14px/1.35 var(--xg-font); }
.xg ul, .xg ol { margin:4px 0 8px; padding-inline-start:20px; } .xg li { margin:4px 0; }
.xg-status { display:flex; gap:10px; align-items:flex-start; margin:0 0 12px; padding:10px 12px; border-radius:12px; background:var(--well); color:var(--xg-ink2); font-size:13.5px; line-height:1.45; }
.xg-status p { margin:0; } .xg-status p span { color:var(--ink-3); }
.xg-status[data-kind="outdated"] { box-shadow:inset 0 0 0 1px var(--butter); }
.xg-badge { flex:none; padding:2px 8px; border-radius:99px; background:var(--butter-fill); color:var(--ink); font:600 11.5px/1.5 var(--xg-font); }
.xg-sph { flex:none; width:14px; height:14px; margin-top:3px; border-radius:50%;
  background:radial-gradient(circle at 35% 30%, var(--white), transparent 45%), conic-gradient(from 200deg, var(--coral), var(--butter), var(--sky), var(--coral)); }
.xg-pulse { animation:xgPulse 1.8s ease-in-out infinite; }
@keyframes xgPulse { 50% { opacity:.35; } } @media (prefers-reduced-motion: reduce) { .xg-pulse { animation:none; } }
.xg-seg { display:inline-flex; gap:2px; margin:0 0 10px; padding:2px; border-radius:9px; background:var(--well); }
.xg-seg button { height:30px; padding:0 14px; border:0; border-radius:7px; background:none; color:var(--xg-ink2); font:500 13px/1 var(--xg-font); }
.xg-seg button[aria-pressed="true"] { background:var(--xg-card); color:var(--ink); box-shadow:0 1px 3px rgb(var(--shade-rgb) / .12); }
.xg-exams { display:flex; gap:6px; overflow-x:auto; margin:0 -2px 12px; padding:2px; scrollbar-width:none; }
.xg-exams button { flex:none; height:32px; padding:0 12px; border:0; border-radius:99px; background:var(--well); color:var(--xg-ink2); font:500 13px/1 var(--xg-font); white-space:nowrap; }
.xg-exams button[aria-pressed="true"] { background:var(--ink); color:var(--paper); }
.xg-top .xg-card { margin:0 0 8px; padding:10px 12px; border-radius:12px; background:var(--xg-card); box-shadow:0 0 0 1px var(--xg-hair); }
.xg-open { padding:0; border:0; background:none; color:var(--ink); font:600 15px/1.35 var(--xg-font); text-align:start; text-decoration:underline; text-decoration-color:var(--xg-hair); text-underline-offset:3px; }
.xg-meta { display:block; margin-top:2px; color:var(--xg-ink2); font-size:12.5px; } .xg-new { color:var(--ink); font-weight:600; }
.xg-qs { margin:8px 0 0; padding:0; list-style:none; color:var(--ink); font-size:14px; } .xg-qs li { margin:6px 0 0; }
.xg-tips { list-style:none; padding:0; } .xg-tips li { display:flex; flex-direction:column; gap:2px; padding:8px 0; border-bottom:1px solid var(--xg-hair); }
.xg-tag { align-self:flex-start; padding:1px 8px; border-radius:99px; background:var(--sky-fill); color:var(--sky-text); font:600 11.5px/1.6 var(--xg-font); }
.xg-from { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin:10px 0 0; color:var(--xg-ink2); font-size:12.5px; }
.xg-tips li.off .xg-tag { background:var(--well); color:var(--xg-ink2); }
.xg-src, .xg-ref { margin-inline-start:4px; padding:0 5px; border:0; border-radius:6px; background:var(--well); color:var(--xg-ink2); font:500 11.5px/1.6 var(--xg-font); vertical-align:1px; }
.xg-refs { white-space:nowrap; } .xg-ref + .xg-ref { margin-inline-start:2px; }
.xg-overview { margin:16px 0 0; padding:12px; border-radius:12px; background:var(--well); }
.xg-topic { padding-top:2px; border-top:1px solid var(--xg-hair); } .xg-sum { color:var(--xg-ink2); margin:0 0 6px; }
.xg-entry { margin:10px 0 0; } .xg-entry-h { display:flex; flex-direction:column; }
.xg li.on { font-weight:500; }
.xg-f { font-family:ui-monospace, "SF Mono", Menlo, monospace; font-size:.92em; unicode-bidi:isolate; }
.xg details { margin:6px 0; } .xg summary { cursor:pointer; color:var(--xg-ink2); font-size:13.5px; } .xg details[open] summary { margin-bottom:4px; }
.xg-practice { padding-inline-start:20px; } .xg-practice p { margin:0; }
.xg-deck { margin:4px 0 10px; }
.xg-flash { display:flex; flex-direction:column; justify-content:center; gap:10px; width:100%; min-height:150px; padding:18px; border:0; border-radius:16px;
  background:var(--xg-card); box-shadow:0 2px 8px rgb(var(--shade-rgb) / .07), 0 0 0 1px var(--xg-hair); color:var(--ink); font:500 16px/1.45 var(--xg-font); text-align:center; }
.xg-flash .back { color:var(--ink); font-weight:400; } .xg-flash small { color:var(--ink-3); font-size:12px; }
.xg-flash:active { transform:scale(.985); }
.xg-deck-nav { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-top:8px; } .xg-count { color:var(--xg-ink2); font-size:13px; }
.xg-export { width:100%; justify-content:center; }
.xg-hint { margin:8px 0 0; color:var(--xg-ink2); font-size:12.5px; line-height:1.45; }
.xg-terms { display:flex; flex-wrap:wrap; gap:6px; margin:0; } .xg-term { padding:4px 10px; border:0; border-radius:99px; background:var(--well); color:var(--ink); font:500 13px/1.4 var(--xg-font); }
`;
