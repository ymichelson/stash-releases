// Ask Stash on the desk (classhub/DECISIONS.md J2, J11, J12) — the parts with no screen, tested in
// classhub/desk/test/ask.test.mjs. The answer comes from Stash's built-in AI on THIS Mac (the Mac app's `ai` bridge
// message, task "ask"; StashCore ClassHubDeskAsk builds the prompt). Nothing goes to the class server and nobody else sees
// the question or the answer. Doing something with an answer is always a button the student clicks (J11).
//
//   askIntent(q)        what the words ask for: answer · summary · study · tidy · catchup · recap
//   askLang(q)          "he" when the question has Hebrew letters, else "en"
//   deskContext(S, …)   the transcript lines ("mm:ss text") and the board's text the desk already shows
//   parseList(text)     "- a\n- b" → ["a", "b"] (the summary and the study list)
//   proposals(intent, answer)   the buttons under an answer
//   canAsk()            true inside the Mac app (stashMac.version ≥ 3)
//   askMac(req, onPartial)      → { text, model } | { error: "off" | "busy" | "unavailable" }

import { sentences } from "./builder.js";

export const ASK_VERSION = 3;

export const canAsk = (mac = globalThis.stashMac) => !!mac && (mac.version || 0) >= ASK_VERSION && typeof mac.ai === "function";

const HEBREW = /[֐-׿]/;
export const askLang = (q) => (HEBREW.test(String(q || "")) ? "he" : "en");

// The words → what to do. Desk chores (tidy, catch up, recap) need no AI: they are the desk's own buttons.
const RULES = [
  ["tidy", /\b(tidy|clean ?up|arrange|organi[sz]e) (up )?(my )?(desk|desktop|windows|icons)\b|^tidy\b|סדר|לסדר|תסדר/i],
  ["catchup", /\bcatch (me )?up\b|what did i miss|\bwhile i was away\b|מה פספסתי|תעדכן אותי/i],
  ["recap", /^(open |show )?(the )?recap\b|^סיכום השיעור$/i],
  ["study", /\bstudy (list|guide|plan)\b|\bwhat should i (study|learn|revise|review)\b|\bflash ?cards?\b|\bto ?do list\b|רשימת (לימוד|חזרה)|מה ללמוד|מה לחזור/i],
  ["summary", /\b(summari[sz]e|summary|sum up|tl;?dr|recap of|main points|key points)\b|סכם|תסכם|סיכום|נקודות עיקריות/i],
];
export function askIntent(q) {
  const s = String(q || "").trim();
  for (const [intent, re] of RULES) if (re.test(s)) return intent;
  return "answer";
}
/** The bridge's `mode` for an intent that needs the AI (null for the desk's own chores). */
export const modeFor = (intent) => ({ answer: "answer", summary: "summary", study: "study" })[intent] || null;

const mmss = (ms) => { const s = Math.max(0, Math.round((ms || 0) / 1000)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };

/** What the desk shows, as text: the transcript (oldest first, with times) and the board's notes (the class's first).
 *  The transcript goes as whole sentences (the Mac's pieces joined back, builder.js `sentences`): the AI finds and quotes
 *  an answer far better in sentences than in pieces cut at pauses (classhub/lecture-eval, J22). */
export function deskContext({ lines = [], objs = [] } = {}, { stamp = mmss, maxLines = 3000, maxBoard = 80 } = {}) {
  const tx = sentences(lines.filter((l) => l && String(l.text || "").trim()).map((l) => ({ ...l, t_ms: l.t_ms || 0 })))
    .slice(-maxLines).map((l) => `${stamp(l.t_ms)} ${String(l.text).replace(/\s+/g, " ").trim()}`.slice(0, 400));
  const textOf = (o) => o.type === "pin" ? (o.item?.title || o.item?.body || o.item?.url || "") : (o.text || "");
  const notes = objs.filter((o) => ["sticky", "text", "shape", "pin", "frame"].includes(o?.type))
    .sort((a, b) => (a.scope === "me") - (b.scope === "me"))
    .map((o) => String(textOf(o)).replace(/\s+/g, " ").trim()).filter(Boolean).map((t) => t.slice(0, 200)).slice(0, maxBoard);
  return { lines: tx, board: notes };
}

/** The lines of a list answer ("- ", "• ", "1. "), cleaned; a plain sentence answer gives its sentences. */
export function parseList(text) {
  const rows = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const items = rows.filter((l) => /^([-•*–]|\d+[.)])\s+/.test(l)).map((l) => l.replace(/^([-•*–]|\d+[.)])\s+/, "").replace(/\*\*/g, "").trim()).filter(Boolean);
  return (items.length ? items : rows).slice(0, 8).map((l) => l.length > 160 ? l.slice(0, 159) + "…" : l);
}

/** "The lecture didn't cover that yet." and friends: an answer with nothing to keep. */
export const isNoAnswer = (text) => /didn'?t cover (that|this)|not (covered|mentioned) in the (lecture|transcript)|ההרצאה לא (עסקה|כיסתה|דיברה)/i.test(String(text || "")) && String(text).length < 160;

/** The buttons under a finished answer. Private ones first; the one that changes the shared whiteboard says so. */
export function proposals(intent, answer) {
  if (!String(answer || "").trim() || isNoAnswer(answer)) return [];
  const items = parseList(answer);
  if (intent === "study" || (intent === "summary" && items.length > 1)) {
    return [{ kind: "list-me", label: intent === "study" ? "Keep as a study list on my desktop" : "Keep on my desktop" },
      { kind: "list-class", label: `Put ${items.length} ${items.length === 1 ? "note" : "notes"} on the class whiteboard`, shared: true, n: items.length },
      ...(intent === "summary" ? [{ kind: "ask-study", label: "Make a study list" }] : []),
      { kind: "copy", label: "Copy" }];
  }
  return [{ kind: "note-me", label: "Keep on my desktop" },
    { kind: "note-class", label: "Put on the class whiteboard", shared: true },
    { kind: "copy", label: "Copy" }];
}

/** Ask the Mac. Streams partial text to onPartial(text); never throws. */
export async function askMac(req, onPartial, mac = globalThis.stashMac) {
  if (!canAsk(mac)) return { error: "unavailable" };
  const id = req.id || (globalThis.crypto?.randomUUID?.() ?? String(Math.random()).slice(2));
  const off = mac.on?.("ai", (d) => { if (d?.id === id && typeof d.text === "string") onPartial?.(d.text); });
  try {
    const r = await mac.ai({ task: "ask", id, mode: req.mode, lang: req.lang, question: req.question, lines: req.lines || [], board: req.board || [], focus: req.focus || "" });
    return r?.text ? { text: String(r.text).trim(), model: r.model || "built-in" } : { error: "busy" };
  } catch (e) {
    const m = String(e?.message || e || "");
    return { error: /ai off/.test(m) ? "off" : "busy" };
  } finally { off?.(); }
}

/** What the desk says when there's no answer (plain words; no blame). */
export const ASK_WORDS = {
  off: "Stash's built-in AI isn't ready on this Mac. Open Stash Settings, check that the AI is on, then ask again.",
  busy: "Stash's AI didn't answer this time. Try again in a moment.",
  empty: "There's nothing to answer from yet: no transcript and nothing on the board. Ask again once the lecture is being transcribed.",
  web: "Ask Stash works in the Stash app on a Mac: it answers on your own computer, and nothing is sent anywhere.",
};
