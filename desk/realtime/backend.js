// The thin data layer: one interface, two implementations.
//   supabase — the real thing: anonymous sign-in, ch_* over REST, the private realtime channel space:<class>
//              (notices from the database, cursors as broadcast, who's here as presence), files in Storage.
//   mock     — the demo server in this browser (mock-server.js); tabs share it through localStorage and talk through
//              BroadcastChannel, so two tabs behave like two classmates. No network at all.
// Interface: { kind, uid, call(name, args), joinClass(classId) → Channel, upload(path, blob, type), fileUrl(path) }
// Channel:   { onNotice(fn), onStatus(fn), onBroadcast(event, fn), onPresence(fn), send(event, payload), track(meta), leave() }

import { mockServer, emptyState } from "./mock-server.js";

export async function createBackend(cfg) {
  return cfg.backend === "mock" ? mockBackend(cfg) : supabaseBackend(cfg);
}

class Hub {   // tiny event helper shared by both channels
  constructor() { this.h = new Map(); }
  on(k, fn) { if (!this.h.has(k)) this.h.set(k, new Set()); this.h.get(k).add(fn); return () => this.h.get(k)?.delete(fn); }
  emit(k, v) { for (const fn of this.h.get(k) || []) { try { fn(v); } catch (e) { console.error(e); } } }
}

// ── the real backend ───────────────────────────────────────────────────────────────────────────────────────────
async function supabaseBackend({ url, key, storageKey = "classhub-desk-auth" }) {
  // The same pinned supabase-js the phone hub ships (site/hub/vendor); on the published site /desk/ sits beside /hub/.
  const lib = globalThis.supabase?.createClient ? globalThis.supabase : await import("../../hub/vendor/supabase-js-2.45.4.min.js");
  const sb = lib.createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, storageKey }, realtime: { params: { eventsPerSecond: 20 } } });
  let { data: { session } } = await sb.auth.getSession();
  if (!session) {
    const r = await sb.auth.signInAnonymously();
    if (r.error) throw Object.assign(new Error(r.error.message), { status: r.error.status });
    session = r.data.session;
  }
  await sb.realtime.setAuth(session.access_token);
  sb.auth.onAuthStateChange((_e, s) => { if (s?.access_token) sb.realtime.setAuth(s.access_token); });
  const call = async (name, args = {}) => {
    const r = await sb.rpc(name, args);
    if (r.error) {
      const e = new Error(r.error.message || "error"); e.code = r.error.code; e.status = r.status;
      if (!r.status || r.status >= 500 || /fetch|network/i.test(r.error.message || "")) e.network = true;
      throw e;
    }
    return r.data;
  };
  await call("ch_me", { p_platform: "web" });
  const signed = new Map();
  return {
    kind: "supabase", uid: session.user.id, sb, call,
    joinClass(classId, { presenceKey } = {}) {
      const hub = new Hub();
      const ch = sb.channel(`space:${classId}`, { config: { private: true, broadcast: { self: false, ack: false }, presence: { key: presenceKey || session.user.id } } });
      ch.on("broadcast", { event: "live" }, (m) => hub.emit("notice", m.payload))
        .on("broadcast", { event: "cursor" }, (m) => hub.emit("b:cursor", m.payload))
        .on("broadcast", { event: "drag" }, (m) => hub.emit("b:drag", m.payload))
        .on("presence", { event: "sync" }, () => hub.emit("presence", flatten(ch.presenceState())));
      let meta = null;
      ch.subscribe((status) => { hub.emit("status", status); if (status === "SUBSCRIBED" && meta) ch.track(meta); });
      return {
        onNotice: (fn) => hub.on("notice", fn), onStatus: (fn) => hub.on("status", fn), onPresence: (fn) => hub.on("presence", fn),
        onBroadcast: (event, fn) => hub.on("b:" + event, fn),
        send: (event, payload) => ch.send({ type: "broadcast", event, payload }),
        track: (m) => { meta = m; return ch.track(m); },
        leave: () => sb.removeChannel(ch),
      };
    },
    async upload(path, blob, type) {
      const r = await sb.storage.from("spaces").upload(path, blob, { contentType: type, upsert: false });
      if (r.error) throw Object.assign(new Error(r.error.message), { status: r.error.statusCode });
    },
    async fileUrl(path) {
      const hit = signed.get(path); if (hit && hit.until > Date.now()) return hit.url;
      // 10 minutes at most (THREAT-MODEL T6): a link outlives a removal or a deletion only that long
      const r = await sb.storage.from("spaces").createSignedUrl(path, 600);
      if (r.error) return null;
      signed.set(path, { url: r.data.signedUrl, until: Date.now() + 500e3 }); return r.data.signedUrl;
    },
  };
}
const flatten = (state) => Object.entries(state).map(([key, metas]) => ({ key, ...(metas[metas.length - 1] || {}) }));

