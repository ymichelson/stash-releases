// "Bring in your WhatsApp group" (Class Hub build 2): the class rep drops the course chat's export (or picks it from
// More → Bring in your WhatsApp group) → the chat is read HERE (chatimport.js, unzip.js) → a preview: "142 files, 60
// links, 300 photos → add to Growth Strategy?", a tick per kind, the semester start, "Show who shared each one" (off) →
// Add → each item through the hub's own add_material + move_material, oldest first, at the server's pace (up to 100 an
// hour for the owner and helpers). Nothing else leaves the phone: no message text, no phone numbers, no contact cards.
// The same chat dropped again adds nothing twice (one client id per item and course), so a paused import just resumes.
import { planImport, byWeek, sendPlan, mimeOf, storageName } from "./chatimport.js";
import { readZip, findChat } from "./unzip.js";

const HE = {
  "Bring in your WhatsApp group": "ייבוא קבוצת ה־WhatsApp",
  "Bring in your WhatsApp group…": "ייבוא קבוצת ה־WhatsApp…",
  "The files, photos and links from the course chat land here, each in its week. The chat itself is read on this device and never sent.":
    "הקבצים, התמונות והקישורים מהקבוצה של הקורס מגיעים לכאן, כל אחד בשבוע שלו. הצ'אט עצמו נקרא במכשיר הזה ולא נשלח לשום מקום.",
  "In WhatsApp, open the course group": "ב־WhatsApp, פותחים את הקבוצה של הקורס",
  "Tap the group’s name → Export chat": "לוחצים על שם הקבוצה ← ייצוא צ'אט",
  "Choose Include media, then save the file": "בוחרים „לכלול מדיה” ושומרים את הקובץ",
  "Choose the export": "בחירת הקובץ", "Reading": "קורא את", "Not now": "לא עכשיו", "Stop": "עצירה",
  "Files": "קבצים", "Photos": "תמונות", "Videos": "סרטונים", "Links": "קישורים",
  "Left out": "לא נכנס", "chat messages": "הודעות צ'אט", "copies": "עותקים", "voice notes": "הודעות קוליות", "stickers and GIFs": "מדבקות ו־GIF",
  "contact cards": "כרטיסי איש קשר", "group invites": "הזמנות לקבוצות", "too big (over 50 MB)": "גדולים מדי (מעל 50MB)", "not in the export": "לא בקובץ",
  "Semester started": "הסמסטר התחיל", "Week": "שבוע",
  "Show who shared each one": "להראות מי שיתף כל פריט", "Off: no names at all.": "כבוי: בלי שמות בכלל.",
  "This export came without its files. In WhatsApp, export again and choose Include media.": "הקובץ הגיע בלי הקבצים. ב־WhatsApp מייצאים שוב ובוחרים „לכלול מדיה”.",
  "Only the files and links you tick are added. No messages, no phone numbers.": "רק הקבצים והקישורים שמסומנים נוספים. בלי הודעות ובלי מספרי טלפון.",
  "That’s not a WhatsApp export. In WhatsApp: the group’s name → Export chat.": "זה לא קובץ ייצוא של WhatsApp. ב־WhatsApp: שם הקבוצה ← ייצוא צ'אט.",
  "Nothing to bring in: no files or links in this chat.": "אין מה לייבא: אין בצ'אט הזה קבצים או קישורים.",
  "Only the course owner and helpers can bring in a group.": "רק צוות הקורס יכול לייבא קבוצה.",
  "Adding": "מוסיף", "of": "מתוך",
  "Paused at the hour’s limit. Keep this page open and the rest goes by itself — or drop the same chat again later; nothing is added twice.":
    "הגענו למגבלה של השעה. אם הדף נשאר פתוח, השאר נוסף לבד — או שאפשר לגרור את אותו צ'אט שוב אחר כך; שום דבר לא נוסף פעמיים.",
  "Up to 1,000 are added a day, so the rest goes in tomorrow. Drop the same chat again then; nothing is added twice.": "עד 1,000 פריטים נוספים ביום, אז השאר ייכנס מחר. גוררים שוב את אותו צ'אט מחר; שום דבר לא נוסף פעמיים.",
};

