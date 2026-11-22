// Class Hub build 6 · the dates card on the phone (classhub/research/STUDENT-NEEDS-2026-11.md row 6, DECISIONS J13–J19).
// On the course page, everyone sees:
//   "Next  ·  Quiz 2  ·  Mon 14 Dec · 9:00 · Hall 2           in 22 days"  + the next two after it, and "All dates".
//   The day before a date, the card leads with the reminder: "Tomorrow: Quiz 2 · 9:00 · Hall 2"  [Copy for WhatsApp].
//   (On the page only: no push service. Copy for WhatsApp puts one bold line per date on the clipboard to paste.)
// The class rep (the owner or a helper; anyone in the made-up demo) pastes the syllabus once: "Add the exam dates" →
// paste → Stash finds every exam, quiz and due date, Moed A and B too (syllabus.js, the Mac's twin rules) → tick → Add.
// Pasting again moves a date instead of doubling it. Server: ch_dates / ch_dates_save / ch_date_delete
// (classhub/db/migrations/1410_hub_dates.sql) over the course calendar; before that migration the page reads and writes
// the same calendar through the old calls. Days are Israel days (classdates.js, Asia/Jerusalem).
// Its own module so the phone restyle (site/hub on cloud/phone-hub-look) can move it without touching hub.js: tokens only.
import { rowsOf, card, toSave, fromSyllabus, reminderText, dayLabel, timeLabel, countdown, upcoming } from "./classdates.js";

const HE = {
  "Next": "הבא", "All dates": "כל התאריכים", "Exam": "מבחן", "Due": "הגשה", "Tomorrow": "מחר",
  "Copy for WhatsApp": "העתקה ל־WhatsApp", "Copied": "הועתק", "Copied. Paste it into the course group.": "הועתק. מדביקים בקבוצה של הקורס.",
  "Add the exam dates": "הוספת תאריכי המבחנים",
  "Paste the syllabus once. Stash finds every exam, quiz and due date, Moed A and B too.": "מדביקים את הסילבוס פעם אחת. Stash מוצא כל מבחן, בוחן והגשה, גם מועד א׳ ו־ב׳.",
  "Paste the syllabus": "הדבקת הסילבוס", "Paste the syllabus again": "הדבקת הסילבוס מחדש",
  "Paste the whole syllabus, or just the dates. Nothing is added until you tap Add.": "מדביקים את כל הסילבוס, או רק את התאריכים. שום דבר לא נוסף עד שלוחצים על „הוספה”.",
  "Find the dates": "חיפוש תאריכים", "No exam or due dates found. Paste the part with the dates.": "לא נמצאו מבחנים או הגשות. אפשר להדביק את החלק עם התאריכים.",
  "Tick what’s right.": "מסמנים מה נכון.", "Everyone in the course sees these dates.": "כל הקורס רואה את התאריכים האלה.",
  "Added": "נוספו", "Couldn’t add the dates. Try again in a minute.": "לא הצלחנו להוסיף את התאריכים. כדאי לנסות שוב בעוד דקה.",
  "Only the course owner and helpers add dates.": "רק צוות הקורס מוסיף תאריכים.", "Remove": "הסרה", "Removed.": "הוסר.",
  "Day by day, in Israel time.": "לפי שעון ישראל.", "Back": "חזרה",
};

