// The shared board, kept in step with the server (classhub/REALTIME-ARCHITECTURE.md §2).
//
//  · The server orders every change (seq) and versions every object. This file turns what the canvas did
//    (a whole-desk "commit") into the few writes that describe it: put / update(version) / remove.
//  · Writes go out ONE AT A TIME, in order (a connector waits for the objects it joins), each with a client_id so a
//    retry after a network blip can never make two copies. Offline: they wait and go when the network is back.
//  · A stale update (someone changed the object since) comes back `conflict` + the newer object: we re-send only the
//    fields YOU changed on top of it, once — last gesture wins per field, a classmate's other change is kept.
//  · Remote changes are applied to the canvas unless you are holding that object (dragging / typing in it) or a
//    write of yours for it is still on its way — then they wait; the server's answer brings the final state.
//  · Undo = your own changes: ch_live_undo(action_id), which refuses if anyone changed the object since.
//  · "Only you" objects never leave the device (the caller keeps them).
// Pure logic: no DOM, no network — `call(name, args)` is injected (tests use the in-memory server).

export const FILLS = ["butter", "coral", "sky", "well"];
const STYLES = ["pill", "rect", "round", "diamond", "headline", "note", "body", ""];
const SIDES = ["l", "r", "t", "b"];
const clip = (s, n = 2000) => (typeof s === "string" ? s.slice(0, n) : "");
const pick = (v, list, d) => (list.includes(v) ? v : d);
const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
// An arrow's ends come from a classmate through the server, which stores `data` as they sent it. An end is another
// object's id, or (the far end only) a point. Anything else is dropped: a string here used to be joined into the
// arrow's SVG path as markup and ran as script for everyone who opened the board (docs/security/AUDIT-2026-12.md C2).
const objectId = (v) => (typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : null);
const point = (v) => (v && typeof v === "object" && Number.isFinite(v.x) && Number.isFinite(v.y)
  ? { x: int(v.x, -100000, 100000), y: int(v.y, -100000, 100000) } : null);

/** Canvas objects that belong to the class board (and so are synced). */
export const isShared = (o) => o && o.scope !== "me" && ["sticky", "shape", "text", "frame", "pin", "conn"].includes(o.type);

/** Server object (ch_board / ch_live_changes) → canvas object. Text only, never HTML. */
export function toCanvas(o) {
  const d = o.data || {};
  const base = { id: o.object_id, x: o.x, y: o.y, w: o.w, h: o.h, z: o.z, scope: "class", by: o.created_by?.name || "", _v: o.version,
    _last: o.updated_by?.name || o.created_by?.name || "", _lastBy: o.last_by };
  switch (o.kind) {
    case "note": return { ...base, type: "sticky", text: clip(d.text), fill: pick(d.fill, FILLS, "butter") };
    case "shape": return { ...base, type: "shape", text: clip(d.text), fill: pick(d.fill, FILLS, "sky"), style: pick(d.style, STYLES, "pill") };
    case "text": return { ...base, type: "text", text: clip(d.text), style: pick(d.style, STYLES, "") };
    case "frame": return { ...base, type: "frame", text: clip(d.text, 200) };
    case "arrow": {
      const from = objectId(d.from), to = objectId(d.to) ?? point(d.to);
      if (!from || !to) return null;   // an arrow that joins nothing we can name isn't drawn
      return { id: o.object_id, type: "conn", from, to, fs: pick(d.fs, SIDES, undefined), ts: pick(d.ts, SIDES, undefined),
        style: d.style === "stash" ? "stash" : undefined, scope: "class", _v: o.version };
    }
    case "drop": case "item": return { ...base, type: "pin", item: o.item, drop_id: o.drop_id || null, kind: o.kind };
    default: return null;   // checklist etc. from other clients: not drawn by this desk yet
  }
}

