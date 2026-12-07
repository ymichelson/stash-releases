// Class Hub desk · inside the Mac app (classhub/DECISIONS.md J20). The Mac shows THIS desk in a web view and adds only
// what a Mac can do. It puts `window.stashMac` in the page before anything runs (Sources/StashCore/ClassHub/
// ClassHubWebBridge.swift has every message); in a browser `stashMac` doesn't exist and nothing here does anything.
//
//   sign-in        the Mac's own hub identity: supabase-js gets an `accessToken` callback (macAuth below); the Mac keeps
//                  and refreshes the session, the desk never holds a refresh token
//   transcribe     a "Transcribe" pill in the live bar (r3.js asks `macCan("transcribe")`); the Mac's on-device model
//                  hears the lecture and sends text only; the pill becomes "Transcribing · your Mac"
//   paste / drop   ⌘V of a picture or a Finder file when no text field has focus, or files dragged in from the Finder
//                  → a Live drop (in a lecture) or a pin on the whiteboard (between lectures); the Mac reads the
//                  pasteboard; text keeps the page's own paste
//   notifications  new drops / request activity while the window is in the back (the Mac decides when to show)
//   links          open in the default browser (the Mac's navigation policy; nothing here)
//   ask            Ask Stash: the built-in AI answers on this Mac (`stashMac.ai({task: "ask"})`, used by smart/ask.js)
//   native feel    mac-bridge.css (no page scrollbars, no text selection outside text, no rubber band)
//
// desk.js and backend.js stay as they are except for one import each; this file reaches the desk only through
// `window.desk` (S) and `S.act`.

const mac = () => globalThis.stashMac || null;

/** True inside the Mac app when it can do `what` ("transcribe"). */
export const macCan = (what) => !!mac() && ["transcribe", "paste", "notify"].includes(what);

/** The supabase-js options + session for the Mac's own sign-in, or null in a browser. */
export function macAuth() {
  const m = mac(); if (!m) return null;
  let cached = null;
  const fresh = async (refresh = false) => {
    if (!refresh && cached && cached.expiresAt - Date.now() > 60e3) return cached;
    cached = await m.token(refresh);
    if (!cached?.token) throw Object.assign(new Error("The Mac couldn't sign in to the class server."), { network: true });
    return cached;
  };
  return {
    accessToken: async () => (await fresh()).token,
    /** In the shape backend.js reads from supabase-js's own session. */
    async session() { const t = await fresh(); return { access_token: t.token, user: { id: t.userId } }; },
    /** Realtime takes the token itself; keep it current as the Mac refreshes (every few minutes is plenty). */
    attach(sb) {
      setInterval(async () => { try { const t = await fresh(); sb.realtime.setAuth(t.token); } catch { /* next round */ } }, 4 * 60e3);
    },
  };
}

// ── the desk glue (only in the Mac app) ──────────────────────────────────────────────────────────────────────
if (mac() && typeof document !== "undefined") setTimeout(install, 0);

function install() {
  const S = globalThis.desk;
  if (!S) return setTimeout(install, 30);   // desk.js sets window.desk while it loads
  const m = mac();
  readySoon(m);
  route(m); addEventListener("hashchange", () => route(m));
  watchDrops(S, m); watchNotices(S, m);
  m.on("paste", (d) => paste(S, d));
  m.on("transcribe", (d) => { here = d?.state === "listening"; S.sync?.pull?.(); if (d?.state === "stopped") say(S, "Transcribing stopped on this Mac"); });
  document.addEventListener("click", (e) => transcribeClick(S, m, e), true);
}

// the first screen is drawn → the Mac fades the view in (no white flash)
function readySoon(m) {
  requestAnimationFrame(() => requestAnimationFrame(() => m.post({ type: "ready" }).catch(() => {})));
}

function route(m) {
  const k = location.hash.match(/class=([0-9a-f-]{36})/i);
  document.documentElement.toggleAttribute("data-mac-full", !!k);
  // the answer says whether this Mac is already transcribing (after a reload of the page)
  m.post({ type: "route", inClass: !!k, classId: k ? k[1] : null }).then((r) => { here = !!r?.listening; }).catch(() => {});
}

const say = (S, text) => (S.act?.toast || ((t) => console.info(t)))(text);

