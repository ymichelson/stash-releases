// Ask Stash's answer card on the r3 desk: a bubble over the Stash bar (the same place and motion family as Catch me up),
// only for the person asking. Inside the Mac app the built-in AI answers on this Mac (smart/ask.js); on the plain website
// the bar says calmly that Ask works in the Mac app and nothing pretends to work.
//
// Doing things with an answer is a row of buttons under it — nothing changes until you click (J11):
//   Keep on my desktop            a private note beside the whiteboard (only you see it; saved on this computer)
//   Put on the class whiteboard   a note everyone in the class sees (the button says so)
//   study list / summary          one private list note, or one class note per line
//   Copy
// "Tidy my desktop", "Catch me up" and "Recap" are the desk's own buttons: the bubble offers them, the desk does them.
import { askIntent, askLang, modeFor, deskContext, parseList, proposals, askMac, canAsk, ASK_WORDS } from "./smart/ask.js";

export function createAsk({ S, h, $, esc, icon, toast, sphere, stamp, bounds }) {
  if (!document.querySelector("link[data-ask]")) {
    const l = Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL("./ask.css", import.meta.url).href });
    l.dataset.ask = "1"; document.head.append(l);
  }
  // the mock server's demo (&demo) answers its one sample question from a recording (smart-board.js demoAnswer), so the
  // demo shows the real path; everywhere else Ask needs the Mac app
  const qs = new URLSearchParams(location.search), demo = qs.get("backend") === "mock" && qs.has("demo") && !canAsk();
  const on = canAsk() || demo;
  let run = 0;   // the latest question; late words for an older one are dropped

  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  function close() {
    const b = $(".r3-ask"); if (!b) return; run++;
    if (reduce()) return b.remove();
    b.animate([{ opacity: 1 }, { opacity: 0, transform: "translate(-50%, 6px)" }], { duration: 160, easing: "ease-in" }).finished.then(() => b.remove(), () => b.remove());
  }
  function card(title) {
    $(".r3-bubble")?.remove(); $(".r3-ask")?.remove();
    const b = h(`<div class="r3-bubble r3-ask" role="dialog" aria-label="Ask Stash"><div class="hd"><span class="sph" aria-hidden="true"></span><b>Ask Stash</b>
      <span class="only">${icon("lock", "xs")}Only you</span><button class="iconbtn" data-ask="close" aria-label="Close">${icon("close", "s")}</button></div>
      <p class="ask-q" dir="auto">${esc(title)}</p><div class="a" dir="auto" aria-live="polite"></div><div class="do"></div><p class="fine"></p></div>`);
    const sp = sphere(20); $(".sph", b).append(sp.cv);
    b.addEventListener("click", (e) => { if (e.target.closest('[data-ask="close"]')) close(); });
    b.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } });
    ($(".r3-stage") || document.body).append(b);
    if (!reduce()) b.animate([{ opacity: 0, transform: "translate(-50%, 10px) scale(.98)" }, { opacity: 1, transform: "translateX(-50%)" }], { duration: 260, easing: "cubic-bezier(.2, .9, .3, 1.1)" });
    return { b, sp };
  }

  // the desk's own chores: offered, never done by themselves
  function chore(intent, q) {
    const { b } = card(q);
    const w = { tidy: ["Puts your windows and icons back in their places. The class whiteboard isn't touched.", "tidy", "Tidy my desktop", "layout"],
      catchup: ["What was said and dropped in the last 5 minutes, just for you.", "catchup", "Catch me up", "clock"],
      recap: ["The lecture's recap, with its times.", "recap", "Open the recap", "note"] }[intent];
    $(".a", b).textContent = w[0];
    $(".do", b).append(h(`<button type="button" class="btn primary" data-r3="${w[1]}">${icon(w[3], "s")}${esc(w[2])}</button>`));
    $(".do button", b).addEventListener("click", () => setTimeout(() => $(".r3-ask")?.remove(), 0));
    $(".do button", b).focus({ preventScroll: true });
  }

  /** Ask a question (from the Stash bar, the transcript's menu, the selection bar). `focus`: text the student pointed at. */
  async function ask(question, { focus = "" } = {}) {
    const q = String(question || "").trim(); if (!q) return;
    if (!on) return toast(ASK_WORDS.web);
    const intent = askIntent(q), mode = modeFor(intent);
    if (!mode) return chore(intent, q);
    const ctx = deskContext({ lines: S.lines || [], objs: S.cv?.C.objs || [] }, { stamp });
    const { b, sp } = card(q);
    const a = $(".a", b), mine = ++run;
    if (!ctx.lines.length && !ctx.board.length && !focus) { a.textContent = ASK_WORDS.empty; return; }
    // J24: a plain question about the lecture is answered ON the board: Stash's sphere points at what it read and writes
    // the answer beside it, only for you (smart-board.js answer). The bubble just says it's thinking meanwhile.
    const onBoard = intent === "answer" && !focus && !!S.smart?.answer && !!S.smart.state?.board?.chapters.length;
    a.classList.add("thinking"); a.textContent = "Thinking on this Mac…"; sp.work();
    const r = demo ? await S.smart.demoAnswer(q)
      : await askMac({ mode, lang: askLang(q), question: q, lines: ctx.lines, board: ctx.board, focus },
        (t) => { if (mine === run && !onBoard) { a.classList.remove("thinking"); a.textContent = t; } });
    sp.done();
    if (mine !== run || !b.isConnected) return;
    a.classList.remove("thinking");
    if (r.error) { a.textContent = demo ? "This demo answers one sample question. In the Stash app on a Mac, Stash answers anything about the lecture." : ASK_WORDS[r.error] || ASK_WORDS.busy; a.classList.add("err"); return; }
    if (onBoard) { close(); if (await S.smart.answer({ q, text: r.text })) return;
      const nb = card(q).b; $(".a", nb).textContent = r.text; $(".fine", nb).textContent = "Written by Stash's AI on this Mac from the transcript and the board. Nothing was sent. Check it against the lecture."; return offer(nb, intent, r.text, q); }
    a.textContent = r.text;
    $(".fine", b).textContent = "Written by Stash's AI on this Mac from the transcript and the board. Nothing was sent. Check it against the lecture.";
    offer(b, intent, r.text, q);
  }

  function offer(b, intent, text, q) {
    const row = $(".do", b);
    for (const p of proposals(intent, text)) {
      const btn = h(`<button type="button" class="btn ${p.shared ? "" : "primary"}" data-p="${p.kind}">${p.shared ? icon("people", "s") : p.kind === "copy" ? icon("paste", "s") : p.kind === "ask-study" ? "" : icon("lock", "s")}${esc(p.label)}</button>`);
      if (p.shared) btn.title = "Everyone in the class sees it";
      btn.addEventListener("click", () => act(p, text, q, btn));
      row.append(btn);
    }
    row.querySelector("button")?.focus({ preventScroll: true });
  }

  // ── doing it (only after the click) ────────────────────────────────────────────────────────────────────────
  const note = (text, scope, x, y, w = 220, hgt = 180) => ({ id: crypto.randomUUID(), type: "sticky", x: Math.round(x), y: Math.round(y), w, h: hgt,
    text: text.slice(0, 600), fill: scope === "me" ? "butter" : "sky", scope, by: S.me?.name || "You" });
  // my desktop: to the left of everything (the whiteboard and the icons stay where they are)
  function besideDesk(n) {
    const bx = bounds?.() || { x: 0, y: 0, w: 0, h: 0 };
    const mine = (S.cv?.C.objs || []).filter((o) => o.scope === "me" && o.type === "sticky" && o.x < bx.x + 1);
    return { x: bx.x - 260, y: bx.y + mine.length * 30 + (n || 0) };
  }
  function viewCentre() {
    const r = ($(".surface") || document.body).getBoundingClientRect();
    return S.cv.toWorld(r.left + r.width / 2, r.top + r.height / 2);
  }
  async function act(p, text, q, btn) {
    const items = parseList(text);
    if (p.kind === "copy") return navigator.clipboard?.writeText(text).then(() => toast("Copied"), () => toast("Couldn't copy"));
    if (p.kind === "ask-study") return ask("Make a study list from this lecture");
    if (!S.cv) return;
    if (p.kind === "note-me" || p.kind === "list-me") {
      const body = p.kind === "list-me" ? items.map((t) => `• ${t}`).join("\n") : text;
      const at = besideDesk(), o = S.cv.add(note(body, "me", at.x, at.y, 240, p.kind === "list-me" ? 60 + items.length * 34 : 180), "Keep on my desktop");
      done(btn, "On your desktop"); S.cv.fitTo?.([o], { pad: 120, ms: reduce() ? 0 : 420 });
      return toast("Kept on your desktop. Only you see it. ⌘Z undoes it.");
    }
    if (p.kind === "note-class") {
      const c = viewCentre(); S.cv.add(note(text, "class", c.x - 110, c.y - 90), "Note from Ask Stash");
      done(btn, "On the whiteboard"); return toast("Put on the class whiteboard. ⌘Z undoes it.");
    }
    if (p.kind === "list-class") {
      const c = viewCentre(), cols = Math.min(4, items.length), before = S.cv.begin();
      items.forEach((t, i) => S.cv.C.objs.push(note(t, "class", c.x - (cols * 190) / 2 + (i % cols) * 190, c.y - 80 + Math.floor(i / cols) * 170, 170, 150)));
      S.cv.drawAll(); S.cv.commit(before, "Notes from Ask Stash");
      done(btn, "On the whiteboard"); return toast(`Put ${items.length} notes on the class whiteboard. ⌘Z undoes it.`);
    }
  }
  const done = (btn, words) => { btn.disabled = true; btn.innerHTML = `${icon("check", "s")}${esc(words)}`; };

  /** The selection bar's Ask: what's selected becomes the thing pointed at. */
  function about(list = []) {
    const focus = list.map((o) => o.type === "pin" ? (o.item?.title || o.item?.body || "") : (o.text || "")).filter(Boolean).join("\n").slice(0, 1200);
    if (!on) return toast(ASK_WORDS.web);
    const { b } = card(focus ? "About what you selected" : "About the board");
    $(".a", b).textContent = "What would you like to know?";
    for (const [label, q] of [["Explain this", "Explain this simply"], ["Where in the lecture?", "When was this said in the lecture, and what was said around it?"], ["Make a study list", "Make a study list from this"]]) {
      const btn = h(`<button type="button" class="btn">${esc(label)}</button>`);
      btn.addEventListener("click", () => ask(q, { focus })); $(".do", b).append(btn);
    }
    $(".do button", b)?.focus({ preventScroll: true });
  }

  /** Put a text on the class whiteboard as a note everyone sees (the board's "Share" on a private answer). */
  function share(text) {
    if (!S.cv) return false;
    const c = viewCentre(); S.cv.add(note(text, "class", c.x - 110, c.y - 90), "Shared an answer from Ask Stash");
    toast("Shared with the class. ⌘Z undoes it."); return true;
  }
  return { on, ask, about, close, share };
}
