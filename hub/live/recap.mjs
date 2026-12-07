// After Class recap: chapters with timestamps that jump to transcript moments, the key moments, and the drops of
// each part. Built from ch_live_recap_bundle; the result is exactly what ch_live_recap_save accepts (every timestamp
// carries the segment_id it points at). Deterministic baseline; optional AI wording on top (checked, else baseline).
import { cueScore, clip, terms, fmtTime } from './text.mjs';
import { words, lectureLang } from './words.mjs';
import { aiOrBaseline } from './ai.mjs';

const MIN = 60_000;
export const MAX_CHAPTER_MS = 8 * MIN;
export const MAX_CHAPTER_LINES = 40;

/** Split the lecture into parts: at every change of the current example, and at least every 8 minutes / 40 lines. */
export function chapters(segments, focusChanges = []) {
  const segs = [...(segments ?? [])].sort((a, b) => a.t_ms - b.t_ms || a.segment_id - b.segment_id);
  if (!segs.length) return [];
  const cuts = [...new Set((focusChanges ?? []).map((f) => f.t_ms).filter(Number.isFinite))].sort((a, b) => a - b);
  const out = [];
  let cur = null;
  for (const s of segs) {
    const focusCut = cur && cuts.some((t) => t > cur.start && t <= s.t_ms + 15_000 && t > cur.lastCut);
    const tooLong = cur && (s.t_ms - cur.start >= MAX_CHAPTER_MS || cur.lines.length >= MAX_CHAPTER_LINES);
    if (!cur || ((focusCut || tooLong) && cur.lines.length >= 2)) {
      const lastCut = cuts.filter((t) => t <= s.t_ms + 15_000).at(-1) ?? -1;
      cur = { start: s.t_ms, lines: [], lastCut, focus: [...(focusChanges ?? [])].filter((f) => f.t_ms <= s.t_ms + 15_000).at(-1) ?? null };
      out.push(cur);
    }
    cur.lines.push(s);
  }
  return out;
}

/** The line that best says what a part is about: flagged by the lecturer, then the most central words. */
function bestLine(lines) {
  const tf = new Map();
  for (const s of lines) for (const w of new Set(terms(s.text))) tf.set(w, (tf.get(w) ?? 0) + 1);
  let best = null, bestScore = -1;
  for (const s of lines) {
    const ws = new Set(terms(s.text));
    const central = [...ws].reduce((a, w) => a + (tf.get(w) ?? 0), 0) / Math.max(4, ws.size);
    const score = 2 * cueScore(s.text) + central;
    if (score > bestScore) { best = s; bestScore = score; }
  }
  return best;
}

/**
 * bundle = ch_live_recap_bundle's answer. → recap (live/README.md "Recap") or null when there is no transcript.
 */
export function buildRecap(bundle, { lang } = {}) {
  const L = lang ?? lectureLang(bundle.session, bundle.class_name);
  const w = words(L);
  const parts = chapters(bundle.segments, bundle.focus_changes);
  if (!parts.length) return null;
  const drops = bundle.drops ?? [];
  const dropTime = (d) => d.anchor?.t_ms ?? d.t_ms;
  const ch = parts.map((p, i) => {
    const end = parts[i + 1]?.start ?? Infinity;
    const best = bestLine(p.lines);
    const title = clip(p.focus?.label ?? best.text, 80);
    const inPart = drops.filter((d) => dropTime(d) >= (i === 0 ? -Infinity : p.start) && dropTime(d) < end);
    return {
      t_ms: p.lines[0].t_ms, segment_id: p.lines[0].segment_id, time: fmtTime(p.lines[0].t_ms),
      title: title || w.chapter(i + 1),
      summary: clip(best.text, 240),
      summary_segment_id: best.segment_id,
      drop_ids: inPart.slice(0, 20).map((d) => d.drop_id),
    };
  });
  // A line counts as flagged when the lecturer flagged it, or when ≥ 2 classmates tapped "important" right after it.
  const marked = (s) => (bundle.marks ?? []).some((m) => m.kind === 'important' && m.count >= 2 && m.t_ms + 30_000 > s.t_ms && m.t_ms <= s.t_ms + 30_000);
  const moments = (bundle.segments ?? [])
    .map((s) => ({ s, cue: Math.max(cueScore(s.text), marked(s) ? 2 : 0), drop: drops.some((d) => Math.abs(dropTime(d) - s.t_ms) <= 45_000) }))
    .filter((x) => x.cue >= 2)
    .sort((a, b) => b.cue - a.cue || Number(b.drop) - Number(a.drop) || a.s.t_ms - b.s.t_ms)
    .slice(0, 5)
    .sort((a, b) => a.s.t_ms - b.s.t_ms)
    .map(({ s, cue }) => ({ t_ms: s.t_ms, segment_id: s.segment_id, time: fmtTime(s.t_ms), text: clip(s.text, 200),
                            why: cue >= 3 ? 'exam' : 'flagged' }));
  const topic = bundle.session?.title ?? parts[0]?.focus?.label ?? ch[0]?.title;
  const last = bundle.segments.at(-1);
  return {
    lang: L, made_by: 'extractive',
    headline: clip(w.recapHeadline(bundle.class_name ?? '', topic), 160),
    summary: clip(ch.map((c) => c.title).join(' · '), 600),
    chapters: ch,
    key_moments: moments,
    drop_ids: drops.map((d) => d.drop_id).slice(0, 20),
    stats: { lines: bundle.segments.length, drops: drops.length, minutes: Math.round((last.end_ms ?? last.t_ms) / MIN) },
  };
}

/** Baseline recap, then AI wording for the headline and each part's summary (each checked separately). */
export async function buildRecapWithAi(bundle, provider, opts = {}) {
  const base = buildRecap(bundle, opts);
  if (!base || !provider) return base;
  const parts = chapters(bundle.segments, bundle.focus_changes);
  let used = 0;
  const chs = [];
  for (let i = 0; i < base.chapters.length; i++) {
    const c = base.chapters[i];
    const lines = parts[i].lines.map((s) => ({ id: String(s.segment_id), text: s.text, t_ms: s.t_ms }));
    const r = await aiOrBaseline(provider, 'recap_chapter', { lang: base.lang, lines }, { text: c.summary },
      { max: 240, allowed: new Set(lines.map((l) => `segment:${l.id}`)) });
    if (r.made_by === 'ai') used++;
    chs.push({ ...c, summary: r.text });
  }
  const h = await aiOrBaseline(provider, 'recap_headline',
    { lang: base.lang, class_name: bundle.class_name, title: bundle.session?.title ?? null, chapters: chs.map((c) => ({ title: c.title, summary: c.summary })) },
    { text: base.headline }, { max: 120 });
  if (h.made_by === 'ai') used++;
  return { ...base, headline: h.text, chapters: chs, made_by: used ? 'ai' : 'extractive' };
}

/** What ch_live_recap_save stores (strips helper fields the database doesn't keep). */
export function recapForSave(recap) {
  const { lang, made_by, headline, summary, chapters: ch, key_moments, drop_ids, stats } = recap;
  return { lang, made_by, headline, summary, drop_ids, stats,
    chapters: ch.map(({ t_ms, segment_id, title, summary: s, drop_ids: d }) => ({ t_ms, segment_id, title, summary: s, drop_ids: d })),
    key_moments: key_moments.map(({ t_ms, segment_id, text, why }) => ({ t_ms, segment_id, text, why })) };
}
