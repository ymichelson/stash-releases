// A small in-memory stand-in for the ch_* endpoints the desk uses — same argument names, same answer shapes and the
// same rules that matter for sync (members only, seq per lecture, versions, conflict, undo refuses over a newer
// change, client_id makes retries safe). For demos without a server (several tabs share it through localStorage +
// BroadcastChannel) and for the unit tests. The real rules live in SQL (classhub/db/migrations); this is not them.

const now = () => new Date().toISOString();
const rid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));

export function emptyState() {
  return { people: {}, classes: {}, members: [], invites: {}, sessions: {}, boards: {}, objects: {}, drops: {}, items: {},
    actions: [], segments: [], layouts: {}, nextAction: 1 };
}

/**
 * store = { read() → state, write(state) } · notify(topic, event, payload) — the database's realtime.send.
 * Returns { call(uid, name, args) }. `uid` = the signed-in device's id (the bearer token in tests).
 */
export function mockServer({ store, notify: send = () => {} }) {
  const err = (m, status = 403) => Object.assign(new Error(m), { status });
  // Like realtime.send inside a transaction: notices go out only after the change is saved.
  let outbox = [];
  const notify = (...a) => outbox.push(a);
  const tx = (fn) => { outbox = []; const s = store.read(); const r = fn(s); store.write(s); const out = outbox; outbox = [];
    setTimeout(() => { for (const a of out) send(...a); }, 0); return structuredClone(r); };
  const member = (s, cls, me) => { const m = s.members.find((x) => x.class_id === cls && x.user_id === me); if (!m) throw err("members only"); return m; };
  const who = (s, cls, uid) => { if (!uid) return null; const m = s.members.find((x) => x.class_id === cls && x.user_id === uid); return { user_id: uid, name: m?.name || "Someone" }; };
  const itemJson = (s, it, me) => ({ item_id: it.id, class_id: it.class_id, kind: it.kind, title: it.title, body: it.body ?? null, url: it.url ?? null,
    file: it.file ?? null, ready: it.ready, added_by: who(s, it.class_id, it.by), mine: it.by === me, source: "web", created_at: it.at, save_count: 0, saved_by_me: false });
  const sessionJson = (s, x, me) => ({ session_id: x.id, class_id: x.class_id, title: x.title, state: x.ended_at ? "ended" : "live", seq: x.seq,
    started_at: x.started_at, started_by: who(s, x.class_id, x.by), started_by_me: x.by === me, ended_at: x.ended_at, ms: Date.now() - Date.parse(x.started_at),
    listening: x.listening ? { ...x.listening, mine: x.listening.by?.user_id === me } : { on: false, by: null, since: null, stale: false, mine: false, source_id: null }, focus: null, primary_source: null, allow_listen: true });
  const dropJson = (s, d, me) => ({ drop_id: d.id, session_id: d.session_id, item: itemJson(s, s.items[d.item_id], me), dropped_by: who(s, d.class_id, d.by),
    mine: d.by === me, at: d.at, t_ms: d.t_ms, pinned: false, anchor: null, on_board: [], scope: "class", seq: d.seq });
  const objJson = (s, o) => { const b = s.boards[o.board_id];
    return { object_id: o.id, board_id: o.board_id, kind: o.kind, item: o.item_id ? itemJson(s, s.items[o.item_id], null) : null, drop_id: o.drop_id || null,
      x: o.x, y: o.y, w: o.w, h: o.h, z: o.z, data: o.data, created_by: who(s, b.class_id, o.by), updated_by: who(s, b.class_id, o.updated_by),
      updated_at: o.updated_at, last_by: "person", version: o.version, seq: o.seq }; };
  const visibleItem = (it) => it && it.ready && !it.deleted;
  const bump = (s, board, kind, id) => {
    const b = s.boards[board];
    if (b.session_id) { const x = s.sessions[b.session_id]; x.seq++; notify(`space:${x.class_id}`, "live", { session_id: x.id, seq: x.seq, kind, id }); return x.seq; }
    b.seq++; notify(`space:${b.class_id}`, "live", { board_id: b.id, seq: b.seq, kind: "board", id }); return b.seq;
  };
  const bumpSession = (s, x, kind, id) => { x.seq++; notify(`space:${x.class_id}`, "live", { session_id: x.id, seq: x.seq, kind, id }); return x.seq; };
  const boardFor = (s, cls, session) => Object.values(s.boards).find((b) => b.class_id === cls && (b.session_id || null) === (session || null));
  const map = (s, sid) => { s.map ||= {}; return (s.map[sid] ||= { hidden: [], questions: [], gists: {} }); };
  const lostCounts = (s, sid, kind) => { const by = new Map();
    for (const m of (s.marks || []).filter((y) => y.session_id === sid && (!kind || y.kind === kind))) { const k = `${Math.floor(m.t_ms / 30000)}|${m.kind}`;
      (by.get(k) || by.set(k, new Set()).get(k)).add(m.by); }
    return [...by].filter(([, p]) => p.size >= 2).map(([k, p]) => ({ t_ms: Number(k.split("|")[0]) * 30000, kind: k.split("|")[1], count: p.size })); };
  const state = (o) => ({ x: o.x, y: o.y, w: o.w, h: o.h, z: o.z, data: o.data, version: o.version, deleted: !!o.deleted });

  const E = {
    ch_me(s, me) { s.people[me] ||= { id: me }; return { user_id: me, class_count: s.members.filter((m) => m.user_id === me).length }; },
    ch_create_class(s, me, { p_name, p_my_name }) {
      const id = rid(), code = Math.random().toString(36).slice(2, 8).toUpperCase();
      s.classes[id] = { id, name: p_name, code }; s.invites[code] = id;
      s.members.push({ class_id: id, user_id: me, name: p_my_name, role: "owner", joined_at: now() });
      return { status: "ok", class_id: id, invite_code: code };
    },
    ch_invite(s, me, { p_class }) { member(s, p_class, me); const c = s.classes[p_class]; return { status: "ok", code: c.code, link_code: c.code, url: null }; },
    ch_invite_preview(s, me, { p_code }) {
      const id = s.invites[String(p_code || "").toUpperCase()]; if (!id) return { status: "not_found" };
      const owner = s.members.find((m) => m.class_id === id && m.role === "owner");
      const n = s.members.filter((m) => m.class_id === id).length;
      return { status: "ok", class_name: s.classes[id].name, people: n < 10 ? "under 10" : `about ${Math.round(n / 10) * 10}`, inviter_name: owner?.name,
        already_member: s.members.some((m) => m.class_id === id && m.user_id === me), needs_approval: false, shared_item: false,
        class_id: s.members.some((m) => m.class_id === id && m.user_id === me) ? id : null, item_id: null,
        live_now: Object.values(s.sessions).some((x) => x.class_id === id && !x.ended_at) };
    },
    ch_desk_invite(s, me, a) { return E.ch_invite_preview(s, me, a); },
    ch_join(s, me, { p_code, p_my_name }) {
      const id = s.invites[String(p_code || "").toUpperCase()]; if (!id) return { status: "not_found", class_id: null };
      if (!String(p_my_name || "").trim()) return { status: "bad_name", class_id: null };
      if (s.members.some((m) => m.class_id === id && m.user_id === me)) return { status: "already", class_id: id };
      if (s.members.some((m) => m.class_id === id && m.name.toLowerCase() === p_my_name.trim().toLowerCase())) return { status: "name_taken", class_id: null };
      s.members.push({ class_id: id, user_id: me, name: p_my_name.trim(), role: "member", joined_at: now() });
      return { status: "joined", class_id: id };
    },
    ch_my_classes(s, me) { return { classes: s.members.filter((m) => m.user_id === me).map((m) => ({ class_id: m.class_id, name: s.classes[m.class_id].name, role: m.role,
      member_count: s.members.filter((x) => x.class_id === m.class_id).length, item_count: 0, new_count: 0, last_activity_at: null })) }; },
    ch_class(s, me, { p_class }) { const m = member(s, p_class, me); const c = s.classes[p_class];
      const members = s.members.filter((x) => x.class_id === p_class).map(({ user_id, name, role, joined_at }) => ({ user_id, name, role, joined_at }));
      return { class_id: c.id, name: c.name, role: m.role, my_name: m.name, member_count: members.length, members, settings: { members_can_add: true, members_can_invite: true } }; },
    ch_rename_me(s, me, { p_class, p_name }) { const m = member(s, p_class, me); m.name = p_name; return { status: "ok" }; },
    ch_live_now(s, me) { return { live: Object.values(s.sessions).filter((x) => !x.ended_at && s.members.some((m) => m.class_id === x.class_id && m.user_id === me))
      .map((x) => ({ class_id: x.class_id, class_name: s.classes[x.class_id].name, session: sessionJson(s, x, me) })) }; },
    ch_live_start(s, me, { p_class, p_title }) {
      member(s, p_class, me);
      const cur = Object.values(s.sessions).find((x) => x.class_id === p_class && !x.ended_at);
      if (cur) return { status: "already_live", session: sessionJson(s, cur, me) };
      const x = { id: rid(), class_id: p_class, title: p_title || "Lecture", started_at: now(), by: me, seq: 0, ended_at: null };
      s.sessions[x.id] = x; bumpSession(s, x, "session", x.id);
      return { status: "ok", session: sessionJson(s, x, me) };
    },
    ch_live_sessions(s, me, { p_class }) { member(s, p_class, me);
      return { sessions: Object.values(s.sessions).filter((x) => x.class_id === p_class).sort((a, b) => b.started_at.localeCompare(a.started_at))
        .map((x) => ({ ...sessionJson(s, x, me), drop_count: Object.values(s.drops).filter((d) => d.session_id === x.id).length, segment_count: s.segments.filter((g) => g.session_id === x.id).length, has_recap: !!s.recaps?.[x.id] })), next_before: null }; },
    ch_live_recap(s, me, { p_session }) { const x = s.sessions[p_session]; member(s, x.class_id, me); const r = s.recaps?.[p_session];
      return { session: sessionJson(s, x, me), recap: r ? { version: r.version, made_by: r.recap.made_by, saved_by: who(s, x.class_id, r.by), saved_at: r.at, recap: r.recap, action_id: null } : null,
        drops: [], board: null, transcript: null, attended: null }; },
    // After Class (1030_live_sync_recap.sql): what the recap is made from, and saving it (ended lectures only; every
    // timestamp must point at a line of this lecture — the real checks are classhub.live_recap_check).
    ch_live_recap_bundle(s, me, { p_session }) { const x = s.sessions[p_session]; if (!x) throw err("members only"); member(s, x.class_id, me);
      return { session: { title: x.title, lang: null }, class_name: s.classes[x.class_id]?.name || "",
        segments: s.segments.filter((g) => g.session_id === x.id).map(({ segment_id, t_ms, end_ms, text }) => ({ segment_id, t_ms, end_ms, text })),
        drops: Object.values(s.drops).filter((d) => d.session_id === x.id).map((d) => ({ drop_id: d.id, t_ms: d.t_ms, anchor: null })), focus_changes: [], marks: [] }; },
    ch_live_recap_save(s, me, { p_session, p_recap, p_by, p_why }) { const x = s.sessions[p_session]; if (!x) throw err("members only"); member(s, x.class_id, me);
      if (p_by === "stash" && !String(p_why || "").trim()) throw err("Stash must say why (p_why)");   // as the server (live_check_by)
      if (!x.ended_at) return { status: "live", version: null, action_id: null };
      const ids = new Set(s.segments.filter((g) => g.session_id === x.id).map((g) => String(g.segment_id)));
      if (!p_recap?.headline || !Array.isArray(p_recap.chapters) || p_recap.chapters.some((c) => !ids.has(String(c.segment_id)))) throw err("bad recap", 400);
      s.recaps ||= {}; const version = (s.recaps[p_session]?.version || 0) + 1;
      s.recaps[p_session] = { version, recap: p_recap, by: me, at: now(), seq: bumpSession(s, x, "recap", x.id) };
      return { status: "ok", version, action_id: null }; },
    // Round-3 desk (design=r3): the semester canvas and Catch me up. Same shapes as 0510/0410/1030, much simpler rules.
    ch_exams(s, me, { p_class }) { member(s, p_class, me); s.exams ||= [];
      return { exams: s.exams.filter((e) => e.class_id === p_class).sort((a, b) => String(a.exam_date).localeCompare(String(b.exam_date)))
        .map((e) => ({ exam_id: e.id, title: e.title, exam_date: e.exam_date, week_from: null, week_to: null, guide_made_at: null, mine: e.by === me })),
        whole_course_made_at: null, ai: { on: false, opted_out: false, can_change: false } }; },
    ch_exam_save(s, me, { p_class, p_title, p_date = null }) { member(s, p_class, me); s.exams ||= [];
      const t = String(p_title || "").trim(); if (!t || t.length > 80) return { status: "bad_title" };
      const id = rid(); s.exams.push({ id, class_id: p_class, title: t, exam_date: p_date, by: me }); return { status: "ok", exam_id: id }; },
    // Build 6: the dates card (1410_hub_dates.sql). Same shapes; Israel days; owner/helper write; same uid = moved.
    ch_dates(s, me, { p_class }) { const m = member(s, p_class, me); s.dates ||= [];
      const il = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));
      const hm = (d) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "numeric", minute: "2-digit", hourCycle: "h23" }).format(new Date(d)).replace(/^0(?=\d:)/, "");
      const today = il(Date.now()), days = (d) => Math.round((Date.parse(il(d)) - Date.parse(today)) / 864e5);
      const moed = (t) => { const x = /moed\s*([abc])(?![a-z])|\u05de\u05d5\u05e2\u05d3\s*([\u05d0\u05d1\u05d2])/i.exec(t); return x ? (x[1] ? x[1].toUpperCase() : { "\u05d0": "A", "\u05d1": "B", "\u05d2": "C" }[x[2]]) : null; };
      const dates = s.dates.filter((d) => d.class_id === p_class && il(d.starts_at) >= today).sort((a, b) => a.starts_at.localeCompare(b.starts_at)).slice(0, 60)
        .map((d) => ({ id: d.id, kind: d.kind, title: d.title, moed: moed(d.title), starts_at: d.starts_at, all_day: d.all_day, location: d.location,
          day: il(d.starts_at), time: d.all_day ? null : hm(d.starts_at), days_left: days(d.starts_at) }));
      return { tz: "Asia/Jerusalem", today, can_edit: m.role === "owner" || m.role === "helper", next: dates[0] || null, tomorrow: dates.filter((d) => d.days_left === 1), dates }; },
    ch_dates_save(s, me, { p_class, p_dates }) { const m = member(s, p_class, me); s.dates ||= [];
      if (m.role !== "owner" && m.role !== "helper") throw err("owner or helper only");
      if (!Array.isArray(p_dates)) return { status: "bad_dates" }; if (p_dates.length > 60) return { status: "too_many" };
      let saved = 0, skipped = 0;
      for (const d of p_dates) {
        const t = String(d.title || "").replace(/\s+/g, " ").trim();
        if (!["exam", "deadline"].includes(d.kind) || !t || isNaN(Date.parse(d.starts_at))) { skipped++; continue; }
        const row = { kind: d.kind, title: t.slice(0, 120), starts_at: new Date(d.starts_at).toISOString(), all_day: !!d.all_day, location: d.location || null };
        const uid = d.id ? null : d.uid || `ch-dates:${d.kind}:${t.toLowerCase()}`;
        const have = s.dates.find((x) => x.class_id === p_class && (d.id ? x.id === d.id : x.uid === uid));
        if (d.id && !have) { skipped++; continue; }
        if (have) Object.assign(have, row); else s.dates.push({ id: rid(), class_id: p_class, uid, ...row });
        saved++;
      }
      return { status: "ok", saved, skipped }; },
    ch_date_delete(s, me, { p_class, p_id }) { const m = member(s, p_class, me); s.dates ||= [];
      if (m.role !== "owner" && m.role !== "helper") throw err("owner or helper only");
      const i = s.dates.findIndex((x) => x.class_id === p_class && x.id === p_id); if (i < 0) return { status: "not_found" };
      s.dates.splice(i, 1); return { status: "ok" }; },
    ch_top_items(s, me, { p_class, p_limit = 10 }) { member(s, p_class, me);
      const count = {}; for (const d of Object.values(s.drops)) if (d.class_id === p_class) count[d.item_id] = (count[d.item_id] || 0) + 1;
      const items = Object.values(s.items).filter((it) => it.class_id === p_class && visibleItem(it))
        .map((it) => ({ ...itemJson(s, it, me), group_id: it.id, copies: 1, saved_by_count: it.saves || count[it.id] || 0, saved_by_me: false }))
        .sort((a, b) => b.saved_by_count - a.saved_by_count || String(b.created_at).localeCompare(String(a.created_at))).slice(0, p_limit);
      return { days: 7, items }; },
    ch_live_catchup(s, me, { p_session, p_since = null }) { const x = s.sessions[p_session]; if (!x) throw err("members only"); member(s, x.class_id, me);
      const start = Date.parse(x.started_at), since = Math.max(start, p_since ? Date.parse(p_since) : Date.now() - 5 * 60000), since_ms = since - start;
      return { session: sessionJson(s, x, me), since: new Date(since).toISOString(), since_ms, now_ms: Date.now() - start, from: p_since ? "asked" : "start", focus: null, focus_changes: [],
        drops: Object.values(s.drops).filter((d) => d.session_id === x.id && d.t_ms >= since_ms && visibleItem(s.items[d.item_id])).map((d) => dropJson(s, d, me)),
        segments: s.segments.filter((g) => g.session_id === x.id && (g.end_ms ?? g.t_ms) >= since_ms - 15000),
        board: { placed: 0, changed: 0, removed: 0, placed_objects: [] }, marks: [], stash_actions: [] }; },
    ch_live_end(s, me, { p_session }) { const x = s.sessions[p_session]; member(s, x.class_id, me); x.ended_at = now(); bumpSession(s, x, "session", x.id); return { status: "ok", session: sessionJson(s, x, me) }; },
    ch_live_join(s, me, { p_session }) { const x = s.sessions[p_session]; if (!x) throw err("members only"); member(s, x.class_id, me);
      return { session: sessionJson(s, x, me), me: { joined_at: now(), last_seen_at: null, follow_live: false } }; },
    ch_live_state(s, me, { p_session }) {
      const x = s.sessions[p_session]; if (!x) throw err("members only"); member(s, x.class_id, me);
      const b = boardFor(s, x.class_id, x.id);
      return { seq: x.seq, session: sessionJson(s, x, me), me: null,
        drops: Object.values(s.drops).filter((d) => d.session_id === x.id && visibleItem(s.items[d.item_id])).map((d) => dropJson(s, d, me)).sort((a, b) => b.t_ms - a.t_ms),
        board: b ? { board_id: b.id, objects: Object.values(s.objects).filter((o) => o.board_id === b.id && !o.deleted).map((o) => objJson(s, o)) } : null,
        transcript: { source: null, segments: s.segments.filter((g) => g.session_id === x.id), total: 0 }, has_recap: !!s.recaps?.[x.id] };
    },
    ch_live_changes(s, me, { p_session, p_after = 0 }) {
      const x = s.sessions[p_session]; if (!x) throw err("members only"); member(s, x.class_id, me);
      const b = boardFor(s, x.class_id, x.id);
      return { seq: x.seq, reset: p_after > x.seq, session: sessionJson(s, x, me),
        drops: Object.values(s.drops).filter((d) => d.session_id === x.id && d.seq > p_after).map((d) => visibleItem(s.items[d.item_id]) ? dropJson(s, d, me) : { drop_id: d.id, removed: true, seq: d.seq }),
        segments: s.segments.filter((g) => g.session_id === x.id && g.seq > p_after), segments_more: false,
        board: b ? { board_id: b.id, objects: Object.values(s.objects).filter((o) => o.board_id === b.id && o.seq > p_after)
          .map((o) => (o.deleted ? { object_id: o.id, removed: true, seq: o.seq } : objJson(s, o))) } : null, recap_changed: (s.recaps?.[x.id]?.seq || 0) > p_after };
    },
    ch_board(s, me, { p_class, p_session = null }) {
      member(s, p_class, me);
      let b = boardFor(s, p_class, p_session);
      if (!b) { b = { id: rid(), class_id: p_class, session_id: p_session, seq: 0 }; s.boards[b.id] = b; }
      return { board: { board_id: b.id, class_id: p_class, session_id: p_session },
        objects: Object.values(s.objects).filter((o) => o.board_id === b.id && !o.deleted).map((o) => objJson(s, o)),
        seq: b.session_id ? s.sessions[b.session_id].seq : b.seq };
    },
    ch_board_changes(s, me, { p_board, p_after = 0 }) {
      const b = s.boards[p_board]; member(s, b.class_id, me); const cur = b.session_id ? s.sessions[b.session_id].seq : b.seq;
      return { seq: cur, reset: p_after > cur, objects: Object.values(s.objects).filter((o) => o.board_id === p_board && o.seq > p_after)
        .map((o) => (o.deleted ? { object_id: o.id, removed: true, seq: o.seq } : objJson(s, o))) };
    },
    ch_board_put(s, me, a) {
      const b = s.boards[a.p_board]; if (!b) throw err("members only"); member(s, b.class_id, me);
      const dup = Object.values(s.objects).find((o) => o.board_id === b.id && o.client_id === a.p_client_id);
      if (dup) return { status: "duplicate", object: objJson(s, dup), action_id: null };
      const o = { id: rid(), board_id: b.id, client_id: a.p_client_id, kind: a.p_kind, x: a.p_x ?? 0, y: a.p_y ?? 0, w: a.p_w ?? 320, h: a.p_h ?? 200,
        z: Object.keys(s.objects).length + 1, data: a.p_data || {}, item_id: a.p_kind === "drop" ? s.drops[a.p_drop]?.item_id : a.p_item || null, drop_id: a.p_drop || null,
        by: me, updated_by: me, updated_at: now(), version: 1, deleted: false };
      o.seq = bump(s, b.id, "board", o.id); s.objects[o.id] = o;
      const act = { id: s.nextAction++, class_id: b.class_id, asked_by: me, kind: "place", target: o.id, after: state(o) }; s.actions.push(act);
      return { status: "ok", object: objJson(s, o), action_id: act.id };
    },
    ch_board_update(s, me, a) {
      const o = s.objects[a.p_object]; if (!o || o.deleted) throw err("members only"); const b = s.boards[o.board_id]; member(s, b.class_id, me);
      if (a.p_version !== o.version) return { status: "conflict", object: objJson(s, o), action_id: null };
      const before = state(o);
      for (const k of ["x", "y", "w", "h", "z"]) if (a["p_" + k] != null) o[k] = a["p_" + k];
      if (a.p_data != null) o.data = a.p_data;
      o.version++; o.updated_by = me; o.updated_at = now(); o.seq = bump(s, b.id, "board", o.id);
      const act = { id: s.nextAction++, class_id: b.class_id, asked_by: me, kind: a.p_data != null ? "edit" : "move", target: o.id, before, after: state(o) }; s.actions.push(act);
      return { status: "ok", object: objJson(s, o), action_id: act.id };
    },
    ch_board_remove(s, me, { p_object }) {
      const o = s.objects[p_object]; if (!o) throw err("members only"); const b = s.boards[o.board_id]; member(s, b.class_id, me);
      if (o.deleted) return { status: "ok", action_id: null };
      const before = state(o); o.deleted = true; o.version++; o.seq = bump(s, b.id, "board", o.id);
      const act = { id: s.nextAction++, class_id: b.class_id, asked_by: me, kind: "remove", target: o.id, before, after: state(o) }; s.actions.push(act);
      return { status: "ok", action_id: act.id };
    },
    ch_live_undo(s, me, { p_action }) {
      const a = s.actions.find((x) => x.id === p_action); if (!a) throw err("members only"); member(s, a.class_id, me);
      if (a.undone) return { status: "already_undone" };
      if (a.asked_by !== me) return { status: "not_allowed" };
      const o = s.objects[a.target]; if (!o || o.version !== a.after.version) return { status: "changed_since" };
      if (a.kind === "place") o.deleted = true;
      else if (a.kind === "remove") o.deleted = false;
      else Object.assign(o, { x: a.before.x, y: a.before.y, w: a.before.w, h: a.before.h, z: a.before.z, data: a.before.data });
      o.version++; o.seq = bump(s, o.board_id, "board", o.id); a.undone = true;
      return { status: "ok" };
    },
    ch_live_drop(s, me, a) {
      const x = s.sessions[a.p_session]; if (!x) throw err("members only"); member(s, x.class_id, me);
      if (a.p_scope !== "class") throw err("p_scope must be class", 400);
      if (x.ended_at) return { status: "ended", drop: null, upload_path: null };
      if (/\.(exe|app|sh|command|js|html?|bat|cmd|scr|jar|dmg|pkg)$/i.test(a.p_file_name || "")) return { status: "bad_type", drop: null, upload_path: null };
      const file = a.p_file_name ? { path: `${x.class_id}/${rid()}/${a.p_file_name}`, size: a.p_file_size, type: a.p_file_type, thumb_path: a.p_has_thumb ? `${x.class_id}/thumb-${rid()}.jpg` : null } : null;
      const it = { id: rid(), class_id: x.class_id, kind: a.p_kind, title: a.p_title || a.p_file_name || "", body: a.p_body ?? null, url: a.p_url ?? null, file, ready: !file, by: me, at: now() };
      s.items[it.id] = it;
      const d = { id: rid(), session_id: x.id, class_id: x.class_id, item_id: it.id, by: me, at: now(), t_ms: Date.now() - Date.parse(x.started_at) };
      d.seq = bumpSession(s, x, "drop", d.id); s.drops[d.id] = d;
      return { status: "ok", drop: dropJson(s, d, me), upload_path: file?.path ?? null, scope: { kind: "class", visible_to: s.members.filter((m) => m.class_id === x.class_id).length, class_name: s.classes[x.class_id].name } };
    },
    // a class item outside a lecture (a file dropped on the whiteboard between lectures), as core's ch_add_item
    ch_add_item(s, me, a) {
      member(s, a.p_class, me);
      const kind = { note: "note", link: "link", screenshot: "screenshot", file: "file" }[a.p_kind]; if (!kind) throw err("unknown kind (note, link, screenshot or file)", 400);
      if (a.p_file_size > 50 * 1024 * 1024) return { status: "too_big", item: null, upload_path: null };
      if (/\.(exe|app|sh|command|js|html?|bat|cmd|scr|jar|dmg|pkg)$/i.test(a.p_file_name || "")) return { status: "bad_type", item: null, upload_path: null };
      const dup = Object.values(s.items).find((x) => x.by === me && x.client_id === a.p_client_id);
      if (dup) return { status: "duplicate", item: itemJson(s, dup, me), upload_path: dup.file?.path ?? null };
      const file = a.p_file_name ? { path: `${a.p_class}/${rid()}/${a.p_file_name}`, size: a.p_file_size, type: a.p_file_type, thumb_path: a.p_has_thumb ? `${a.p_class}/thumb-${rid()}.jpg` : null } : null;
      const it = { id: rid(), class_id: a.p_class, client_id: a.p_client_id, kind, title: a.p_title || a.p_file_name || "", body: a.p_body ?? null, url: a.p_url ?? null, file, ready: !file, by: me, at: now() };
      s.items[it.id] = it;
      return { status: "ok", item: itemJson(s, it, me), upload_path: file?.path ?? null };
    },
    ch_item_ready(s, me, { p_item }) {
      const it = s.items[p_item]; if (!it || it.by !== me) throw err("members only"); it.ready = true;
      const d = Object.values(s.drops).find((x) => x.item_id === it.id);
      if (d) d.seq = bumpSession(s, s.sessions[d.session_id], "drop", d.id);
      return { status: "ok", item: itemJson(s, it, me) };
    },
    ch_delete_item(s, me, { p_item }) {
      const it = s.items[p_item]; if (!it || it.by !== me) throw err("members only"); it.deleted = true;
      const d = Object.values(s.drops).find((x) => x.item_id === it.id);
      if (d) d.seq = bumpSession(s, s.sessions[d.session_id], "drop", d.id);
      return { status: "ok" };
    },
    ch_desk_layout(s, me, { p_class, p_mode }) { member(s, p_class, me); const l = s.layouts[`${p_class}|${me}|${p_mode}`]; return { mode: p_mode, scope: "me", windows: l || null, updated_at: null }; },
    ch_desk_layout_save(s, me, { p_class, p_mode, p_windows }) { member(s, p_class, me); s.layouts[`${p_class}|${me}|${p_mode}`] = p_windows; return { status: "ok" }; },
    // The desk's channel (1320/1330). The demo has no Realtime rules: the class topic, always a small room.
    ch_desk_channel(s, me, { p_class }) { member(s, p_class, me); const n = s.members.filter((x) => x.class_id === p_class).length;
      return { topic: `space:${p_class}`, me, people: n, big: false, gap_ms: 0, next_ms: 20000, role: member(s, p_class, me).role || "member", hidden: [] }; },
    ch_desk_here(s, me, { p_class, p_session }) { member(s, p_class, me); const x = p_session ? s.sessions[p_session] : null;
      return { status: "ok", seq: x ? x.seq : null, here: null, faces: [], followers: 0, hidden: [], people: s.members.filter((m) => m.class_id === p_class).length, big: false, gap_ms: 0, next_ms: 20000 }; },
    ch_desk_follow() { return { status: "ok", follows: null }; },
    // Demo only (not a real endpoint): the sample lecture plays fast, so "now" in the lecture is set to its clock.
    ch_demo_clock(s, me, { p_session, p_ms }) { const x = s.sessions[p_session]; member(s, x.class_id, me); x.started_at = new Date(Date.now() - p_ms).toISOString(); return { status: "ok" }; },
    // The lecture map (1600_lecture_map.sql): what the class adds on top of the cards every device builds by rules.
    ch_live_mark(s, me, { p_session, p_kind = "important" }) { const x = s.sessions[p_session]; if (!x) throw err("members only"); member(s, x.class_id, me);
      if (x.ended_at) return { status: "ended", t_ms: null };
      const t = Date.now() - Date.parse(x.started_at); s.marks ||= [];
      if (s.marks.some((m) => m.session_id === x.id && m.by === me && m.kind === p_kind && Date.now() - m.at < 30000)) return { status: "already", t_ms: t };
      s.marks.push({ session_id: x.id, by: me, kind: p_kind, t_ms: t, at: Date.now() }); bumpSession(s, x, "marks", null); return { status: "ok", t_ms: t }; },
    ch_live_marks(s, me, { p_session }) { const x = s.sessions[p_session]; member(s, x.class_id, me); return { moments: lostCounts(s, x.id, null), mine: (s.marks || []).filter((m) => m.session_id === x.id && m.by === me).map(({ t_ms, kind }) => ({ t_ms, kind })) }; },
    ch_map_state(s, me, { p_session }) { const x = s.sessions[p_session]; if (!x) throw err("members only"); member(s, x.class_id, me); const M = map(s, x.id);
      return { session_id: x.id, ai_on: !s.mapAiOff, hidden: M.hidden.map((h) => ({ card: h.card, mine: h.by === me })),
        questions: M.questions.map((q) => ({ id: q.id, card: q.card, t_ms: q.t_ms, text: q.text, mine: q.by === me, at: q.at })),
        gists: Object.values(M.gists).sort((a, b) => String(a.part).localeCompare(String(b.part))), lost: lostCounts(s, x.id, "lost") }; },
    ch_map_hide(s, me, { p_session, p_card, p_hidden = true }) { const x = s.sessions[p_session]; member(s, x.class_id, me); const M = map(s, x.id);
      if (!/^[a-z]{2,10}:[A-Za-z0-9_-]{1,64}$/.test(p_card || "")) throw err("p_card", 400);
      M.hidden = M.hidden.filter((h) => h.card !== p_card); if (p_hidden) M.hidden.push({ card: p_card, by: me });
      bumpSession(s, x, "map", null); return { status: "ok" }; },
    ch_map_ask(s, me, { p_session, p_text, p_card = null, p_t_ms = null }) { const x = s.sessions[p_session]; member(s, x.class_id, me); const M = map(s, x.id);
      const t = String(p_text || "").replace(/\s+/g, " ").trim(); if (!t || t.length > 280 || /https?:\/\/|www\./i.test(t)) return { status: "bad_text", question: null };
      if (M.questions.filter((q) => q.by === me).length >= 20) return { status: "slow_down", question: null };
      const q = { id: rid(), card: p_card, t_ms: p_t_ms ?? Date.now() - Date.parse(x.started_at), text: t, by: me, at: now() }; M.questions.push(q);
      bumpSession(s, x, "map", null); return { status: "ok", question: { id: q.id, card: q.card, text: t, mine: true } }; },
    ch_map_question_remove(s, me, { p_question }) { for (const [sid, M] of Object.entries(s.map || {})) { const q = M.questions.find((y) => y.id === p_question);
      if (!q) continue; const x = s.sessions[sid]; const m = member(s, x.class_id, me); if (q.by !== me && !["owner", "helper"].includes(m.role)) return { status: "not_allowed" };
      M.questions = M.questions.filter((y) => y !== q); bumpSession(s, x, "map", null); return { status: "ok" }; } throw err("members only"); },
    ch_map_gist_put(s, me, { p_session, p_part, p_title, p_gist, p_sources, p_lang = null }) { const x = s.sessions[p_session]; const m = member(s, x.class_id, me);
      if (s.mapAiOff) return { status: "ai_off" };
      if (x.listening?.by?.user_id !== me && !["owner", "helper"].includes(m.role)) return { status: "not_allowed" };
      const ids = new Set(s.segments.filter((g) => g.session_id === x.id).map((g) => String(g.segment_id)));
      if (!ids.has(String(p_part)) || !Array.isArray(p_sources) || !p_sources.length || p_sources.some((y) => !ids.has(String(y)))) return { status: "bad_sources" };
      if (!p_title || !p_gist || p_title.length > 60 || p_gist.length > 220 || /https?:\/\/|www\.|</i.test(p_title + p_gist)) return { status: "bad_text" };
      map(s, x.id).gists[p_part] = { part: p_part, title: p_title, gist: p_gist, sources: p_sources, lang: p_lang, at: now() };
      bumpSession(s, x, "map", null); return { status: "ok" }; },
    // A member's Mac sends transcript lines (demo + tests only use this to stand in for the Mac).
    ch_live_transcript_push(s, me, { p_session, p_segments }) {
      const x = s.sessions[p_session]; member(s, x.class_id, me);
      for (const g of p_segments) { const seq = bumpSession(s, x, "transcript", null); s.segments.push({ segment_id: rid(), session_id: x.id, n: g.n, t_ms: g.t_ms, end_ms: g.end_ms ?? null, text: g.text, lang: g.lang ?? null, seq }); }
      x.listening = { on: true, by: who(s, x.class_id, me), since: x.listening?.since || now(), stale: false, mine: false, source_id: null };
      return { status: "ok", accepted: p_segments.length, skipped: 0, seq: x.seq };
    },
  };
  return {
    call(uid, name, args = {}) {
      const f = E[name]; if (!f) throw err(`mock: ${name} is not in the demo server`, 404);
      if (!uid) throw err("sign in first", 401);
      return tx((s) => f(s, uid, args));
    },
    endpoints: Object.keys(E),
  };
}

/** A store in plain memory (tests). */
export function memoryStore(init = emptyState()) { let s = init; return { read: () => s, write: (n) => { s = n; } }; }
