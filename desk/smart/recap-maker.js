// The After Class recap, made on THIS device when the lecture ends (J21 "summary on top after class"). The old native
// Mac desk did this in Swift (ClassHubRecapBuilder); the web desk (browser and the Mac app's web view, J20) never did,
// so no lecture ever got a recap. Same rules as before:
//   who      the device that transcribed the lecture, or the one that started it (it waits a little first, so the
//            transcribing Mac goes first); anyone else from the recap window's "Make the recap" button
//   how      ch_live_recap_bundle → the lecture map's rules on it (builder.js buildBoard → mapRecapForSave: each part =
//            a chapter with its terms in the lecturer's words, an example, the to-dos; "likely on the exam" first among the
//            key moments — J22, it covers 78–92 % of a lecture's key points in classhub/lecture-eval vs 14–17 % for the
//            older picked-lines recap) → ch_live_recap_save. Inside the Mac app each part's title + one-line summary is
//            reworded by Stash's built-in AI (the lecture map's `map_gist` task, on this Mac only); every answer is checked
//            by parseGist, and a part the AI can't do keeps its rules-made words. One recap path for the class.
//   never    twice for one lecture from one device; over a recap that is already there
import { recapForSave } from "../../hub/live/recap.mjs";
import { lectureLang } from "../../hub/live/words.mjs";
import { buildBoard, mapRecapForSave } from "./builder.js";

const tried = new Set();

/** The lecture map of a recap bundle (the same rules every device runs on the shared transcript). */
export function boardOf(bundle) {
  const lines = (bundle.segments ?? []).map((s) => ({ segment_id: s.segment_id, t_ms: s.t_ms, end_ms: s.end_ms, text: s.text }));
  const drops = (bundle.drops ?? []).map((d) => ({ id: d.drop_id, t_ms: d.anchor?.t_ms ?? d.t_ms, kind: d.kind || "note", title: d.item?.title || d.title || "" }))
    .filter((d) => d.id && Number.isFinite(d.t_ms));
  const focus = (bundle.focus_changes ?? []).filter((f) => Number.isFinite(f.t_ms)).map((f) => ({ t_ms: f.t_ms, label: f.label ?? null }));
  return { lines, board: buildBoard({ lines, drops, focus }) };
}

/** The parts of the lecture in recap order (the map's columns), as the gist writer takes them. */
export function recapParts(bundle) {
  const { lines, board } = boardOf(bundle);
  return board.chapters.map((c) => lines.filter((l) => l.t_ms >= c.t_ms && l.t_ms < c.end_ms));
}

/**
 * The recap from a bundle, with AI words from `writer` (ai-writer.js: write(lines, lang) → { title, gist } | null) where
 * it answers in time. → recap (ch_live_recap_save's shape before recapForSave) or null without a transcript.
 */
export async function makeRecap(bundle, { writer = null, timeoutMs = 60_000, onPart } = {}) {
  if (!bundle?.segments?.length) return null;
  const lang = bundle.session?.lang === "he" || bundle.session?.lang === "en" ? bundle.session.lang : lectureLang(bundle.session, bundle.class_name);
  const { lines, board } = boardOf(bundle);
  const base = mapRecapForSave(board, { lang, title: bundle.session?.title ?? "", className: bundle.class_name ?? "", lines });
  if (!writer) return base;
  let used = 0;
  const chs = [];
  for (const [i, c] of base.chapters.entries()) {
    const part = board.chapters[i], plines = lines.filter((l) => l.t_ms >= part.t_ms && l.t_ms < part.end_ms);
    let g = null;
    try {
      g = await Promise.race([writer.write(plines, lang), new Promise((r) => setTimeout(() => r(null), timeoutMs))]);
    } catch { g = null; }
    // the AI's title + one line replace the rules' ones; the part's terms, example and to-dos stay after it
    if (g?.title && g?.gist) { used++; chs.push({ ...c, title: g.title.slice(0, 80), summary: `${g.gist} ${c.summary.slice(part.gist.length).trim()}`.trim().slice(0, 590) }); }
    else chs.push(c);
    onPart?.(i + 1, base.chapters.length);
  }
  if (!used) return base;
  return { ...base, chapters: chs, made_by: "ai", summary: chs.map((c) => c.title).join(" · ").slice(0, 600) };
}

/**
 * Make and save the recap of an ended lecture unless it has one. `call` = backend's ch_* caller.
 * → { status: "ok"|"had"|"none"|"not_allowed"|"error"|"busy", recap } — "none": no transcript to make it from.
 * force: the recap window's button (tries again even if this device already tried).
 */
// The server keeps why Stash changed something the class sees (ch_live_recap_save refuses p_by "stash" without it: until
// 23 Nov no recap was ever saved on a real server — the demo server didn't check).
const WHY = "The lecture ended: its recap, made from the lecture map";

export async function ensureRecap({ call, sessionId, writer = null, force = false, waitMs = 0, onPart } = {}) {
  if (!sessionId || !call) return { status: "error", recap: null };
  if (!force && tried.has(sessionId)) return { status: "busy", recap: null };
  tried.add(sessionId);
  try {
    if (waitMs) await new Promise((r) => setTimeout(r, waitMs));
    const have = await call("ch_live_recap", { p_session: sessionId });
    if (have?.recap?.recap) return { status: "had", recap: have.recap.recap };
    const bundle = await call("ch_live_recap_bundle", { p_session: sessionId });
    if (!bundle?.segments?.length) return { status: "none", recap: null };
    const made = await makeRecap(bundle, { writer, onPart });
    if (!made) return { status: "none", recap: null };
    let r = await call("ch_live_recap_save", { p_session: sessionId, p_recap: recapForSave(made), p_by: "stash", p_why: WHY });
    let saved = made;
    // the class owner switched AI off: the rules-made recap instead (never an "AI" label the owner said no to)
    if (r?.status === "ai_off" && made.made_by === "ai") {
      saved = await makeRecap(bundle);
      r = await call("ch_live_recap_save", { p_session: sessionId, p_recap: recapForSave(saved), p_by: "stash", p_why: WHY });
    }
    if (r?.status === "ok") return { status: "ok", recap: recapForSave(saved) };
    if (r?.status === "live") tried.delete(sessionId);   // not ended yet on the server: a later end tries again
    return { status: r?.status === "not_allowed" ? "not_allowed" : "error", recap: null };
  } catch (e) {
    tried.delete(sessionId);
    return { status: "error", recap: null, error: e };
  }
}

/** Tests only. */
export const _resetRecapMaker = () => tried.clear();