// ── transcribing on this Mac ─────────────────────────────────────────────────────────────────────────────────
let here = false;   // this Mac is transcribing the open lecture
export const macListeningHere = () => here;

async function transcribeClick(S, m, e) {
  const start = e.target.closest?.('[data-act="mac-transcribe"]');
  const pill = !start && here ? e.target.closest?.('[data-act="listening"]') : null;
  if (!start && !pill) return;
  e.preventDefault(); e.stopPropagation();
  const session = S.sync?.sessionId || S.session?.session_id;
  if (!session) return say(S, "Start a lecture first");
  if (pill && !confirm("Stop transcribing on this Mac?")) return;
  const btn = start || pill; btn.disabled = true;
  try {
    const r = await m.transcribe(session, !!start);
    here = r?.state === "listening" && !!r.here;
    const words = { someoneElse: `${r?.name || "A classmate"} is already transcribing`, offInClass: "Transcribing is off in this class",
      ended: "The lecture has ended", notAllowed: "You can't transcribe in this class", slowDown: "Slow down a little",
      failed: "Couldn't start transcribing — check the microphone in System Settings" }[r?.state];
    if (words) say(S, words);
  } catch { say(S, "Couldn't reach the Mac's transcriber"); }
  finally { btn.disabled = false; S.sync?.pull?.(); }
}

// ── ⌘V / drop from the Mac's pasteboard ──────────────────────────────────────────────────────────────────────
// Items: pictures and other files (base64, read by the Mac from the pasteboard or a Finder drag) and text. A drag says
// where it was let go (`at`, page points) so a file can land there on the whiteboard; `skipped` = files the Mac couldn't
// hand over (too big, a folder, a program).
function paste(S, d) {
  const files = [], texts = [];
  for (const it of d?.items || []) {
    if ((it.kind === "image" || it.kind === "file") && it.base64) {
      const bin = atob(it.base64), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      files.push(new File([bytes], it.name || (it.kind === "image" ? "Picture.png" : "File"), { type: it.type || (it.kind === "image" ? "image/png" : "application/octet-stream") }));
    } else if (it.kind === "text" && it.text?.trim()) texts.push(it.text);
  }
  if (files.length) S.act.dropFiles ? S.act.dropFiles(files, d?.at || null) : files.forEach((f) => S.act.dropImage(f));
  for (const t of texts) S.act.dropText(t);
  if (d?.skipped && !files.length && !texts.length) say(S, d.skipped === 1 ? "That file can't be shared (too big, a folder or a program)" : `${d.skipped} files can't be shared (too big, folders or programs)`);
}

// ── notifications: new drops by others, request activity ─────────────────────────────────────────────────────
function watchDrops(S, m) {
  let value = S.drops, primed = null;
  const seen = new Set();
  Object.defineProperty(S, "drops", {
    configurable: true, enumerable: true,
    get: () => value,
    set(v) {
      value = v;
      const cls = S.cls?.class_id; if (!cls || !Array.isArray(v)) return;
      if (primed !== cls) { primed = cls; seen.clear(); v.forEach((d) => seen.add(d.drop_id)); return; }   // the class's first load
      for (const d of v) {
        if (seen.has(d.drop_id)) continue; seen.add(d.drop_id);
        if (d.mine || d.practice || d.dropped_by?.user_id === S.be?.uid) continue;   // a practice's made-up classmates: never a notification
        const who = d.dropped_by?.name || "A classmate", what = d.item?.title || { screenshot: "a picture", link: "a link", note: "a note" }[d.item?.kind] || "something";
        m.notify({ kind: "drop", classId: cls, key: d.drop_id, title: S.cls?.name || "Class", body: `${who} added ${what}` }).catch(() => {});
      }
    },
  });
}

function watchNotices(S, m) {
  let ch = S.ch, off = null;
  const hook = (c) => { off?.(); off = c?.onNotice?.((p) => {
    if (p?.kind !== "request" || !p.id || !S.cls) return;
    m.notify({ kind: "request", classId: S.cls.class_id, key: `${p.id}:${Math.floor(Date.now() / 60e3)}`, title: S.cls.name, body: "New activity in Requests" }).catch(() => {});
  }) || null; };
  hook(ch);
  Object.defineProperty(S, "ch", { configurable: true, enumerable: true, get: () => ch, set(v) { ch = v; hook(v); } });
}
