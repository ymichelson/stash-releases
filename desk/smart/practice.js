// "Play a practice lecture" — only inside the Mac app, only for the class owner, only where the Mac's dev switch
// `classhub.practiceLecture` is on (DESK_CONFIG.practice; off for everyone else). For trying the lecture map without a
// real lecture:
//   the lecture   a REAL lecture in this class ("Practice · <title>"), its transcript sent by this Mac exactly as when it
//                 transcribes (stashMac.practice → WebDeskPractice: ch_live_listen engine "practice", the lecture tidy,
//                 the uploader) — a recorded lecture from classhub/lecture-eval (practice-lectures.js), at 1× or 4×.
//                 SILENT: no audio at all, the pieces are the words the speech model would have written. So the map's
//                 rules, the AI summaries (written on this Mac), the recap after it ends and Ask Stash all run for real.
//   classmates    made up, ON THIS SCREEN ONLY, named "… · practice": a few Live drops (links, notes), two "I'm lost"
//                 moments and a question, at the lecture's moments. Nothing of theirs is written to the class server.
//   afterwards    "Delete practice lecture" (ch_live_practice_delete, 1700): the lecture and everything in it are removed.
//                 The server refuses it for any lecture with a real transcript.
import { PRACTICE as BUILT_IN } from "./practice-lectures.js";
import { IPHONE_SLIDES, photoTimes, slidePhotoCanvas } from "./v2/practice-slides.js";   // board v2: the iPhone lecture's slides

// J23: a REAL lecture with its slides + syllabus attached (MIT 15.401 · Present Value, classhub/lecture-eval/real-course),
// so the board builds from slides + speech. Internal testing only (CC BY-NC-SA): the file exists only in a local Mac
// build (scripts/classhub/bundle-web-desk.sh) or a developer's copy, never on the published web desk — hence the
// dynamic import by a built name (the bundle's import check must not require it).
let REAL = [];
const realFile = new URL(["practice", "real.js"].join("-"), import.meta.url).href;
export const realReady = import(realFile).then((m) => { REAL = m.PRACTICE_REAL || []; }).catch(() => { /* not in this build */ });
const PRACTICE_ALL = () => [...BUILT_IN.slice(0, 1), ...REAL, ...BUILT_IN.slice(1)];

const PREFIX = "Practice · ";
const KEY = "classhub-practice:";   // sessionId → which practice (so the made-up classmates come back after a reload)
const fmt = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };
const remember = (sid, v) => { try { v ? localStorage.setItem(KEY + sid, JSON.stringify(v)) : localStorage.removeItem(KEY + sid); } catch { /* private window */ } };
const recall = (sid) => { try { return JSON.parse(localStorage.getItem(KEY + sid) || "null"); } catch { return null; } };

/** The Mac's answer to "start" → null when it plays, else the exact words for the toast (never a vague "couldn't"). */
export function startProblem(a, error = null) {
  if (error) return `Couldn't start the practice: the Mac said “${String(error?.message || error).slice(0, 140)}”`;
  if (a?.state === "listening" || a?.state === "playing") return null;   // "playing": the Mac's clock (builds before 23 Nov)
  return { declined: "Practice cancelled (you said Not now to transcribing)", offInClass: "Transcribing is off in this class, so the practice can't play",
    someoneElse: `${a?.name || "Someone else"} is transcribing this lecture`, ended: "The lecture ended before the practice could start",
    notAllowed: "Practice lectures are off on this Mac (classhub.practiceLecture), or it isn't signed in to a class server",
    slowDown: "Too many starts in the last hour — try again in a few minutes", failed: "The Mac couldn't start playing",
    idle: "The Mac couldn't reach the class server to start transcribing" }[a?.state]
    || `Couldn't start the practice: the Mac answered “${JSON.stringify(a ?? null).slice(0, 140)}”`;
}

/** Is this lecture a practice (by its title; the server checks the transcript itself before deleting)? */
export const isPractice = (s) => typeof s?.title === "string" && s.title.startsWith(PREFIX);