/** Canvas object → the server's {kind, x, y, w, h, data} (+ item/drop for pins). Ids inside data are server ids. */
export function toApi(c, idOf = (x) => x) {
  const g = { x: int(c.x, -100000, 100000), y: int(c.y, -100000, 100000), w: int(c.w, 1, 20000), h: int(c.h, 1, 20000) };
  switch (c.type) {
    case "sticky": return { kind: "note", ...g, data: { text: clip(c.text), fill: pick(c.fill, FILLS, "butter") } };
    case "shape": return { kind: "shape", ...g, data: { text: clip(c.text), fill: pick(c.fill, FILLS, "sky"), style: pick(c.style, STYLES, "pill") } };
    case "text": return { kind: "text", ...g, data: { text: clip(c.text), style: pick(c.style, STYLES, "") } };
    case "frame": return { kind: "frame", ...g, data: { text: clip(c.text, 200) } };
    case "conn": return { kind: "arrow", x: 0, y: 0, w: 1, h: 1, data: { from: idOf(c.from), to: idOf(c.to), ...(c.fs ? { fs: c.fs } : {}), ...(c.ts ? { ts: c.ts } : {}) } };
    case "pin": return { kind: c.drop_id ? "drop" : "item", ...g, data: {}, item: c.item?.item_id, drop: c.drop_id };
    default: return null;
  }
}

const GEOM = ["x", "y", "w", "h"];
/** What changed between two api shapes: geometry fields and/or data. */
export function delta(a, b) {
  const d = {};
  for (const k of GEOM) if (a[k] !== b[k]) d[k] = b[k];
  if (JSON.stringify(a.data) !== JSON.stringify(b.data)) d.data = b.data;
  return d;
}

const uuid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
  (c ^ (Math.random() * 16) >> (c / 4)).toString(16)));

export class BoardSync {
  /**
   * call(name, args) → answer · boardId · onApply(changes) → the caller redraws ·
   * hint(text) → a short status line · busy(id) → true while you hold that object (drag / typing)
   */
  constructor({ call, boardId, onApply = () => {}, hint = () => {}, busy = () => false, onRename = () => {} }) {
    Object.assign(this, { call, boardId, onApply, hint, busy, onRename });
    this.server = new Map();     // object_id → server canvas object (what the server last said)
    this.shadow = new Map();     // canvas id → api shape we last sent or received (what we believe is shared)
    this.ids = new Map();        // local canvas id → server object_id (objects you made, once saved)
    this.queue = []; this.running = null; this.offline = false;
    this.undoStack = []; this.redoStack = []; this.group = null;
    this.pendingFor = new Map(); // canvas id → writes still on their way
    this.held = new Map();       // object_id → remote change waiting until you let go
  }
  idOf(cid) { return this.ids.get(cid) || cid; }

  /** First load (or a reset): the server's board becomes the canvas's board. Returns canvas objects. */
  load(objects) {
    this.server.clear(); this.shadow.clear();
    const out = [];
    for (const o of objects) {
      const c = toCanvas(o); if (!c) continue;
      this.server.set(o.object_id, c); this.shadow.set(c.id, toApi(c)); out.push(c);
    }
    return out;
  }

  /** The canvas committed a change: send the writes that describe it. `objs` = all canvas objects now. */
  commit(objs, label = "") {
    const now = new Map(objs.filter(isShared).map((o) => [o.id, o]));
    const ops = [];
    for (const [id, o] of now) {
      const api = toApi(o, (x) => this.idOf(x)); if (!api) continue;
      const was = this.shadow.get(id);
      if (!was) ops.push({ op: "put", cid: id, api, client: uuid() });
      else { const d = delta(was, api); if (Object.keys(d).length) ops.push({ op: "update", cid: id, api, d }); }
      this.shadow.set(id, api);
    }
    for (const id of [...this.shadow.keys()]) if (!now.has(id)) { ops.push({ op: "remove", cid: id }); this.shadow.delete(id); }
    // connectors after the objects they join; removals of connectors before their ends
    ops.sort((a, b) => rank(a) - rank(b));
    if (!ops.length) return [];
    const group = { label, ops, actions: [] };
    if (!this.replaying) { this.undoStack.push(group); this.redoStack = []; }
    for (const op of ops) { op.group = group; this.enqueue(op); }
    return ops;
  }

