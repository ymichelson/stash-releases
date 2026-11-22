// One class desk kept in step with the server: notice → pull (classhub/REALTIME-ARCHITECTURE.md §1, §6).
// A notice on space:<class> says "something changed, change number N". If N is newer than ours we pull everything
// after our number once (notices that arrive meanwhile fold into one more pull). A missed notice costs nothing: every
// (re)connect pulls, and a safety poll runs every 20 s while the page is visible. `reset` → reload from scratch.
//
// Works for a live lecture (ch_live_state / ch_live_changes: drops, transcript, board, listening state) and for the
// course board between lectures (ch_board / ch_board_changes). Pure logic: `call` and `channel` are injected.

export class DeskSync {
  /**
   * call(name, args) · channel = { onNotice(fn), onStatus(fn) } (the class's realtime channel)
   * classId · sessionId (live lecture) or null (course board)
   * onLoad(view) · onChanges(changes, view) · onSession(notice) — a lecture started/ended in this class
   */
  /**
   * minGapMs: notice-driven pulls start at least this far apart (a member can broadcast fake notices on the channel —
   *   Realtime can't tell them from the database's — so a flood must not turn into a pull storm; THREAT-MODEL T4 #3).
   * spread(): extra random wait (ms) before a notice-driven pull, so a lecture hall doesn't pull in the same instant.
   */
  constructor({ call, channel, classId, sessionId = null, pollMs = 20000, downPollMs = 1500, minGapMs = 250, spread = () => 0,
                onLoad = () => {}, onChanges = () => {}, onSession = () => {}, now = () => Date.now(), rand = Math.random }) {
    Object.assign(this, { call, channel, classId, sessionId, pollMs, downPollMs, minGapMs, spread, onLoad, onChanges, onSession, now, rand });
    this.seq = 0; this.boardId = null; this.pulling = null; this.again = false; this.pulls = 0; this.stopped = false; this.lastNoticeAt = 0;
    this.lastPullAt = -Infinity; this.soon = null;
  }
  async start() {
    // The first load survives a crowd: when 300 desks open in the same second the gateway may drop some requests
    // (network error, 5xx) — try again after a jittered wait (0.5–1.5 s, 1–3 s, 2–6 s, 4–12 s), never in lock-step.
    for (let k = 0; ; k++) {
      try { await this.reload(); break; }
      catch (e) { if (!e?.network && !/fetch|network/i.test(e?.message || "") || k >= 4 || this.stopped) throw e;
        await new Promise((r) => setTimeout(r, 500 * 2 ** k * (1 + this.rand()))); }
    }
    this.offNotice = this.channel.onNotice((p) => this.notice(p));
    // Catch-up, so a missed notice never leaves the desk behind for long: pull when the channel (re)connects; while
    // it is down, pull every few seconds; when the page comes back to the front or the network comes back, pull at once;
    // and the slow poll as the last net.
    this.offStatus = this.channel.onStatus((s) => {
      if (s === "SUBSCRIBED") { this.upAgain(); if (this.view) this.pull(); }
      else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") this.goneDown();
    });
    if (this.channel.down) this.goneDown();   // it went down before we were listening
    if (this.pollMs && typeof setInterval === "function") this.timer = setInterval(() => { if (!hidden()) this.pull(); }, this.pollMs);
    if (typeof document !== "undefined" && typeof addEventListener === "function") {
      this.onBack = () => { if (!hidden() && this.view && !this.stopped) this.pull(); };
      document.addEventListener("visibilitychange", this.onBack); addEventListener("online", this.onBack);
    }
    return this.view;
  }
  goneDown() { if (this.downTimer || !this.downPollMs || typeof setInterval !== "function" || this.stopped) return;
    if (this.view && !hidden()) this.pull();   // whatever the drop may have cost, fetch it now
    this.downTimer = setInterval(() => { if (!hidden()) this.pull(); }, this.downPollMs); }
  upAgain() { clearInterval(this.downTimer); this.downTimer = 0; }
  stop() { this.stopped = true; this.offNotice?.(); this.offStatus?.(); clearInterval(this.timer); this.upAgain(); clearTimeout(this.soon?.t); this.soon = null;
    if (this.onBack) { document.removeEventListener("visibilitychange", this.onBack); removeEventListener("online", this.onBack); } }

  async reload() {
    if (this.sessionId) {
      const [s, b] = await Promise.all([
        this.call("ch_live_state", { p_session: this.sessionId, p_transcript_lines: 500 }),
        this.call("ch_board", { p_class: this.classId, p_session: this.sessionId }),
      ]);
      // Two calls = two snapshots. Continue from the OLDER number: a change that landed between them is then pulled
      // again (applying twice is harmless) instead of being skipped for good.
      this.seq = Math.min(s.seq, b.seq); this.boardId = b.board.board_id;
      this.view = { session: s.session, drops: new Map(s.drops.map((d) => [d.drop_id, d])),
        segments: new Map(s.transcript.segments.map((g) => [g.segment_id, g])), board: b.objects, boardId: this.boardId, seq: this.seq, hasRecap: !!s.has_recap };
    } else {
      const b = await this.call("ch_board", { p_class: this.classId });
      this.seq = b.seq; this.boardId = b.board.board_id;
      this.view = { session: null, drops: new Map(), segments: new Map(), board: b.objects, boardId: this.boardId, seq: this.seq };
    }
    this.onLoad(this.view);
    return this.view;
  }

