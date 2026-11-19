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
    listening: x.listening || { on: false, by: null, since: null, stale: false, mine: false, source_id: null }, focus: null, primary_source: null, allow_listen: true });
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
        .map((x) => ({ ...sessionJson(s, x, me), drop_count: Object.values(s.drops).filter((d) => d.session_id === x.id).length, segment_count: s.segments.filter((g) => g.session_id === x.id).length, has_recap: false })), next_before: null }; },
    ch_live_recap(s, me, { p_session }) { const x = s.sessions[p_session]; member(s, x.class_id, me); return { session: sessionJson(s, x, me), recap: null, drops: [], board: null, transcript: null, attended: null }; },
    ch_live_end(s, me, { p_session }) { const x = s.sessions[p_session]; member(s, x.class_id, me); x.ended_at = now(); bumpSession(s, x, "session", x.id); return { status: "ok", session: sessionJson(s, x, me) }; },
    ch_live_join(s, me, { p_session }) { const x = s.sessions[p_session]; if (!x) throw err("members only"); member(s, x.class_id, me);
      return { session: sessionJson(s, x, me), me: { joined_at: now(), last_seen_at: null, follow_live: false } }; },
    ch_live_state(s, me, { p_session }) {
      const x = s.sessions[p_session]; if (!x) throw err("members only"); member(s, x.class_id, me);
      const b = boardFor(s, x.class_id, x.id);
      return { seq: x.seq, session: sessionJson(s, x, me), me: null,
        drops: Object.values(s.drops).filter((d) => d.session_id === x.id && visibleItem(s.items[d.item_id])).map((d) => dropJson(s, d, me)).sort((a, b) => b.t_ms - a.t_ms),
        board: b ? { board_id: b.id, objects: Object.values(s.objects).filter((o) => o.board_id === b.id && !o.deleted).map((o) => objJson(s, o)) } : null,
        transcript: { source: null, segments: s.segments.filter((g) => g.session_id === x.id), total: 0 }, has_recap: false };
    },
    ch_live_changes(s, me, { p_session, p_after = 0 }) {
      const x = s.sessions[p_session]; if (!x) throw err("members only"); member(s, x.class_id, me);
      const b = boardFor(s, x.class_id, x.id);
      return { seq: x.seq, reset: p_after > x.seq, session: sessionJson(s, x, me),
        drops: Object.values(s.drops).filter((d) => d.session_id === x.id && d.seq > p_after).map((d) => visibleItem(s.items[d.item_id]) ? dropJson(s, d, me) : { drop_id: d.id, removed: true, seq: d.seq }),
        segments: s.segments.filter((g) => g.session_id === x.id && g.seq > p_after), segments_more: false,
        board: b ? { board_id: b.id, objects: Object.values(s.objects).filter((o) => o.board_id === b.id && o.seq > p_after)
          .map((o) => (o.deleted ? { object_id: o.id, removed: true, seq: o.seq } : objJson(s, o))) } : null, recap_changed: false };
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
      const file = a.p_file_name ? { path: `${x.class_id}/${rid()}/${a.p_file_name}`, size: a.p_file_size, type: a.p_file_type, thumb_path: a.p_has_thumb ? `${x.class_id}/thumb-${rid()}.jpg` : null } : null;
      const it = { id: rid(), class_id: x.class_id, kind: a.p_kind, title: a.p_title || a.p_file_name || "", body: a.p_body ?? null, url: a.p_url ?? null, file, ready: !file, by: me, at: now() };
      s.items[it.id] = it;
      const d = { id: rid(), session_id: x.id, class_id: x.class_id, item_id: it.id, by: me, at: now(), t_ms: Date.now() - Date.parse(x.started_at) };
      d.seq = bumpSession(s, x, "drop", d.id); s.drops[d.id] = d;
      return { status: "ok", drop: dropJson(s, d, me), upload_path: file?.path ?? null, scope: { kind: "class", visible_to: s.members.filter((m) => m.class_id === x.class_id).length, class_name: s.classes[x.class_id].name } };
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
    // A member's Mac sends transcript lines (demo + tests only use this to stand in for the Mac).
    ch_live_transcript_push(s, me, { p_session, p_segments }) {
      const x = s.sessions[p_session]; member(s, x.class_id, me);
      for (const g of p_segments) { const seq = bumpSession(s, x, "transcript", null); s.segments.push({ segment_id: rid(), session_id: x.id, n: g.n, t_ms: g.t_ms, text: g.text, seq }); }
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
