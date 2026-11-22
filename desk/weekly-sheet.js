// Class Hub build 3 on the web desk: "This week's text for WhatsApp", for the class rep (owner or helper).
// The same text as the phone hub (../hub/weekly.js): the week's things from ch_items, copies folded by ch_item_groups,
// the rep's own invite link at the end. Hebrew first, English one tap away; "Copy for WhatsApp". Nothing is sent.
import { weeklyText, weekFromApi, previewHTML } from "../hub/weekly.js";

const style = `
.wk-sheet .wk-seg { display: inline-flex; gap: 2px; margin: 0 0 var(--s-m); padding: 2px; border-radius: var(--r-s); background: var(--well); }
.wk-sheet .wk-seg button { height: 26px; padding: 0 var(--s-m); border: 0; border-radius: var(--r-xs); background: none; color: var(--ink-2); font: 500 12px/1 var(--font); cursor: pointer; }
.wk-sheet .wk-seg button[aria-pressed="true"] { background: var(--surface); color: var(--ink); box-shadow: var(--float); }
.wk-sheet .wk-bubble { min-height: 110px; border-radius: var(--r-m); background: var(--well); padding: var(--s-m) var(--s-l); margin-bottom: var(--s-l);
  font-size: 14px; line-height: 21px; overflow-wrap: anywhere; user-select: text; }
.wk-sheet .wk-bubble b { font-weight: 600; }
.wk-sheet .wk-bubble.loading { color: var(--ink-3); }`;

export const canSendWeekly = (cls) => cls?.role === "owner" || cls?.role === "helper";

export async function weeklySheet({ S, h, esc, toast }) {
  if (!document.getElementById("wk-style")) document.head.append(Object.assign(document.createElement("style"), { id: "wk-style", textContent: style }));
  let lang = "he", text = "", items = null, link = "", requests = [];
  const sc = h(`<div class="scrim open wk-sheet" role="dialog" aria-modal="true" aria-label="This week's text for WhatsApp"><div class="sheet">
    <h4>This week’s text for WhatsApp</h4>
    <p>What the class missed this week, ready to paste into the course group. Stash sends nothing by itself.</p>
    <div class="wk-seg" role="group" aria-label="Text language"><button data-l="he" lang="he">עברית</button><button data-l="en" lang="en">English</button></div>
    <div class="wk-bubble loading" aria-live="polite">Reading this week…</div>
    <div style="display:flex;gap:var(--s-s);justify-content:flex-end"><button class="btn secondary" data-x="no">Done</button><button class="btn primary" data-x="copy" disabled>Copy for WhatsApp</button></div></div></div>`);
  document.body.append(sc);
  const bubble = sc.querySelector(".wk-bubble"), copyBtn = sc.querySelector('[data-x="copy"]');
  const draw = () => {
    sc.querySelectorAll("[data-l]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.l === lang)));
    if (!items) return;
    text = weeklyText({ course: S.cls.name, link, items, requests, lang });
    bubble.classList.remove("loading");
    bubble.innerHTML = previewHTML(text, esc);
    bubble.setAttribute("dir", lang === "he" ? "rtl" : "ltr"); bubble.setAttribute("lang", lang);
    copyBtn.disabled = false;
  };
  sc.addEventListener("click", async (e) => {
    const l = e.target.closest("[data-l]")?.dataset.l; if (l) { lang = l; draw(); return; }
    const x = e.target.closest("[data-x]")?.dataset.x;
    if (x === "no" || e.target === sc) sc.remove();
    if (x === "copy") {
      try { await navigator.clipboard.writeText(text); toast("Copied. Paste it into the course group."); sc.remove(); }
      catch { const r = document.createRange(); r.selectNodeContents(bubble); getSelection().removeAllRanges(); getSelection().addRange(r); toast("Press ⌘C to copy"); }
    }
  });
  draw();
  try {
    const [inv, week, rq] = await Promise.all([
      S.be.call("ch_invite", { p_class: S.cls.class_id }).catch(() => ({})),
      weekFromApi(S.be.call, S.cls.class_id),
      S.be.call("ch_requests", { p_class: S.cls.class_id }).catch(() => null),   // build 8: open requests get a line
    ]);
    requests = (rq?.requests || []).filter((r) => r.state === "open");
    const code = inv?.link_code || inv?.code || "";
    link = inv?.url || `${location.origin}${location.pathname.replace(/[^/]*$/, "")}desk.html?c=${encodeURIComponent(code)}${S.cfg?.linkParam || ""}`;
    items = week; draw();
  } catch (e) {
    bubble.textContent = "Couldn't read this week. Try again in a moment.";
  }
}