  enqueue(op) {
    this.queue.push(op);
    this.pendingFor.set(op.cid, (this.pendingFor.get(op.cid) || 0) + 1);
    return this.drain();
  }
  /** Send queued writes one by one. A network failure keeps the write and retries with backoff. */
  drain() {
    if (this.running) return this.running;
    if (!this.queue.length) return Promise.resolve();            // (an empty run would finish before it is stored)
    this.running = (async () => {
      await null;
      let wait = 500;
      while (this.queue.length) {
        const op = this.queue[0], key = op.cid;
        try { await this.send(op); this.offline = false; wait = 500; }
        catch (e) {
          if (isNetwork(e)) { this.offline = true; this.hint("Offline — your changes will be sent when you're back"); await sleep(wait); wait = Math.min(wait * 2, 8000); continue; }
          this.hint(friendly(e)); // a refusal (members only, bad data): drop that write, the next pull repairs the view
        }
        this.queue.shift();
        const n = (this.pendingFor.get(key) || 1) - 1; if (n) this.pendingFor.set(key, n); else this.pendingFor.delete(key);
        if (!this.pendingFor.has(key)) this.release(this.idOf(op.cid));
      }
      this.running = null;
    })();
    return this.running;
  }

  async send(op) {
    const oid = this.ids.get(op.cid) || (this.server.has(op.cid) ? op.cid : null);
    if (op.op === "put") {
      const a = op.api;
      if (a.kind === "arrow" && (!isUuid(a.data.from) || !isUuid(a.data.to))) {    // ends saved by now? use their server ids
        a.data.from = this.idOf(a.data.from); a.data.to = this.idOf(a.data.to);
        if (!isUuid(a.data.from) || !isUuid(a.data.to)) return;                       // an end was never saved: skip
      }
      const r = await this.call("ch_board_put", { p_board: this.boardId, p_client_id: op.client, p_kind: a.kind, p_x: a.x, p_y: a.y,
        p_w: a.w, p_h: a.h, p_data: a.data, p_item: a.kind === "item" ? a.item : null, p_drop: a.kind === "drop" ? a.drop : null });
      if (r.status === "slow_down") { await sleep(1500); throw netErr(); }
      if (!r.object) return this.hint(r.status === "not_allowed" ? "Only members who may add can change the board" : "Not saved");
      if (op.redo) {                                           // not on your canvas yet: it appears under its server id
        op.cid = r.object.object_id; this.remember(r.object, op.cid);
        if (r.action_id) op.group.actions.push(r.action_id);
        const made = toCanvas(r.object);
        return made ? this.onApply({ upsert: [made], remove: [] }) : undefined;
      }
      this.ids.set(op.cid, r.object.object_id);
      this.remember(r.object, op.cid);
      if (r.action_id) op.group.actions.push(r.action_id);
      if (op.cid !== r.object.object_id) this.onRename(op.cid, r.object.object_id);
      return;
    }
    if (!oid) return;                                           // never reached the server (its put failed): nothing to do
    if (op.op === "remove") {
      const r = await this.call("ch_board_remove", { p_object: oid });
      if (r.status === "slow_down") { await sleep(1500); throw netErr(); }
      this.server.delete(oid);
      if (r.action_id) op.group.actions.push(r.action_id);
      return;
    }
    // update: send the fields you changed, on the version we know; one rebase on conflict
    for (let attempt = 0; attempt < 2; attempt++) {
      const v = this.server.get(oid)?._v ?? 1;
      const r = await this.call("ch_board_update", { p_object: oid, p_version: v, p_x: op.d.x ?? null, p_y: op.d.y ?? null,
        p_w: op.d.w ?? null, p_h: op.d.h ?? null, p_data: op.d.data ?? null });
      if (r.status === "ok") { this.remember(r.object, op.cid); if (r.action_id) op.group.actions.push(r.action_id); return; }
      if (r.status === "slow_down") { await sleep(1500); throw netErr(); }
      if (r.status === "conflict" && r.object) { this.remember(r.object, null); continue; }   // rebase: same fields, newer version
      return this.hint(r.status === "not_allowed" ? "Only members who may add can change the board" : "Not saved");
    }
    this.hint("Someone else is moving this too");
  }
  remember(o, cid) {
    const c = toCanvas(o); if (!c) return;
    this.server.set(o.object_id, c);
    if (cid) {
      this.shadow.set(cid, toApi(c, (x) => this.idOf(x)));
      // the answer is the truth (after a rebase it also holds a classmate's change): show it once your writes landed
      this.held.set(o.object_id, c);
    }
  }