/** The made-up classmates' moments up to `at` (ms on the lecture's clock), in the shapes the desk and the map use. */
export function crowdAt(lec, at) {
  const seen = (lec?.crowd || []).filter((c) => c.t_ms <= at);   // (a real lecture's classmates are made up the same way)
  const drops = [], lost = [], questions = [];
  seen.forEach((c, i) => {
    const id = `practice-${lec.id}-${i}`;
    if (c.kind === "drop") drops.push({ drop_id: id, t_ms: c.t_ms, anchor: { t_ms: c.t_ms }, mine: false, practice: true,
      dropped_by: { name: `${c.who} · practice`, user_id: `practice-${c.who}` },
      item: { item_id: id, kind: c.item.kind, title: c.item.title || "", body: c.item.body || "", url: c.item.url, ready: true } });
    if (c.kind === "lost") lost.push({ t_ms: Math.floor(c.t_ms / 30000) * 30000, kind: "lost", count: c.count });
    if (c.kind === "question") questions.push({ id, card: null, t_ms: c.t_ms, text: c.text, mine: false, at: null, practice: true });
  });
  return { drops, lost, questions };
}

export function createPractice({ S, h, $, esc, icon, toast }) {
  const mac = () => globalThis.stashMac || null;
  const P = { now: null, bar: null, deleting: false };   // now = { sid, lec, at, total, speed, state }

  const on = () => !!globalThis.DESK_CONFIG?.practice && typeof mac()?.practice === "function" && S.cls?.role === "owner" && S.be?.kind !== "mock";
  const session = () => S.sync?.view?.session || S.session;
  const current = () => { const s = session(), sid = S.sync?.sessionId; if (!sid || !isPractice(s)) return null;
    if (P.now?.sid === sid) return P.now;
    const r = recall(sid), lec = r && PRACTICE_ALL().find((l) => l.id === r.id);
    return { sid, lec, at: s.state === "live" ? 0 : lec?.ms ?? 0, total: lec?.ms ?? 0, speed: r?.speed || 1, slides: r?.slides || "before", state: s.state === "live" ? "playing" : "done" }; };
  // board v2 (J26): how this practice's slides arrive — before class, when class starts, classmates' photos, or none
  const v2 = () => !!globalThis.DESK_CONFIG?.boardV2 || new URLSearchParams(location.search).get("board") === "v2";
  const slides = () => { const c = on() ? current() : null; return c?.lec && /^iphone-/.test(c.lec.id) ? { lang: c.lec.lang, mode: c.slides || "before" } : null; };
  const photoUrl = new Map();
  // the course material a practice lecture brings (a real lecture's slides + syllabus; smart/course-files.js)
  const context = () => { const c = on() ? current() : null; return c?.lec?.context ? { id: c.lec.id, ...c.lec.context } : null; };

  // ── what the desk and the map take in (desk.js withPractice, smart-board.js input) ───────────────────────────────
  function extra() {
    const c = on() ? current() : null; if (!c?.lec) return { drops: [], lost: [], questions: [] };
    const at = c.state === "playing" ? c.at : Infinity, x = crowdAt(c.lec, at), sl = slides();
    // &slides=photos: three made-up classmates photograph a slide (a picture made here; its words go with it, as the
    // dropping phone's Mac would read them) — on this screen only, like the other made-up classmates
    if (sl?.mode === "photos") { const deck = IPHONE_SLIDES[sl.lang];
      for (const ph of photoTimes(deck, c.lec.lines)) { if (ph.t_ms > at) continue; const id = `practice-${c.lec.id}-photo-${ph.slide}`, page = deck.pages[ph.slide - 1];
        if (!photoUrl.has(id)) { try { photoUrl.set(id, slidePhotoCanvas(page).toDataURL("image/jpeg", 0.82)); } catch { photoUrl.set(id, ""); } }
        x.drops.push({ drop_id: id, t_ms: ph.t_ms, anchor: { t_ms: ph.t_ms }, mine: false, practice: true, dropped_by: { name: `${ph.who} · practice`, user_id: `practice-${ph.who}` },
          item: { item_id: id, kind: "screenshot", title: "Photo", ocr: page, src: photoUrl.get(id), file: { type: "image/jpeg" }, ready: true } }); } }
    return x;
  }

  // ── the menu item and the sheet ──────────────────────────────────────────────────────────────────────────────
  const menuItems = () => on() ? [{ label: "Play a practice lecture…", icon: "play", run: sheet },
    ...(current() && session()?.state !== "live" ? [{ label: "Delete this practice lecture", icon: "close", run: remove }] : [])] : [];

  function sheet() {
    if (S.session?.state === "live") return toast("A lecture is live in this class. End it first, then play the practice.");
    const groups = [["English", PRACTICE_ALL().filter((l) => l.lang === "en")], ["עברית · Hebrew", PRACTICE_ALL().filter((l) => l.lang === "he")]];
    const sc = h(`<div class="scrim open sb-practice-sheet" role="dialog" aria-modal="true" aria-label="Play a practice lecture"><div class="sheet">
      <h4>${icon("play", "s")}Play a practice lecture</h4>
      <p>A recorded lecture plays into this class as if your Mac were transcribing it, so the lecture map, the AI summaries,
        the recap and Ask Stash all work for real. Made-up classmates add a few drops, a question and “I'm lost” — on your
        screen only. Nothing plays out loud. Delete it when you're done.</p>
      ${groups.map(([g, list]) => `<fieldset><legend>${esc(g)}</legend>${list.map((l, i) => `<label class="opt"><input type="radio" name="lec" value="${l.id}" ${l.id === "iphone-en" ? "checked" : ""}>
        <span dir="auto"><b>${esc(l.className)}</b> · ${esc(l.title)}${l.context ? ` <span class="sec">· slides + syllabus</span>` : ""}</span><span class="sec tab">${Math.max(1, Math.round(l.ms / 60000))} min</span></label>`).join("")}</fieldset>`).join("")}
      ${v2() ? `<fieldset class="speed"><legend>Slides (class board v2)</legend>${[["before", "Shared before class"], ["start", "Arrive as class starts"], ["photos", "Only classmates' photos"], ["none", "No slides"]]
        .map(([v, l], i) => `<label class="opt"><input type="radio" name="slides" value="${v}" ${i ? "" : "checked"}><span>${l}</span></label>`).join("")}</fieldset>` : ""}
      <fieldset class="speed"><legend>Speed</legend><label class="opt"><input type="radio" name="speed" value="1" checked><span>Real time</span></label>
        <label class="opt"><input type="radio" name="speed" value="4"><span>4× faster</span></label></fieldset>
      <div style="display:flex;gap:var(--s-s);justify-content:flex-end"><button class="btn secondary" data-x="no">Cancel</button><button class="btn primary" data-x="go">${icon("play", "s")}Start practice</button></div></div></div>`);
    document.body.append(sc);
    const close = () => sc.remove();
    sc.addEventListener("click", (e) => { if (e.target === sc) close(); });
    sc.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    $('[data-x="no"]', sc).addEventListener("click", close);
    $('[data-x="go"]', sc).addEventListener("click", async (e) => {
      const lec = PRACTICE_ALL().find((l) => l.id === $('input[name="lec"]:checked', sc)?.value), speed = Number($('input[name="speed"]:checked', sc)?.value) || 1;
      if (!lec) return; e.currentTarget.disabled = true; close(); await start(lec, speed, $('input[name="slides"]:checked', sc)?.value || "before");
    });
    $('input[name="lec"]:checked', sc)?.focus();
  }

  async function start(lec, speed, slidesMode = "before") {
    const r = await S.be.call("ch_live_start", { p_class: S.cls.class_id, p_title: PREFIX + (lec.lang === "he" ? lec.title : `${lec.className}: ${lec.title.replace(/^.*·\s*/, "")}`), p_lang: lec.lang })
      .catch((e) => ({ status: String(e?.message || e).slice(0, 140) }));
    if (!r.session) return toast(r.status === "already_live" ? "A lecture is live in this class. End it first." : r.status === "not_allowed" ? "You can't start a lecture in this class"
      : r.status === "slow_down" ? "Too many lectures started in the last hour — try again later" : `Couldn't start the lecture: the server said “${r.status || "?"}”`);
    const sid = r.session.session_id;
    remember(sid, { id: lec.id, speed, slides: slidesMode });
    P.now = { sid, lec, at: 0, total: lec.ms, speed, slides: slidesMode, state: "starting" };
    await S.act.openLecture(r.session);
    let a = null, error = null;
    try { a = await mac().practice({ do: "start", session: sid, lang: lec.lang, speed, lines: lec.lines }); } catch (e) { error = e; }
    const problem = startProblem(a, error);
    if (problem) {
      P.now = null;
      console.warn("practice start:", problem);   // the Mac's log too (shim: console.warn → the app's log)
      toast(problem);
      await mac().practice({ do: "stop" }).catch(() => null);   // never leave the Mac playing into a lecture we remove
      await S.be.call("ch_live_practice_delete", { p_session: sid }).catch(() => null);
      remember(sid, null); return S.act.openCourse();
    }
    P.now.state = "playing"; paint(); S.act.refreshDrops();
    toast(`Practice started${speed > 1 ? ` at ${speed}×` : ""}: “${lec.title}”`);
  }

  // the Mac's clock (about twice a second) → the bar, the made-up classmates; done/stopped → the lecture ends for real
  mac()?.on?.("practice", (d) => {
    if (!d?.session) return;
    const r = recall(d.session), lec = P.now?.sid === d.session ? P.now.lec : r && PRACTICE_ALL().find((l) => l.id === r.id);
    if (!lec) return;
    const before = P.now?.sid === d.session ? crowdAt(lec, P.now.at).drops.length + crowdAt(lec, P.now.at).lost.length + crowdAt(lec, P.now.at).questions.length : -1;
    P.now = { sid: d.session, lec, at: d.at || 0, total: d.total || lec.ms, speed: d.speed || 1, slides: P.now?.slides || r?.slides || "before", state: d.state };
    const c = crowdAt(lec, P.now.at), after = c.drops.length + c.lost.length + c.questions.length;
    if (S.sync?.sessionId === d.session) { if (after !== before) S.act.refreshDrops(); paint(); }
    if (d.state === "done" || d.state === "stopped") finished(d.session, d.state);
  });

  async function finished(sid, how) {
    if (P.ending === sid) return; P.ending = sid;
    // the last lines are already sent (the Mac finished its upload first): end the lecture → the recap is made here
    const r = await S.be.call("ch_live_end", { p_session: sid }).catch(() => ({ status: "error" }));
    if (r.status === "ok") { await S.act.lectureOver(r.session); toast(how === "done" ? "The practice lecture is over — the recap is being made" : "Practice stopped"); }
    P.now = P.now?.sid === sid ? { ...P.now, state: "done", at: P.now.total } : P.now; paint(); S.act.refreshDrops();
  }

  async function stop() { if (!confirm("Stop the practice lecture now?")) return; try { await mac().practice({ do: "stop" }); } catch { /* ended below */ } finished(P.now?.sid || S.sync?.sessionId, "stopped"); }
  async function speed(v) { try { await mac().practice({ do: "speed", speed: v }); if (P.now) P.now.speed = v; paint(); } catch { toast("Couldn't change the speed"); } }

  async function remove() {
    const c = current(); if (!c || P.deleting) return;
    if (!confirm("Delete this practice lecture? Its transcript, map, recap and everything dropped in it are removed for everyone in the class.")) return;
    P.deleting = true;
    if (session()?.state === "live") { try { await mac().practice({ do: "stop" }); } catch { /* not playing */ } }
    const r = await S.be.call("ch_live_practice_delete", { p_session: c.sid }).catch((e) => ({ status: /function|schema cache|not find/i.test(String(e?.message || e)) ? "missing" : "error" }));
    P.deleting = false;
    if (r.status === "ok" || r.status === "gone") { remember(c.sid, null); P.now = null; toast("Practice lecture deleted"); return S.act.openCourse(); }
    toast({ missing: "This class server can't delete practice lectures yet (it needs the step-10 update). The practice stays as an ended lecture for now.",
      not_practice: "That lecture has a real transcript, so it isn't deleted", not_allowed: "Only the class owner can delete it" }[r.status] || "Couldn't delete it — try again");
  }

  // ── the bar on the desk while a practice is open (the demo bar's look: smart.css .sb-demo) ─────────────────────
  function paint() {
    const c = on() ? current() : null, stage = $(".r3-stage");
    if (!c || !stage) { P.bar?.remove(); P.bar = null; return; }
    if (!P.bar || !P.bar.isConnected) { P.bar = h(`<div class="sb-demo sb-practice" role="group" aria-label="Practice lecture"></div>`); stage.append(P.bar);
      P.bar.addEventListener("click", (e) => { const b = e.target.closest("[data-pr]"); if (!b) return;
        const a = b.dataset.pr; if (a === "stop") stop(); else if (a === "delete") remove(); else if (a.startsWith("x")) speed(Number(a.slice(1))); }); }
    const playing = c.state === "playing" || c.state === "starting";
    P.bar.innerHTML = `<span class="tag">Practice</span>${playing
      ? `<span class="sb-clock tab">${fmt(c.at)} / ${fmt(c.total)}</span>
         <span class="sb-speed" role="radiogroup" aria-label="Speed">${[1, 4].map((v) => `<button type="button" class="sb-btn ${c.speed === v ? "on" : ""}" role="radio" aria-checked="${c.speed === v}" data-pr="x${v}">${v}×</button>`).join("")}</span>
         <button type="button" class="sb-btn" data-pr="stop">${icon("close", "s")}<span>Stop practice</span></button>`
      : `<span class="sb-clock">Ended · only you see the made-up classmates</span>
         <button type="button" class="sb-btn" data-pr="delete">${icon("close", "s")}<span>Delete practice lecture</span></button>`}`;
  }

  return { on, menuItems, extra, paint, isPractice, context, slides, state: P };
}
