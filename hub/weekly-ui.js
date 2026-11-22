// Class Hub build 3 · "What you missed this week", for the class rep to paste into the course WhatsApp group.
// The rep (the course owner or a helper; anyone in the made-up demo) sees:
//   - on Sunday and Monday, a quiet card on the course: "This week's text for the group" (gone once copied that week);
//   - always, More → "This week's text for WhatsApp…".
// The sheet shows the text as WhatsApp will (bold first line), Hebrew first with English one tap away, and
// "Copy for WhatsApp" (+ "Open WhatsApp" on a phone). Nothing is sent by Stash: the rep pastes it.
// The text itself is built by weekly.js (pure, unit-tested) from the items this page already holds.
import { weeklyText, previewHTML, pasteDay } from "./weekly.js";

const SITE = "https://ymichelson.github.io/stash-releases/";
const HE = {
  "This week's text for WhatsApp": "הטקסט השבועי ל־WhatsApp",
  "This week's text for WhatsApp…": "הטקסט השבועי ל־WhatsApp…",
  "This week's text for the group": "הטקסט של השבוע לקבוצה",
  "What the class missed, ready to paste into the course WhatsApp": "מה הכיתה פספסה, מוכן להדבקה בקבוצת ה־WhatsApp של הקורס",
  "Paste it into the course group. Stash sends nothing by itself.": "מדביקים בקבוצה של הקורס. Stash לא שולח כלום בעצמו.",
  "Copy for WhatsApp": "העתקה ל־WhatsApp", "Open WhatsApp": "פתיחת WhatsApp", "Copied": "הועתק",
  "Copied. Paste it into the course group.": "הועתק. מדביקים בקבוצה של הקורס.",
  "Only the course owner and helpers make the weekly text.": "רק צוות הקורס מכין את הטקסט השבועי.",
  "Text language": "שפת הטקסט",
};

/** ISO-like week key (Sunday-start), so the card hides for the rest of the week once the text was copied. */
export const weekKey = (d = new Date()) => { const s = new Date(d); s.setHours(0, 0, 0, 0); s.setDate(s.getDate() - s.getDay()); return s.toISOString().slice(0, 10); };

