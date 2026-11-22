// The room's realtime rules (classhub/REALTIME-ARCHITECTURE.md §11, review R1–R5). Pure logic: the backend, timers and
// randomness are injected, so the unit tests, the load test and the desk run the very same code.
//
//   small room (≤ 30 people in the class)  Presence ("who's here"), cursors (≤ 20 here), every change noticed at once
//   big room   (> 30)                      no Presence: "N here" + owners/helpers from the server heartbeat
//                                          (ch_desk_here); cursors only from an owner/helper you follow; joins
//                                          spread over up to 15 s; notices coalesced by the server (gap_ms); a
//                                          closed channel is rejoined with jittered back-off while the heartbeat
//                                          keeps the desk up to date (polling)
//   always                                 the members-only desk topic with a key that changes when someone is removed
//                                          ("rekey" → fetch the new topic; "members only" → leave the class at once);
//                                          people you hid are never shown; while you hide anyone you send nothing.

/** Join delay (ms) in a big room: 300 desks opening at 9:00 join over ~12 s instead of in the same second. */
export const joinDelay = (people, big, rand = Math.random) => (big ? Math.floor(rand() * Math.min(15000, people * 40)) : 0);

/** Extra wait before a notice-driven pull: spread over the server's notice gap so the next notice finds the room done. */
export const pullSpread = (people, gapMs, rand = Math.random) => (people > 10 ? rand() * Math.min(1500, Math.max(gapMs || 0, people * 5)) : 0);

/** Rejoin back-off after the channel closed (a closed channel in a big room must not rejoin in lock-step). */
export const backoff = (attempt, rand = Math.random) => Math.round(Math.min(60000, 1000 * 2 ** Math.min(attempt, 6)) * (0.5 + rand()));

/** Cursor packets/s an owner/helper sends to their followers in a big room: about 100 delivered/s for the whole room
 *  (`here` people could be listening on the sub-topic, so the rate is set by them, not by the follower count). */
export const followRate = (here) => Math.max(0.25, Math.min(12, 100 / Math.max(1, here - 1)));

/** Presence → the people to show: the key must be the id it claims (no one can wear a classmate's name), it must be a
 *  member (the name comes from the class list, not the packet), never me, never someone I hid. */
export function visiblePeople(list, { me, members, hidden = new Set() }) {
  const byId = new Map((members || []).map((m) => [m.user_id, m]));
  const out = [], seen = new Set();
  for (const p of list || []) {
    if (!p || !p.u || p.key !== p.u || p.u === me || hidden.has(p.u) || seen.has(p.u)) continue;
    const m = byId.get(p.u); if (!m) continue;
    seen.add(p.u); out.push({ ...p, n: m.name });
  }
  return out;
}

/** Should a classmate's cursor packet be drawn? Known member, not hidden, not me. Returns the name to show (or null). */
export function cursorName(p, { me, members, hidden = new Set() }) {
  if (!p?.u || p.u === me || hidden.has(p.u)) return null;
  const m = (members || []).find((x) => x.user_id === p.u);
  return m ? String(m.name || "Classmate").slice(0, 30) : null;
}

/**
 * One desk's realtime connection to a class.
 *   be       { call(name, args), joinTopic(topic, { presence }) → Channel }
 *   Channel  { onNotice, onStatus, onBroadcast(event), onPresence, send, track, leave }
 * Gives the same Channel interface to DeskSync and the desk, and survives swapping the underlying channel (rekey,
 * back-off rejoin). Events: onRoom(info) after ch_desk_channel / heartbeat, onRemoved() when the server says members only.
 */