  /** Changes from the server (ch_live_changes .board.objects / ch_board_changes .objects). Returns what the canvas
   *  should do: { upsert: canvas objects, remove: ids } — held objects are skipped and re-offered on release. */
  apply(objects) {
    const upsert = [], remove = [];
    for (const o of objects) {
      const oid = o.object_id;
      if (o.removed) {
        if (this.server.has(oid) || this.shadow.has(this.localOf(oid))) { this.server.delete(oid); const cid = this.localOf(oid); this.shadow.delete(cid); remove.push(cid); }
        continue;
      }
      const c = toCanvas(o); if (!c) continue;
      const had = this.server.get(oid);
      if (had && had._v >= c._v) continue;                      // already have it (or newer, from our own answer)
      this.server.set(oid, c);
      const cid = this.localOf(oid);
      if (this.pendingFor.has(cid) || this.busy(cid)) { this.held.set(oid, c); continue; }
      this.shadow.set(cid, toApi(c, (x) => this.idOf(x)));
      upsert.push(this.local({ ...c, id: cid }));
    }
    if (upsert.length || remove.length) this.onApply({ upsert, remove });
    return { upsert, remove };
  }
  /** You let go of an object (or its write landed): show the newest server state if it differs from yours. */
  release(oid) {
    const c = this.held.get(oid); if (!c) return;
    const cid = this.localOf(oid);
    if (this.pendingFor.has(cid) || this.busy(cid)) return;
    this.held.delete(oid);
    const now = this.server.get(oid) || c;
    this.shadow.set(cid, toApi(now, (x) => this.idOf(x)));
    this.onApply({ upsert: [this.local({ ...now, id: cid })], remove: [] });
  }
  /** A connector from the server names server ids; on this canvas your own new objects may still carry local ids. */
  local(c) { if (c.type === "conn") { c.from = this.localOf(c.from); c.to = this.localOf(c.to); } return c; }
  localOf(oid) { for (const [cid, id] of this.ids) if (id === oid) return cid; return oid; }

  /** Undo YOUR last change (all writes of that gesture). */
  async undo() {
    const g = this.undoStack.pop(); if (!g) return this.hint("Nothing to undo");
    await this.drain();
    let changed = 0;
    for (const a of [...g.actions].reverse()) {
      const r = await this.call("ch_live_undo", { p_action: a });
      if (r.status === "changed_since") changed++;
    }
    this.redoStack.push(g);
    this.hint(changed ? "Changed by someone since — not undone" : `Undo${g.label ? " · " + g.label : ""}`);
    return { changed };
  }
  /** Redo: your undone change again, as new writes (a re-placed object gets a new id; the canvas is told). */
  async redo() {
    const g = this.redoStack.pop(); if (!g) return this.hint("Nothing to redo");
    const ng = { label: g.label, ops: [], actions: [] }; this.undoStack.push(ng);
    for (const op of g.ops) {
      const n = op.op === "put" ? { op: "put", cid: uuid(), api: structuredClone(op.api), client: uuid(), redo: true, group: ng }
        : { op: op.op, cid: op.cid, api: op.api, d: op.d, group: ng };
      ng.ops.push(n); this.enqueue(n);
    }
    this.hint(`Redo${g.label ? " · " + g.label : ""}`);
    return this.drain();
  }
}

function rank(op) { const conn = op.api?.kind === "arrow"; if (op.op === "remove") return conn ? 0 : 1; return conn ? 3 : 2; }
const isUuid = (s) => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const netErr = () => Object.assign(new Error("network"), { network: true });
export const isNetwork = (e) => !!e?.network || e?.name === "TypeError" || /fetch|network|Failed to fetch|Load failed/i.test(e?.message || "");
const friendly = (e) => (/members only/.test(e?.message) ? "You're not in this class any more" : "Couldn't save that change");
export { uuid };