  notice(p) {
    if (this.stopped || !p) return null;
    this.lastNoticeAt = this.now();
    const mine = this.sessionId ? p.session_id === this.sessionId : p.board_id === this.boardId;
    if (!mine) { if (p.session_id && p.kind === "session") this.onSession(p); return null; }
    if (typeof p.seq === "number" && p.seq <= this.seq) return null;
    return this.pullSoon();
  }

  /** A notice-driven pull: at most one waiting, at least minGapMs after the last pull started, plus spread(). */
  pullSoon() {
    if (this.soon) return this.soon.p;
    const wait = Math.max(0, this.lastPullAt + this.minGapMs - this.now()) + Math.max(0, Number(this.spread()) || 0);
    if (wait <= 0) return this.pull();
    let done; const p = new Promise((r) => { done = r; });
    this.soon = { p, t: setTimeout(() => { this.soon = null; this.pull().then(done, done); }, wait) };
    return p;
  }

  /** Fetch everything after our change number; concurrent calls fold into one more pull. */
  pull() {
    if (this.stopped || !this.view) return Promise.resolve();
    if (this.pulling) { this.again = true; return this.pulling; }
    this.pulling = (async () => {
      try {
        do {
          this.again = false; this.pulls++; this.lastPullAt = this.now();
          const r = this.sessionId
            ? await this.call("ch_live_changes", { p_session: this.sessionId, p_after: this.seq })
            : await this.call("ch_board_changes", { p_board: this.boardId, p_after: this.seq });
          if (r.reset) { await this.reload(); continue; }
          if (r.seq < this.seq) continue;                          // an older answer overtaken by a newer one
          // More than 500 transcript lines changed (a laptop asleep for half an hour): the answer holds the OLDEST
          // 500, and taking its number would skip the newest lines for good. Take the rest of the answer, then the
          // latest 500 lines from ch_live_state (the board and its queue of your writes are left alone).
          if (r.segments_more) { await this.latestLines(r); continue; }
          this.apply(r);
        } while (this.again && !this.stopped);
      } catch (e) { /* network: the next notice, reconnect or poll tries again */ }
      finally { this.pulling = null; }
    })();
    return this.pulling;
  }

  async latestLines(r) {
    const s = await this.call("ch_live_state", { p_session: this.sessionId, p_transcript_lines: 500 });
    this.view.segments = new Map(s.transcript.segments.map((g) => [g.segment_id, g]));
    return this.apply({ ...r, segments: s.transcript.segments });
  }

  apply(r) {
    const v = this.view;
    const changes = { session: null, drops: [], segments: [], board: [] };
    if (r.session) { const was = v.session; v.session = r.session; if (JSON.stringify(was) !== JSON.stringify(r.session)) changes.session = r.session; }
    for (const d of r.drops || []) { if (d.removed) v.drops.delete(d.drop_id); else v.drops.set(d.drop_id, d); changes.drops.push(d); }
    for (const g of r.segments || []) { v.segments.set(g.segment_id, g); changes.segments.push(g); }
    const objs = this.sessionId ? r.board?.objects : r.objects;
    if (this.sessionId && r.board && !this.boardId) this.boardId = r.board.board_id;
    for (const o of objs || []) changes.board.push(o);
    if (r.recap_changed) { v.hasRecap = true; changes.recap = true; }
    this.seq = v.seq = r.seq;
    if (changes.session || changes.recap || changes.drops.length || changes.segments.length || changes.board.length) this.onChanges(changes, v);
    return changes;
  }

  transcript() { return [...this.view.segments.values()].sort((a, b) => a.t_ms - b.t_ms); }
  drops() { return [...this.view.drops.values()].sort((a, b) => a.t_ms - b.t_ms); }
}
const hidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";

/** Throttle with a trailing call: at most one call every `ms`, and the last value always goes out. */
export function throttle(fn, ms) {
  let last = 0, timer = null, args = null;
  const run = () => { timer = null; last = Date.now(); fn(...args); };
  const t = (...a) => { args = a; const wait = ms - (Date.now() - last); if (wait <= 0 && !timer) run(); else if (!timer) timer = setTimeout(run, Math.max(0, wait)); };
  t.cancel = () => { clearTimeout(timer); timer = null; };
  return t;
}

/** Cursor (and drag) packets per second each sender may send in a room of `n` people (REALTIME-ARCHITECTURE.md §7).
 *  Supabase counts a broadcast once per RECEIVER, so the room's total is n × rate × (n − 1): this keeps it near
 *  100 delivered messages/s when everyone moves at once (2 people: 12/s each; 10: ~1.1/s; 30+: 0.5/s, eased). */
export const cursorRate = (n) => { if (n > CURSOR_MAX_PEOPLE) return 0; const k = Math.max(1, n) * Math.max(1, n - 1); return Math.max(0.5, Math.min(12, 100 / k)); };
/** Above this many people here, nobody sends cursors or drag previews (0/s): at the 0.5/s floor a room of n costs
 *  0.5·n·(n−1) messages/s when everyone moves — 300 students would be ~45,000/s against Pro's 500/s, and once the
 *  project is over its rate Realtime drops messages for everyone, notices included. 20 → at most 190/s. */
export const CURSOR_MAX_PEOPLE = 20;
/** Only send a cursor when it really moved (board units). */
export const MOVE_MIN = 4;
