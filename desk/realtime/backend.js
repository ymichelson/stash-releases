// The thin data layer: one interface, two implementations.
//   supabase — the real thing: anonymous sign-in, ch_* over REST, the private realtime channel space:<class>
//              (notices from the database, cursors as broadcast, who's here as presence), files in Storage.
//   mock     — the demo server in this browser (mock-server.js); tabs share it through localStorage and talk through
//              BroadcastChannel, so two tabs behave like two classmates. No network at all.
// Interface: { kind, uid (person id), call(name, args), joinTopic(topic, { presence }) → Channel, joinClass(classId),
//              upload(path, blob, type), fileUrl(path) }
// Channel:   { onNotice(fn), onStatus(fn), onBroadcast(event, fn), onPresence(fn), send(event, payload), track(meta), leave() }

import { mockServer, emptyState } from "./mock-server.js";
import { macAuth } from "./mac-bridge.js";   // inside the Mac app: the Mac's own sign-in (J20)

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
  const mac = macAuth();   // null in a browser
  const sb = lib.createClient(url, key, mac ? { accessToken: mac.accessToken, realtime: { params: { eventsPerSecond: 20 } } }
    : { auth: { persistSession: true, autoRefreshToken: true, storageKey }, realtime: { params: { eventsPerSecond: 20 } } });
  let session = mac ? await mac.session() : (await sb.auth.getSession()).data.session;
  if (!session) {
    const r = await sb.auth.signInAnonymously();
    if (r.error) throw Object.assign(new Error(r.error.message), { status: r.error.status });
    session = r.data.session;
  }
  await sb.realtime.setAuth(session.access_token);
  if (mac) mac.attach(sb); else sb.auth.onAuthStateChange((_e, s) => { if (s?.access_token) sb.realtime.setAuth(s.access_token); });
  const call = async (name, args = {}) => {
    const r = await sb.rpc(name, args);
    if (r.error) {
      const e = new Error(r.error.message || "error"); e.code = r.error.code; e.status = r.status;
      if (!r.status || r.status >= 500 || /fetch|network/i.test(r.error.message || "")) e.network = true;
      throw e;
    }
    return r.data;
  };
  // "me" everywhere on the desk is the PERSON id (ch_me), as in every ch_* answer (members, hides) — not the login id
  const me = await call("ch_me", { p_platform: "web" });
  const signed = new Map();
  const joinTopic = (topic, { presence = true, key } = {}) => {
    const hub = new Hub();
    const config = { private: true, broadcast: { self: false, ack: false } };
    if (presence) config.presence = { key: key || me.user_id };   // big rooms: no Presence at all (REALTIME-ARCHITECTURE §11)
    // The realtime client hands back an existing channel with the same name, and leaving one finishes later. So a quick
    // second join of the same topic (a reconnect, a reopened desk) used to get the channel that was closing: it never
    // subscribed and that desk got no notices (found 22 Nov under CPU throttling). Wait for the old one to go first.
    const prev = sb.getChannels?.().find((c) => c.subTopic === topic || c.topic === `realtime:${topic}`);
    let ch = null, meta = null, left = false;
    const ready = (async () => {
      // …but never for long: removing a channel that is already closing can wait on an answer that doesn't come
      if (prev) await Promise.race([sb.removeChannel(prev).catch(() => {}), new Promise((ok) => setTimeout(ok, 600))]);
      if (left) return;
      ch = sb.channel(topic, { config });
      ch.on("broadcast", { event: "live" }, (m) => hub.emit("notice", m.payload));
      for (const ev of ["cursor", "drag", "rekey"]) ch.on("broadcast", { event: ev }, (m) => hub.emit("b:" + ev, m.payload));
      if (presence) ch.on("presence", { event: "sync" }, () => hub.emit("presence", flatten(ch.presenceState())));
      ch.subscribe((status) => { hub.emit("status", status); if (status === "SUBSCRIBED" && meta && presence) ch.track(meta); });
    })();
    const later = (f) => (ch ? f(ch) : ready.then(() => ch && f(ch)));
    return {
      topic,
      onNotice: (fn) => hub.on("notice", fn), onStatus: (fn) => hub.on("status", fn), onPresence: (fn) => hub.on("presence", fn),
      onBroadcast: (event, fn) => hub.on("b:" + event, fn),
      send: (event, payload) => later((c) => c.send({ type: "broadcast", event, payload })),
      track: (m) => { meta = m; return presence ? later((c) => c.track(m)) : null; },
      leave: () => { left = true; return later((c) => sb.removeChannel(c)); },
    };
  };
  return {
    kind: "supabase", uid: me.user_id, authUid: session.user.id, sb, call, joinTopic,
    joinClass: (classId, { presenceKey } = {}) => joinTopic(`space:${classId}`, { key: presenceKey }),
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
    /** The demo only: act as another (made-up) classmate in this browser's demo server — the smart board's sample lecture. */
    callAs: async (who, name, args = {}) => server.call(who, name, args),
    joinClass(classId) { return this.joinTopic(`space:${classId}`); },
    joinTopic(topic) {
      const hub = new Hub(), peers = new Map();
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