export class DeskRoom {
  constructor({ be, classId, rand = Math.random, setTimeout: st = globalThis.setTimeout, clearTimeout: ct = globalThis.clearTimeout,
                onRoom = () => {}, onRemoved = () => {}, onHere = () => {} }) {
    // called as this.st(…): wrapped, because the browser's own setTimeout throws "Illegal invocation" when its `this` is
    // the room — which silently killed every rejoin and kept the status from reaching DeskSync (found 22 Nov)
    Object.assign(this, { be, classId, rand, st: (f, ms) => st(f, ms), ct: (t) => ct(t), onRoom, onRemoved, onHere });
    this.handlers = { notice: new Set(), status: new Set(), presence: new Set(), b: new Map() };
    this.ch = null; this.topic = null; this.info = null; this.meta = null; this.attempt = 0; this.stopped = false;
    this.hidden = new Set(); this.sessionId = null; this.sync = null; this.hb = null; this.down = true; this.removed = false;
  }
  get big() { return !!this.info?.big; }
  get people() { return this.info?.people || 0; }
  /** I hide someone → this device sends nothing (no Presence, no cursor), as in the hub. */
  get quiet() { return this.hidden.size > 0; }

  async start() {
    let info = null;
    for (let k = 0; ; k++) {   // a crowd opening at once: retry a dropped request after a jittered wait, not in lock-step
      try { info = await this.fetchInfo(); break; }
      catch (e) { if (!/fetch|network/i.test(e?.message || "") && !e?.network || k >= 4 || this.stopped) throw e;
        await new Promise((r) => { this.joinT = this.st(r, 500 * 2 ** k * (1 + this.rand())); }); }
    }
    if (!info) return null;
    // the desk works from its first load (RPC) at once; only the channel join waits in a big room
    const wait = joinDelay(info.people, info.big, this.rand);
    if (wait) this.joinT = this.st(() => this.join(info.topic), wait); else this.join(info.topic);
    return info;
  }
  async fetchInfo() {
    try {
      const info = await this.be.call("ch_desk_channel", { p_class: this.classId });
      this.info = info; this.hidden = new Set(info.hidden || []); this.onRoom(info); return info;
    } catch (e) { if (isRemoved(e)) this.gone(); else throw e; return null; }
  }
  join(topic) {
    if (this.stopped) return;
    this.leaving = true; try { this.ch?.leave(); } finally { this.leaving = false; } this.topic = topic;
    const ch = this.be.joinTopic(topic, { presence: !this.big, key: this.info?.me });
    this.ch = ch;
    ch.onNotice((p) => this.emit("notice", p));
    ch.onPresence((l) => this.emit("presence", l));
    ch.onStatus((s) => this.status(ch, s));
    ch.onBroadcast?.("rekey", () => this.rekey());
    for (const [ev, set] of this.handlers.b) for (const fn of set) ch.onBroadcast(ev, fn);
  }
  status(ch, s) {
    // the last few channel states, for diagnosing a desk that fell behind (window.desk.room.statusLog)
    (this.statusLog ||= []).push(`${ch === this.ch ? "" : "old:"}${s}@${Math.round((typeof performance !== "undefined" ? performance.now() : 0))}`); if (this.statusLog.length > 24) this.statusLog.shift();
    if (ch !== this.ch) return;
    if (s === "SUBSCRIBED") { this.attempt = 0; this.down = false; this.ct(this.rejoinT); if (this.meta && !this.quiet && !this.big) ch.track(this.meta); }
    else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") {
      this.down = true;
      // Leave and come back after a jittered back-off. A big room does it so the library doesn't rejoin everyone in
      // lock-step; a small room does it too, because a join that timed out on a slow phone or a busy laptop was never
      // retried (found 22 Nov under CPU throttling: the classmate's desk got no notices at all). Meanwhile DeskSync
      // pulls every few seconds and the big room's heartbeat polls, so the desk keeps up.
      if (!this.stopped && !this.removed && !this.leaving) {
        // a small room gives the library a moment to recover by itself, then joins a fresh channel (a join refused in the instant before
        // the server counted you as a member, e.g. right after accepting an invite on a slow device, is never retried by the library)
        const t = this.topic, wait = this.big ? backoff(this.attempt++, this.rand) : 600 + backoff(this.attempt++, this.rand) / 2; this.ct(this.rejoinT);
        this.rejoinT = this.st(() => { if (this.topic === t && this.down && this.ch === ch) this.join(t); }, wait);
        this.hb?.soon();
      }
    }
    this.emit("status", s);
  }
  async rekey() {
    // Someone left or was removed: the class has a new topic. Members fetch it; a removed person gets "members only".
    const info = await this.fetchInfo(); if (!info || this.stopped) return;
    if (info.topic === this.topic) return;
    const wait = this.big ? Math.floor(this.rand() * Math.min(5000, info.people * 15)) : 0;
    this.ct(this.rekeyT); this.rekeyT = this.st(() => this.join(info.topic), wait);
  }
  gone() {
    if (this.removed) return; this.removed = true;
    this.leave(); this.onRemoved();
  }
  emit(k, v) { for (const fn of this.handlers[k]) { try { fn(v); } catch (e) { console.error(e); } } }

  // ── the Channel interface ──
  onNotice(fn) { this.handlers.notice.add(fn); return () => this.handlers.notice.delete(fn); }
  onStatus(fn) { this.handlers.status.add(fn); return () => this.handlers.status.delete(fn); }
  onPresence(fn) { this.handlers.presence.add(fn); return () => this.handlers.presence.delete(fn); }
  onBroadcast(ev, fn) { if (!this.handlers.b.has(ev)) this.handlers.b.set(ev, new Set()); this.handlers.b.get(ev).add(fn); this.ch?.onBroadcast(ev, fn); return () => this.handlers.b.get(ev)?.delete(fn); }
  send(ev, payload) { if (this.quiet || this.down || !this.ch) return null; return this.ch.send(ev, payload); }
  track(meta) { this.meta = meta; if (this.quiet || this.big || !this.ch || this.down) return null; return this.ch.track(meta); }
  leave() { this.stopped = true; this.ct(this.joinT); this.ct(this.rejoinT); this.ct(this.rekeyT); this.hb?.stop(); this.ch?.leave(); this.ch = null; }

  /** A desk calls this for a lecture (or null: the course board). Big rooms start the heartbeat. */
  attach(sync, sessionId) { this.sync = sync; this.sessionId = sessionId; this.hb?.stop(); this.hb = null;
    if (this.big) { this.hb = new Heartbeat({ room: this }); this.hb.start(); } }

  /** Any ch_* call answered "members only": you were removed — leave now (R4). */
  check(e) { if (isRemoved(e)) this.gone(); }
}