export function startClassDates(hub) {
  const { S, esc, ic, say, render, course, openPanel, head, $, LIVE } = hub;
  const he = hub.lang === "he", T = s => (he ? HE[s] ?? s : s), lang = he ? "he" : "en";
  const cache = new Map();   // class id → { at, rows, canEdit } from ch_dates (or the calendar, before 1410)
  let found = null;          // the paste sheet's rows

  const style = document.createElement("style");
  style.textContent = `
  @font-face { font-family:"Stash Rubik"; src:url("vendor/fonts/rubik-hebrew-wght-5.3.0.woff2") format("woff2"); font-weight:300 900; font-display:swap;
    unicode-range:U+0590-05FF, U+200C-2010, U+20AA, U+25CC, U+FB1D-FB4F; }
  .cd-card, .cd-panel { --cd-font:var(--font); }
  .cd-card:lang(he), .cd-panel:lang(he), [lang="he"] .cd-card, [lang="he"] .cd-panel { --cd-font:"Rubik", "Stash Rubik", var(--font); }
  .cd-card { margin:12px 0 0; border-radius:14px; background:var(--sheet); box-shadow:var(--shadow-sheet), 0 0 0 1px var(--hair); overflow:hidden; font-family:var(--cd-font); }
  .folio .cd-card { margin:12px 4px 0; }
  .cd-rem { position:relative; display:flex; align-items:center; gap:10px; padding:12px 14px 12px 18px; background:var(--well); }
  [dir="rtl"] .cd-rem { padding:12px 18px 12px 14px; }
  .cd-rem::before { content:""; position:absolute; inset-inline-start:8px; top:12px; bottom:12px; width:3px; border-radius:2px; background:var(--coral); }
  .cd-rem .i { flex:none; color:var(--ink2); }
  .cd-rem p { flex:1; min-width:0; margin:0; font:500 14px/1.35 var(--cd-font); overflow-wrap:anywhere; }
  .cd-rem p small { display:block; font-weight:400; font-size:12.5px; color:var(--ink2); }
  .cd-rem .btn { flex:none; }
  .cd-next { display:flex; align-items:flex-end; gap:12px; width:100%; padding:14px; border:0; background:none; color:var(--ink); text-align:start; font:inherit; cursor:pointer; }
  .cd-next:active { background:var(--sheet-hover); }
  .cd-next .w { flex:1; min-width:0; }
  .cd-next .l { display:block; font:500 12px/1.2 var(--cd-font); color:var(--ink2); }
  .cd-next b { display:block; margin-top:3px; font:600 19px/1.25 var(--cd-font); overflow-wrap:anywhere; }
  .cd-next .s { display:block; margin-top:3px; font:400 13.5px/1.35 var(--cd-font); color:var(--ink2); }
  .cd-count { flex:none; padding:5px 10px; border-radius:999px; background:var(--well); font:600 13px/1.2 var(--cd-font); white-space:nowrap; font-variant-numeric:tabular-nums; }
  .cd-count.soon { box-shadow:inset 0 0 0 1.5px var(--coral); }
  .cd-later { margin:0; padding:0 14px 4px; list-style:none; }
  .cd-later li.quiet { font-size:13px; color:var(--ink2); }   /* Moed B after Moed A: still there, quieter */
  .cd-later li, .cd-all li { display:flex; align-items:baseline; gap:10px; padding:9px 0; border-top:1px solid var(--hair); font:400 14px/1.35 var(--cd-font); }
  .cd-later li span:first-child, .cd-all li .t { flex:1; min-width:0; overflow-wrap:anywhere; }
  .cd-later li span:last-child, .cd-all li .d { flex:none; color:var(--ink2); font-size:13px; font-variant-numeric:tabular-nums; }
  .cd-foot { display:flex; padding:2px 6px 6px; } .cd-foot .linkbtn { padding:8px; }
  .cd-add { display:flex; align-items:center; gap:12px; width:100%; padding:14px; border:0; background:none; color:var(--ink); text-align:start; font:inherit; cursor:pointer; }
  .cd-add .ic { display:grid; place-items:center; flex:none; width:36px; height:36px; border-radius:10px; background:var(--well); }
  .cd-add b { display:block; font:500 15px/1.3 var(--cd-font); } .cd-add small { display:block; margin-top:2px; font:400 12.5px/1.4 var(--cd-font); color:var(--ink2); }
  .cd-panel { font-family:var(--cd-font); }
  .cd-panel p.cd-intro { margin:0 0 12px; color:var(--ink2); font-size:14px; line-height:1.5; }
  .cd-panel textarea { width:100%; min-height:180px; padding:12px; border:0; border-radius:12px; background:var(--well); color:var(--ink); font:400 15px/1.5 var(--cd-font); resize:vertical; }
  .cd-panel textarea:focus-visible { outline:2px solid var(--focus); outline-offset:1px; }
  .cd-acts { display:flex; gap:8px; margin-top:14px; } .cd-acts .btn { flex:1; justify-content:center; }
  .cd-err { margin:10px 0 0; color:var(--ink2); font-size:13px; line-height:1.45; }
  .cd-all { margin:0; padding:0; list-style:none; } .cd-all li:first-child { border-top:0; }
  .cd-all li .k { flex:none; min-width:48px; color:var(--ink2); font-size:12.5px; }
  .cd-all .x { flex:none; align-self:center; display:grid; place-items:center; width:36px; height:36px; margin-inline-end:-8px; border:0; border-radius:9px; background:none; color:var(--ink2); }
  .cd-row { display:flex; align-items:center; gap:12px; padding:10px 0; border-top:1px solid var(--hair); }
  .cd-row:first-child { border-top:0; }
  .cd-row input { flex:none; width:22px; height:22px; margin:0; accent-color:var(--primary); }
  .cd-row .w { flex:1; min-width:0; } .cd-row b { display:block; font:500 15px/1.3 var(--cd-font); overflow-wrap:anywhere; }
  .cd-row small { display:block; margin-top:2px; font:400 13px/1.35 var(--cd-font); color:var(--ink2); }
  .cd-row.off .w { opacity:.5; }
  .cd-note { display:flex; gap:8px; align-items:center; margin:12px 0 0; color:var(--ink2); font-size:13px; line-height:1.4; }`;
  document.head.append(style);

  const canEdit = c => !!c && (cache.get(c.id)?.canEdit ?? (!LIVE || ["owner", "helper"].includes(c.myRole)));

  // The made-up courses: their calendar rows and their dated sheets ("Exam · Thu 9:00").
  function demoRows(c) {
    const r = hub.essRows ? hub.essRows(c) : { events: [], materials: [] };
    const isExam = t => /(?<![a-z])(exam|quiz|midterm|test|moed)(?![a-z])|מבחן|בוחן|מועד/i.test(t);
    return rowsOf([...r.events, ...r.materials.map(m => ({ id: m.id, kind: isExam(m.due_title || m.title) ? "exam" : "deadline",
      title: String(m.due_title || m.title).split(" · ")[0], starts_at: m.due_at, all_day: false }))]);
  }
  const rowsFor = c => (LIVE ? cache.get(c.id)?.rows ?? rowsOf(c.events || []) : demoRows(c));

  async function load(c, force = false) {
    if (!LIVE || !c?.id || !hub.live?.backend) return;
    const have = cache.get(c.id);
    if (!force && have && Date.now() - have.at < 120_000) return;
    cache.set(c.id, { ...(have || {}), at: Date.now() });   // one call at a time
    try {
      const r = await hub.live.backend.ch("ch_dates", c.id);
      cache.set(c.id, { at: Date.now(), rows: rowsOf(r?.dates || []), canEdit: !!r?.can_edit });
    } catch (e) {
      if (!e.missing) { cache.delete(c.id); return; }   // the server before 1410: the calendar the page already holds
      cache.set(c.id, { at: Date.now(), rows: null });
    }
    if (course()?.id === c.id) render();
  }

  const kindWord = r => T(r.kind === "deadline" ? "Due" : "Exam");
  const whenWords = r => [dayLabel(r.at, { lang }), timeLabel(r), r.place].filter(Boolean).join(" · ");

  hub.hooks.classDatesCard = c => {
    if (!c) return "";
    load(c);
    const rows = rowsFor(c), k = card(rows, { lang });
    if (!k.next && !k.later.length) return canEdit(c) && (c.items?.length || c.files?.length || LIVE)
      ? `<div class="cd-card"><button class="cd-add" data-act="cd-paste"><span class="ic">${ic("cal")}</span><span><b>${T("Add the exam dates")}</b><small>${T("Paste the syllabus once. Stash finds every exam, quiz and due date, Moed A and B too.")}</small></span></button></div>` : "";
    const rem = k.tomorrow.length ? `<div class="cd-rem" role="note">${ic("bell", "s")}<p>${k.tomorrow.map(r => `${T("Tomorrow")}: <bdi>${esc(r.title)}</bdi>`).join("<br>")}<small>${esc([timeLabel(k.tomorrow[0]), k.tomorrow[0].place].filter(Boolean).join(" · ") || dayLabel(k.tomorrow[0].at, { lang }))}</small></p>
      <button class="btn" data-act="cd-copy">${ic("copy", "s")}<span>${T("Copy for WhatsApp")}</span></button></div>` : "";
    const later = k.later.slice(0, 2);
    return `<section class="cd-card" aria-label="${esc(k.line || T("All dates"))}">${rem}
      ${k.next ? `<button class="cd-next" data-act="cd-all"><span class="w"><span class="l">${T("Next")} · ${kindWord(k.next)}</span><b dir="auto">${esc(k.next.title)}</b><span class="s">${esc(whenWords(k.next))}</span></span>
        <span class="cd-count ${k.days <= 7 ? "soon" : ""}">${esc(k.count)}</span></button>` : ""}
      ${later.length ? `<ul class="cd-later">${later.map(r => `<li${r.quiet ? ' class="quiet"' : ""}><span dir="auto">${esc(r.title)}</span><span>${esc(dayLabel(r.at, { lang }))}</span></li>`).join("")}</ul>` : ""}
      ${k.later.length > 2 || canEdit(c) ? `<div class="cd-foot"><button class="linkbtn" data-act="cd-all">${T("All dates")}</button></div>` : ""}</section>`;
  };
  /** While the card shows a next date, the Essentials strip keeps only "Next class" (no second "Next exam"). */
  hub.hooks.datesOwn = c => !!c && !!card(rowsFor(c)).next;
  hub.hooks.datesRows = c => (c ? rowsFor(c) : []);   // the exam guide's card reads the exams from here (the strip no longer shows them)

  // ——— All dates (everyone), Remove (the rep) ———
  function openAll(from) {
    const c = course(); if (!c) return;
    const list = upcoming(rowsFor(c)), edit = canEdit(c);
    openPanel(`${head(T("All dates"))}<div class="p-body">
      <ul class="cd-all">${list.map((r, i) => `<li><span class="k">${kindWord(r)}</span><span class="t" dir="auto">${esc(r.title)}<br><small class="d">${esc(whenWords(r))}</small></span><span class="d">${esc(countdown(r.at, { lang }))}</span>
        ${edit && r.id ? `<button class="x" data-act="cd-del" data-i="${i}" aria-label="${T("Remove")} ${esc(r.title)}">${ic("x", "s")}</button>` : ""}</li>`).join("")}</ul>
      <p class="cd-note">${ic("cal", "s")}<span>${T("Day by day, in Israel time.")}</span></p>
      ${edit ? `<div class="cd-acts"><button class="btn" data-act="cd-paste">${T("Paste the syllabus again")}</button></div>` : ""}</div>`,
      { w: 460, label: T("All dates"), from, cls: "cd-panel" });
  }
  async function remove(i) {
    const c = course(), r = upcoming(rowsFor(c))[i]; if (!c || !r) return;
    if (LIVE) {
      try { await hub.live.backend.ch("ch_date_delete", c.id, r.id); }
      catch (e) { if (!e.missing) { say(`<span>${esc(T("Only the course owner and helpers add dates."))}</span>`, 5000); return; }
        await hub.live.backend.deleteEvent(r.id).catch(() => {}); }
      c.events = (c.events || []).filter(e => e.id !== r.id);
      await load(c, true);
    } else c.events = (c.events || []).filter(e => e.id !== r.id && e.title !== r.title);
    say(`<span>${esc(T("Removed."))}</span>`, 3000);
    render(); openAll();
  }

  // ——— Paste the syllabus (the rep) ———
  function openPaste(from) {
    const c = course(); if (!c) return;
    if (!canEdit(c)) { say(`<span>${esc(T("Only the course owner and helpers add dates."))}</span>`, 5000); return; }
    found = null;
    openPanel(`${head(T("Add the exam dates"))}<div class="p-body"><form data-cd-form>
      <p class="cd-intro">${T("Paste the whole syllabus, or just the dates. Nothing is added until you tap Add.")}</p>
      <textarea id="cd-text" dir="auto" aria-label="${T("Paste the syllabus")}" maxlength="60000"></textarea>
      <div class="cd-acts"><button class="btn primary" type="submit">${T("Find the dates")}</button></div></form></div>`,
      { w: 480, label: T("Add the exam dates"), from, cls: "cd-panel" });
    setTimeout(() => $("#cd-text")?.focus({ preventScroll: true }), 50);
  }
  function drawFound() {
    const p = $(".panel.cd-panel .p-body"); if (!p || !found) return;
    const n = found.filter(r => r.checked).length;
    p.innerHTML = `<p class="cd-intro">${T("Tick what’s right.")}</p>
      <div>${found.map((r, i) => `<label class="cd-row ${r.checked ? "" : "off"}"><input type="checkbox" data-cd-tick="${i}" ${r.checked ? "checked" : ""}>
        <span class="w"><b dir="auto">${esc(r.title)}</b><small>${esc(kindWord(r))} · ${esc(whenWords(r))} · ${esc(countdown(r.at, { lang }))}</small></span></label>`).join("")}</div>
      <p class="cd-note">${ic("people", "s")}<span>${T("Everyone in the course sees these dates.")}</span></p>
      <div class="cd-acts"><button class="btn" data-act="cd-paste">${T("Back")}</button><button class="btn primary" data-act="cd-add" ${n ? "" : "disabled"}>${he ? `הוספת ${n}` : `Add ${n}`}</button></div>`;
  }
  async function find(form) {
    const text = $("#cd-text")?.value || "";
    const rows = (await fromSyllabus(text).catch(() => [])).filter(r => upcoming([r]).length);   // only what is still ahead
    form.querySelector(".cd-err")?.remove();
    if (!rows.length) { const m = Object.assign(document.createElement("p"), { className: "cd-err" }); m.setAttribute("role", "alert"); m.textContent = T("No exam or due dates found. Paste the part with the dates."); form.append(m); return; }
    found = rows.map(r => ({ ...r, checked: true })); drawFound();
  }
  async function add(btn) {
    const c = course(); if (!c || !found) return;
    const picked = found.filter(r => r.checked); if (!picked.length) return;
    btn.disabled = true;
    try {
      if (LIVE) {
        try {
          const r = await hub.live.backend.ch("ch_dates_save", c.id, toSave(picked));
          if (r?.status !== "ok") throw new Error(r?.status || "error");
        } catch (e) {
          if (!e.missing) throw e;   // before 1410: the same calendar through the old import (import_events)
          await hub.live.importDates(c, picked.map(r => ({ uid: r.uid, kind: r.kind, title: r.title, starts_at: r.at.toISOString(), ends_at: null, all_day: r.allDay, location: r.place, repeat_until: null })));
        }
        c.events = await hub.live.backend.calendar?.(c.id).catch(() => c.events) ?? c.events;
        await load(c, true);
      } else {
        c.events = [...(c.events || []).filter(e => !picked.some(p => p.title === (e.title ?? e.t))),
          ...picked.map(r => ({ id: `demo-${r.uid}`, kind: r.kind, title: r.title, starts_at: r.at.toISOString(), all_day: r.allDay, location: r.place }))];
      }
      hub.closeAll(); render();
      say(`<span>${ic("check", "s")}</span><span>${esc(`${T("Added")}: ${picked.length}`)}</span>`, 4000);
    } catch { btn.disabled = false; say(`<span>${esc(T("Couldn’t add the dates. Try again in a minute."))}</span>`, 5000); }
  }

  async function copy(btn) {
    const c = course(); if (!c) return;
    const text = reminderText(card(rowsFor(c)).tomorrow, { course: c.name, lang });
    try { await navigator.clipboard.writeText(text); } catch { /* the line is on the page; the toast still says so */ }
    btn.querySelector("span").textContent = T("Copied");
    say(`<span>${ic("check", "s")}</span><span>${esc(T("Copied. Paste it into the course group."))}</span>`, 4000);
    hub.classDates.lastCopied = text;
  }

  document.addEventListener("click", e => {
    const a = e.target.closest("[data-act]"); if (!a) return;
    switch (a.dataset.act) {
      case "cd-all": openAll(a); break;
      case "cd-paste": hub.closeMenu?.(); openPaste(a); break;
      case "cd-add": add(a); break;
      case "cd-del": remove(+a.dataset.i); break;
      case "cd-copy": copy(a); break;
    }
  });
  document.addEventListener("change", e => {
    const t = e.target.closest?.("[data-cd-tick]"); if (!t || !found) return;
    found[+t.dataset.cdTick].checked = t.checked; drawFound();
  });
  document.addEventListener("submit", e => {
    const f = e.target.closest?.("[data-cd-form]"); if (!f) return;
    e.preventDefault(); find(f);
  });

  hub.classDates = { rowsFor, canEdit, openPaste, openAll, load, lastCopied: "" };
  if (S && render) render();
}