export function startImport(hub) {
  const { S, esc, ic, say, render, course, openPanel, closeAll, head, $ } = hub;
  const he = hub.lang === "he", T = s => (he ? HE[s] ?? s : s), lang = he ? "he" : "en";
  const canImport = c => !!c && (!hub.LIVE || ["owner", "helper"].includes(c.myRole));
  const n = x => x.toLocaleString(he ? "he-IL" : "en-US");
  let R = null;   // { c, plan, entries, on: {file, photo, video, link}, keepNames, term, termFixed, sending, stop }

  const style = document.createElement("style");
  style.textContent = `
  .ci-intro { margin:0 0 14px; color:var(--ink2); font-size:14px; line-height:1.45; }
  .ci-steps { margin:0 0 18px; padding:0; list-style:none; counter-reset:s; }
  .ci-steps li { counter-increment:s; display:flex; gap:12px; align-items:baseline; padding:7px 0; font-size:15px; line-height:1.4; }
  .ci-steps li::before { content:counter(s); flex:none; display:grid; place-items:center; width:22px; height:22px; border-radius:50%;
    box-shadow:inset 0 0 0 1.5px var(--hair-strong); font:600 12px/1 var(--font); color:var(--ink2); transform:translateY(-1px); }
  .ci-lock { display:flex; gap:8px; align-items:center; margin:14px 0 0; color:var(--ink2); font-size:13px; line-height:1.4; }
  .ci-reading { display:flex; align-items:center; gap:10px; padding:26px 2px; color:var(--ink2); font-size:14px; }
  .ci-kinds { margin:0; padding:0; list-style:none; }
  .ci-kind { display:flex; align-items:center; gap:12px; min-height:52px; border-bottom:1px solid var(--hair); }
  .ci-kind:last-child { border-bottom:0; } .ci-kind.off { color:var(--ink2); }
  .ci-kind .ic { flex:none; display:grid; place-items:center; width:30px; height:30px; border-radius:8px; background:var(--well); }
  .ci-kind b { flex:1; font-weight:500; font-size:15px; } .ci-kind .num { font-variant-numeric:tabular-nums; color:var(--ink2); font-size:15px; }
  .ci-weeks { display:flex; align-items:flex-end; gap:3px; height:44px; margin:16px 0 4px; }
  .ci-weeks i { flex:1; min-width:3px; border-radius:3px 3px 1px 1px; background:var(--sky-muted, var(--hair-strong)); }
  .ci-weeks-l { display:flex; justify-content:space-between; color:var(--ink2); font-size:12px; font-variant-numeric:tabular-nums; }
  .ci-h { margin:18px 0 4px; font:500 12px/1.2 var(--font); color:var(--ink2); }
  .ci-out { margin:0; color:var(--ink2); font-size:13px; line-height:1.5; }
  .ci-row { display:flex; align-items:center; justify-content:space-between; gap:12px; min-height:48px; border-top:1px solid var(--hair); margin-top:14px; }
  .ci-row label { font-size:15px; } .ci-row small { display:block; color:var(--ink2); font-size:12px; }
  .ci-row input[type=date] { width:auto; }
  .ci-note { margin:12px 0 0; color:var(--ink2); font-size:13px; line-height:1.45; }
  .ci-bar { height:6px; border-radius:3px; background:var(--hair); overflow:hidden; margin:18px 0 8px; }
  .ci-bar i { display:block; height:100%; width:0; background:var(--ink); border-radius:3px; transition:width .3s ease-out; }
  .ci-count { color:var(--ink2); font-size:14px; font-variant-numeric:tabular-nums; }
  @media (prefers-reduced-motion:reduce) { .ci-bar i { transition:none; } }`;
  document.head.append(style);

  const pick = Object.assign(document.createElement("input"), { type: "file", hidden: true, accept: ".zip,application/zip,.txt,text/plain" });
  document.body.append(pick);
  pick.addEventListener("change", () => { const f = pick.files?.[0]; pick.value = ""; if (f) fromFile(f); });

  // ——— 1. how to export ———
  function open(from) {
    const c = course(); if (!c) return;
    if (!canImport(c)) { say(`<span>${esc(T("Only the course owner and helpers can bring in a group."))}</span>`, 5000); return; }
    openPanel(`${head(T("Bring in your WhatsApp group"))}<div class="p-body">
      <p class="ci-intro">${T("The files, photos and links from the course chat land here, each in its week. The chat itself is read on this device and never sent.")}</p>
      <ol class="ci-steps"><li>${T("In WhatsApp, open the course group")}</li><li>${T("Tap the group’s name → Export chat")}</li><li>${T("Choose Include media, then save the file")}</li></ol>
      <button class="btn primary" data-act="ci-pick" style="width:100%">${ic("file", "s")}<span>${T("Choose the export")}</span></button>
      <p class="ci-lock">${ic("lock", "s")}<span>${T("Only the files and links you tick are added. No messages, no phone numbers.")}</span></p></div>`,
      { w: 480, label: T("Bring in your WhatsApp group"), from, cls: "ci-panel" });
  }

  // ——— 2. reading (on the device) ———
  function reading(name, done = 0, total = 0) {
    const line = `${ic("file", "s")}<span>${T("Reading")} <bdi>${esc(name)}</bdi>…${total ? ` <span class="ci-count">${n(done)}/${n(total)}</span>` : ""}</span>`;
    const p = $(".panel.ci-panel .ci-reading");
    if (p) { p.innerHTML = line; return; }
    openPanel(`${head(T("Bring in your WhatsApp group"))}<div class="p-body"><p class="ci-reading" role="status">${line}</p></div>`,
      { w: 480, label: T("Bring in your WhatsApp group"), cls: "ci-panel" });
  }
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  async function fromFile(f) {
    const c = course(); if (!c) return;
    if (!canImport(c)) { say(`<span>${esc(T("Only the course owner and helpers can bring in a group."))}</span>`, 5000); return; }
    reading(f.name);
    let text = "", entries = [];
    try {
      if (/\.zip$/i.test(f.name) || f.type === "application/zip") {
        entries = await readZip(f);
        const chat = findChat(entries); if (!chat) throw new Error("no chat");
        text = await chat.text();
        entries = entries.filter(e => e !== chat);
      } else text = await f.text();
    } catch { return fail(T("That’s not a WhatsApp export. In WhatsApp: the group’s name → Export chat.")); }
    // A forwarded photo comes back under a new name: the same bytes fold together (videos over 20 MB by name and size).
    const files = new Map(); let i = 0;
    for (const e of entries) {
      let sha = null;
      if (e.size <= 20 * 1024 * 1024 && crypto.subtle) { try { sha = hex(await crypto.subtle.digest("SHA-256", await (await e.read()).arrayBuffer())); } catch { /* by name */ } }
      files.set(e.name, { size: e.size, sha });
      if (++i % 20 === 0) reading(f.name, i, entries.length);
    }
    const plan = planImport(text, { files, termStarts: c.termStarts || null, keepNames: true });   // names dropped at Add unless kept
    if (!plan.items.length && !plan.skipped.missing) return fail(T("Nothing to bring in: no files or links in this chat."));
    if (!plan.items.length && plan.skipped.missing) return fail(T("This export came without its files. In WhatsApp, export again and choose Include media."));
    R = { c, plan, entries: new Map(entries.map(e => [e.name, e])), on: { file: true, photo: true, video: true, link: true },
          keepNames: false, term: plan.termStarts, termFixed: !!c.termStarts, sending: false, stop: null };
    draw();
  }
  function fail(msg) {
    openPanel(`${head(T("Bring in your WhatsApp group"))}<div class="p-body"><p class="ci-intro" role="alert">${esc(msg)}</p>
      <button class="btn" data-act="ci-pick">${ic("file", "s")}<span>${T("Choose the export")}</span></button></div>`,
      { w: 480, label: T("Bring in your WhatsApp group"), cls: "ci-panel" });
  }

  // ——— 3. the preview ———
  const KINDS = [["file", "file", "Files"], ["photo", "photo", "Photos"], ["video", "photo", "Videos"], ["link", "link", "Links"]];
  const chosen = () => R.plan.items.filter(i => R.on[i.kind]);
  const weekOfDay = day => { const ms = Date.parse(day + "T00:00:00Z") - Date.parse(R.term + "T00:00:00Z"); return Math.min(30, Math.max(0, Math.floor(ms / 6048e5) + 1)); };
  function headline() {
    const k = R.plan.counts, parts = [];
    const w = (x, one, many, heOne, heMany) => he ? (x === 1 ? heOne : `${n(x)} ${heMany}`) : `${n(x)} ${x === 1 ? one : many}`;
    if (k.file) parts.push(w(k.file, "file", "files", "קובץ אחד", "קבצים"));
    if (k.link) parts.push(w(k.link, "link", "links", "קישור אחד", "קישורים"));
    if (k.photo) parts.push(w(k.photo, "photo", "photos", "תמונה אחת", "תמונות"));
    if (k.video) parts.push(w(k.video, "video", "videos", "סרטון אחד", "סרטונים"));
    return parts.join(he ? ", " : ", ");
  }
  function leftOut() {
    const s = R.plan.skipped, bits = [];
    const add = (x, w) => { if (x) bits.push(`${n(x)} ${T(w)}`); };
    add(s.chat, "chat messages"); add(s.copies, "copies"); add(s.voice, "voice notes"); add(s.sticker, "stickers and GIFs");
    add(s.contact, "contact cards"); add(s.invites, "group invites"); add(s.tooBig, "too big (over 50 MB)"); add(s.missing, "not in the export");
    return bits.join(" · ");
  }
  function weeksHTML(items) {
    const w = byWeek(items); if (!w.length) return "";
    const max = Math.max(...w.map(x => x.n)), lo = w[0].week ?? 0, hi = w[w.length - 1].week ?? 0, all = [];
    for (let k = lo; k <= hi; k++) all.push(w.find(x => x.week === k)?.n ?? 0);
    // data-wc: the week's colour (coral, butter, sky in turn, as on the course page)
    return `<div class="ci-weeks" aria-hidden="true">${all.map((v, i) => `<i data-wc="${lo + i > 0 ? ((lo + i - 1) % 3) + 1 : 0}" style="height:${v ? Math.max(8, Math.round(100 * v / max)) : 3}%;${v ? "" : "opacity:.35"}"></i>`).join("")}</div>
      <div class="ci-weeks-l"><span>${T("Week")} ${lo}</span><span>${T("Week")} ${hi}</span></div>`;
  }
  function draw() {
    const { c, plan } = R;
    for (const it of plan.items) it.week = weekOfDay(it.day);
    const items = chosen(), total = items.length;
    const title = `${headline()} ${he ? "←" : "→"} ${he ? `להוסיף ל${esc(c.name)}?` : `add to ${esc(c.name)}?`}`;
    const rows = KINDS.filter(([k]) => plan.counts[k]).map(([k, i, w]) => `<li class="ci-kind ${R.on[k] ? "" : "off"}">
      <span class="ic">${ic(i, "s")}</span><b>${T(w)}</b><span class="num">${n(plan.counts[k])}</span>
      <label class="dr-tick"><input type="checkbox" data-ci-kind="${k}" ${R.on[k] ? "checked" : ""} aria-label="${T(w)}"><span><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg></span></label></li>`).join("");
    const term = R.termFixed
      ? `<div class="ci-row"><span>${T("Semester started")}</span><span class="ci-count">${esc(R.term)}</span></div>`
      : `<div class="ci-row"><label for="ci-term">${T("Semester started")}</label><input class="input" id="ci-term" type="date" value="${esc(R.term)}" data-ci-term></div>`;
    const slow = total > 1000 ? `<p class="ci-note">${T("Up to 1,000 are added a day, so the rest goes in tomorrow. Drop the same chat again then; nothing is added twice.")}</p>` : "";
    const missing = plan.skipped.missing > plan.items.length ? `<p class="ci-note">${ic("warn", "s")} ${T("This export came without its files. In WhatsApp, export again and choose Include media.")}</p>` : "";
    const body = `<div class="p-body"><ul class="ci-kinds">${rows}</ul>${weeksHTML(items)}${term}
      <div class="ci-row"><label for="ci-names">${T("Show who shared each one")}<small>${T("Off: no names at all.")}</small></label>
        <input type="checkbox" role="switch" id="ci-names" data-ci-names ${R.keepNames ? "checked" : ""}></div>
      <h3 class="ci-h">${T("Left out")}</h3><p class="ci-out">${esc(leftOut()) || "—"}</p>${missing}${slow}
      <p class="ci-lock">${ic("lock", "s")}<span>${T("Only the files and links you tick are added. No messages, no phone numbers.")}</span></p></div>
      <div class="p-foot"><button class="btn quiet" data-act="close">${T("Not now")}</button><button class="btn primary" data-act="ci-add" ${total ? "" : "disabled"}>${he ? `הוספת ${n(total)}` : `Add ${n(total)}`}</button></div>`;
    const p = $(".panel.ci-review");
    if (p) { const y = p.querySelector(".p-body").scrollTop; p.querySelector(".p-head h2").innerHTML = title;
      p.querySelector(".p-body").remove(); p.querySelector(".p-foot").remove(); p.insertAdjacentHTML("beforeend", body); p.querySelector(".p-body").scrollTop = y; }
    else openPanel(`${head(title)}${body}`, { w: 500, label: headline(), cls: "ci-panel ci-review" });
  }

  // ——— 4. adding ———
  function progress(done, total, line) {
    const p = $(".panel.ci-review"); if (!p) return;
    p.querySelector(".p-body").innerHTML = `<div class="ci-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}"><i style="width:${total ? (100 * done / total).toFixed(1) : 0}%"></i></div>
      <p class="ci-count" role="status">${line}</p>`;
    p.querySelector(".p-foot").innerHTML = `<button class="btn quiet" data-act="ci-stop">${T("Stop")}</button>`;
  }
  // Marked as an import ("web-import": up to 1,000 a day, 20261122_shared_chat_import.sql). A server without that
  // change refuses the mark (check_violation): from then on plain "web", at the everyday pace.
  let from = "web-import";
  const marked = async call => { try { return await call(from); } catch (e) { if (from !== "web" && e?.code === "23514") { from = "web"; return call(from); } throw e; } };
  const api = c => {
    const b = hub.live?.backend;
    return {
      async addFile(it, cid, title) {
        const blob = await R.entries.get(it.entry).read();
        const file = new File([blob], storageName(it), { type: it.mime || mimeOf(it.name) });   // the title keeps the real name
        return marked(f => b.shareFile(c.id, file, null, cid, undefined, title, null, f));
      },
      addLink: (it, cid, title) => marked(f => b.share(c.id, { kind: "link", title, url: it.url, from: f }, null, cid)),
      setWeek: (id, week) => b.moveToWeek(id, week),
    };
  };
  async function add() {
    if (!R || R.sending) return;
    const { c } = R, items = chosen().map(i => ({ ...i, sender: R.keepNames ? i.sender : null })).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    R.sending = true; const ctl = new AbortController(); R.stop = ctl;
    const total = items.length;
    progress(0, total, `${T("Adding")} 0 ${T("of")} ${n(total)}…`);
    if (!hub.LIVE) {   // the made-up course: show the motion, add nothing
      for (let i = 1; i <= total && !ctl.signal.aborted; i++) { await new Promise(r => setTimeout(r, Math.max(8, 900 / total))); progress(i, total, `${T("Adding")} ${n(i)} ${T("of")} ${n(total)}…`); }
      return finish(c, { added: total, already: 0, failed: 0, left: 0, paused: false });
    }
    try {
      if (!R.termFixed && R.term) {   // the course's semester start, so the hub's own weeks line up with the chat's
        await hub.live.backend.rpc("set_course_details", c.id, undefined, undefined, undefined, R.term).then(() => { c.termStarts = R.term; R.termFixed = true; }).catch(() => {});
      }
      let left = items, res, added = 0, already = 0;
      for (;;) {
        res = await sendPlan(c.id, left, api(c), { lang, signal: ctl.signal,
          onStep: (i, all, d) => progress(added + already + i, total, `${T("Adding")} ${n(added + already + d.added + d.already)} ${T("of")} ${n(total)}…`) });
        added += res.added; already += res.already;
        if (!res.paused || ctl.signal.aborted) break;
        progress(added + already, total, esc(T("Paused at the hour’s limit. Keep this page open and the rest goes by itself — or drop the same chat again later; nothing is added twice.")));
        left = left.slice(left.length - res.left);
        await new Promise(r => { const t = setTimeout(r, 5 * 60 * 1000); ctl.signal.addEventListener("abort", () => { clearTimeout(t); r(); }, { once: true }); });
        if (ctl.signal.aborted) break;
      }
      finish(c, { ...res, added, already });
    } catch (e) { R.sending = false; say(`<span>${ic("warn", "s")}</span><span>${esc(e?.message || "Couldn’t add.")}</span>`, 6000); }
  }
  function finish(c, d) {
    R = null; closeAll(); render();
    const words = he ? `נוספו <b>${n(d.added)}</b> ל<b><bdi>${esc(c.name)}</bdi></b>${d.already ? ` · ${n(d.already)} כבר היו` : ""}`
      : `Added <b>${n(d.added)}</b> to <b><bdi>${esc(c.name)}</bdi></b>${d.already ? ` · ${n(d.already)} were already there` : ""}`;
    say(`<span>${ic("check", "s")}</span><span>${words}</span>`, 6000);
    if (hub.LIVE) hub.live?.refresh?.(c);
  }

  // ——— wiring ———
  const isExport = f => /\.(zip|txt)$/i.test(f?.name ?? "") && (/whatsapp|וואטסאפ|_chat\.txt$/i.test(f.name));
  // A dropped export is a chat to bring in, never "a file to share": this listener runs before the hub's own drop.
  addEventListener("drop", e => {
    const f = e.dataTransfer?.files?.[0];
    if (!f || e.dataTransfer.files.length !== 1 || !isExport(f) || !course()) return;
    e.preventDefault(); e.stopImmediatePropagation(); $(".slot")?.remove();
    fromFile(f);
  }, true);
  document.addEventListener("click", e => {
    const a = e.target.closest("[data-act]"); if (!a) return;
    switch (a.dataset.act) {
      case "chat-import": open(a); break;
      case "ci-pick": pick.click(); break;
      case "ci-add": add(); break;
      case "ci-stop": R?.stop?.abort(); break;
    }
  });
  document.addEventListener("change", e => {
    if (!R || R.sending) return;
    const k = e.target.closest?.("[data-ci-kind]");
    if (k) { R.on[k.dataset.ciKind] = k.checked; draw(); return; }
    if (e.target.matches?.("[data-ci-names]")) { R.keepNames = e.target.checked; return; }
    if (e.target.matches?.("[data-ci-term]") && e.target.value) { R.term = e.target.value; draw(); }
  });

  hub.chatImport = { open, fromFile, canImport };
  if (S && render) render();
}