export const isRemoved = (e) => e && (e.code === "42501" || /members only/i.test(e.message || ""));

/** Big rooms: "I'm here" every ~20 s (jittered), every ~5 s while the channel is down. Pulls when the server's number
 *  is newer than ours (the trailing change of a coalesced burst; or everything, when the channel is closed). */
export class Heartbeat {
  constructor({ room }) { this.room = room; this.t = null; this.stopped = false; this.last = null; }
  start() { this.next(Math.floor(this.room.rand() * 3000)); }
  stop() { this.stopped = true; this.room.ct(this.t); }
  soon() { if (!this.stopped) this.next(Math.floor(1000 + this.room.rand() * 4000)); }
  next(ms) { this.room.ct(this.t); this.t = this.room.st(() => this.beat(), ms); }
  async beat() {
    const R = this.room; if (this.stopped) return;
    let ms = 20000;
    try {
      const r = await R.be.call("ch_desk_here", { p_class: R.classId, p_session: R.sessionId });
      this.last = r; ms = r.next_ms || ms;
      if (r.hidden) R.hidden = new Set(r.hidden);
      if (r.status === "ok") {
        R.onHere(r);
        if (R.sync && typeof r.seq === "number" && r.seq > R.sync.seq) R.sync.pullSoon();
      }
    } catch (e) { R.check(e); }
    if (R.down) ms = Math.min(ms, 5000);
    if (!this.stopped) this.next(Math.floor(ms * (0.75 + R.rand() * 0.5)));
  }
}