// ── the demo backend (no server) ───────────────────────────────────────────────────────────────────────────────
function mockBackend({ storagePrefix = "classhub-mock-v1" }) {
  const KEY = storagePrefix + ":state";
  const store = { read: () => { try { return JSON.parse(localStorage.getItem(KEY)) || emptyState(); } catch { return emptyState(); } },
    write: (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* full: the demo keeps going in memory */ } } };
  const bc = typeof BroadcastChannel === "function" ? new BroadcastChannel(storagePrefix) : null;
  const local = new Hub();
  const deliver = (m) => local.emit(m.topic, m);
  bc && (bc.onmessage = (e) => deliver(e.data));
  const publish = (topic, event, payload, self = true) => { const m = { topic, event, payload, from: uid }; bc?.postMessage(m); if (self) setTimeout(() => deliver(m), 0); };
  const server = mockServer({ store, notify: (topic, event, payload) => publish(topic, event, payload) });
  let uid = sessionStorage.getItem(storagePrefix + ":uid");
  if (!uid) { uid = crypto.randomUUID(); sessionStorage.setItem(storagePrefix + ":uid", uid); }   // one person per tab
  const files = new Map();
  const call = async (name, args = {}) => { await new Promise((r) => setTimeout(r, 30)); return server.call(uid, name, args); };
  return {
    kind: "mock", uid, call,
    joinClass(classId) {
      const hub = new Hub(), topic = `space:${classId}`, peers = new Map();
      let meta = null, beat = null;
      const off = local.on(topic, (m) => {
        if (m.event === "live") return hub.emit("notice", m.payload);
        if (m.from === uid) return;
        if (m.event === "presence") { if (m.payload.leave) peers.delete(m.from); else peers.set(m.from, { key: m.from, at: Date.now(), ...m.payload }); return hub.emit("presence", [...peers.values()]); }
        hub.emit("b:" + m.event, m.payload);
      });
      setTimeout(() => hub.emit("status", "SUBSCRIBED"), 0);
      return {
        onNotice: (fn) => hub.on("notice", fn), onStatus: (fn) => hub.on("status", fn), onPresence: (fn) => hub.on("presence", fn),
        onBroadcast: (event, fn) => hub.on("b:" + event, fn),
        send: (event, payload) => publish(topic, event, payload, false),
        track: (m) => { meta = m; publish(topic, "presence", m, false); clearInterval(beat);
          beat = setInterval(() => { publish(topic, "presence", meta, false); const old = Date.now() - 6000; let gone = false;
            for (const [k, p] of peers) if (p.at < old) { peers.delete(k); gone = true; } if (gone) hub.emit("presence", [...peers.values()]); }, 2000); },
        leave: () => { clearInterval(beat); publish(topic, "presence", { leave: true }, false); off(); },
      };
    },
    async upload(path, blob) { files.set(path, URL.createObjectURL(blob));
      try { const r = new FileReader(); const u = await new Promise((ok) => { r.onload = () => ok(r.result); r.readAsDataURL(blob); }); if (u.length < 1.5e6) localStorage.setItem(storagePrefix + ":f:" + path, u); } catch {} },
    async fileUrl(path) { return files.get(path) || localStorage.getItem(storagePrefix + ":f:" + path) || null; },
    reset() { localStorage.removeItem(KEY); },
  };
}