export function startWeekly(hub) {
  const { S, esc, ic, say, render, course, openPanel, head, $, LIVE } = hub;
  const he = hub.lang === "he", T = s => (he ? HE[s] ?? s : s);
  const canSend = c => !!c && (!LIVE || ["owner", "helper"].includes(c.myRole));
  const store = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const keep = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private window: the card just stays */ } };
  let lang = "he", text = "";

  const style = document.createElement("style");
  style.textContent = `
  .wk-card { display:flex; align-items:center; gap:12px; width:100%; margin:12px 0 0; padding:14px; border:0; border-radius:14px;
    background:var(--sheet); box-shadow:0 2px 8px rgb(var(--shade-rgb) / .07), 0 0 0 1px var(--hair); color:var(--ink); text-align:start; font:inherit; cursor:pointer; }
  .wk-card:active { transform:scale(.985); } .wk-card .ic { display:grid; place-items:center; flex:none; width:36px; height:36px; border-radius:10px; background:var(--well); }
  .wk-card b { display:block; font:500 15px/1.3 var(--font); } .wk-card small { display:block; margin-top:2px; font-size:12.5px; color:var(--ink2); }
  .folio .wk-card { width:calc(100% - 8px); margin:12px 4px 0; }
  .wk-seg { display:inline-flex; gap:2px; margin:0 0 12px; padding:2px; border-radius:9px; background:var(--well); }
  .wk-seg button { height:30px; padding:0 14px; border:0; border-radius:7px; background:none; color:var(--ink2); font:500 13px/1 var(--font); }
  .wk-seg button[aria-pressed="true"] { background:var(--sheet); color:var(--ink); box-shadow:0 1px 3px rgb(var(--shade-rgb) / .12); }
  .wk-bubble { padding:12px 14px; border-radius:12px 12px 12px 4px; background:var(--well); font-size:15px; line-height:1.5; white-space:pre-wrap; overflow-wrap:anywhere; user-select:text; }
  .wk-bubble[dir="rtl"] { border-radius:12px 12px 4px 12px; }
  .wk-bubble b { font-weight:600; }
  .wk-note { display:flex; gap:8px; align-items:center; margin:12px 0 16px; color:var(--ink2); font-size:13px; line-height:1.4; }
  .wk-acts { display:flex; gap:8px; } .wk-acts .btn { flex:1; justify-content:center; }`;
  document.head.append(style);

  const itemsOf = c => [...(c.items || []), ...(c.files || [])].filter(i => !i.sending && i.uploading == null);
  const linkOf = c => (LIVE && c.inviteUrl) || `${SITE}j/?c=${c.invite || ""}`;
  // The made-up courses have no dates on their items: "this week" there is the current week's things.
  const demoAt = (c, i) => new Date(Date.now() - ((c.week - (i.week ?? c.week)) * 7 + 1) * 864e5).toISOString();
  const build = c => weeklyText({ course: c.name, link: linkOf(c), lang, requests: hub.requests?.openFor(c) ?? [],
    items: itemsOf(c).map(i => (i.createdAt ? i : { ...i, createdAt: demoAt(c, i) })) });

  function draw() {
    const c = course(), p = $(".panel.wk-panel"); if (!c || !p) return;
    text = build(c);
    $(".wk-bubble", p).innerHTML = previewHTML(text, esc);
    $(".wk-bubble", p).setAttribute("dir", lang === "he" ? "rtl" : "ltr");
    $(".wk-bubble", p).setAttribute("lang", lang);
    p.querySelectorAll("[data-wk-lang]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.wkLang === lang)));
    const wa = $("[data-act='wk-wa']", p); if (wa) wa.href = `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  async function open(from) {
    const c = course(); if (!c) return;
    if (!canSend(c)) { say(`<span>${esc(T("Only the course owner and helpers make the weekly text."))}</span>`, 5000); return; }
    lang = "he";
    openPanel(`${head(T("This week's text for WhatsApp"))}<div class="p-body">
      <div class="wk-seg" role="group" aria-label="${T("Text language")}"><button data-act="wk-lang" data-wk-lang="he" lang="he">עברית</button><button data-act="wk-lang" data-wk-lang="en" lang="en">English</button></div>
      <div class="wk-bubble" aria-live="polite"></div>
      <p class="wk-note">${ic("lock", "s")}<span>${T("Paste it into the course group. Stash sends nothing by itself.")}</span></p>
      <div class="wk-acts"><button class="btn primary" data-act="wk-copy">${ic("copy", "s")}<span>${T("Copy for WhatsApp")}</span></button>${hub.phone() ? `<a class="btn" data-act="wk-wa" href="#" target="_blank" rel="noopener noreferrer">${ic("chat", "s")}<span>${T("Open WhatsApp")}</span></a>` : ""}</div></div>`,
      { w: 460, label: T("This week's text for WhatsApp"), from, cls: "wk-panel" });
    draw();
    if (LIVE && !c.inviteUrl && hub.live?.loadInvite) { await hub.live.loadInvite(c).catch(() => {}); draw(); }
  }

  function done(c) { keep(`stash.weekly.${c.id}`, weekKey()); render(); }
  async function copy(btn) {
    const c = course(); if (!c) return;
    try { await navigator.clipboard.writeText(text); }
    catch { const r = document.createRange(); r.selectNodeContents($(".wk-bubble")); getSelection().removeAllRanges(); getSelection().addRange(r); document.execCommand?.("copy"); }
    btn.querySelector("span").textContent = T("Copied");
    say(`<span>${ic("check", "s")}</span><span>${esc(T("Copied. Paste it into the course group."))}</span>`, 4000);
    done(c);
  }

  hub.hooks.weeklyCard = c => {
    if (!canSend(c) || !itemsOf(c).length && !LIVE) return "";
    if (!(pasteDay() || new URLSearchParams(location.search).get("show") === "weekly")) return "";
    if (store(`stash.weekly.${c.id}`) === weekKey()) return "";
    return `<button class="wk-card" data-act="weekly"><span class="ic">${ic("chat")}</span><span><b>${T("This week's text for the group")}</b><small>${T("What the class missed, ready to paste into the course WhatsApp")}</small></span></button>`;
  };

  document.addEventListener("click", e => {
    const a = e.target.closest("[data-act]"); if (!a) return;
    switch (a.dataset.act) {
      case "weekly": open(a); break;
      case "wk-lang": lang = a.dataset.wkLang === "en" ? "en" : "he"; draw(); break;
      case "wk-copy": copy(a); break;
      case "wk-wa": { const c = course(); if (c) done(c); break; }   // the link itself opens WhatsApp
    }
  });

  hub.weekly = { open, canSend, text: c => build(c) };
  if (S && render) render();
}
