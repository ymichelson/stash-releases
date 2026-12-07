// Who writes the lecture map's part summaries, and how (J12: on the computer that is transcribing, never a server):
//   mac     inside the Mac app (stashMac.version ≥ 2): Stash's built-in AI, streamed back word by word
//   llama   ?ai=http://127.0.0.1:PORT — a developer's own llama-server on this computer (classhub/localai/llama.sh);
//           loopback only, for testing the real model in a browser
//   sample  the demo's recorded lecture: the real Gemma's answers for it (ai-sample.js), shown at reading speed
// write(lines, lang, onPartial, { slide }) → { title, gist, sources, model } | null. onPartial({ title, gist }) as it grows.
// `slide` (J23): the words of the slide shown during the part (context.js slideNote), context for the summary.
import { gistPrompt, gistSoFar, parseGist } from "./gist.js";

const LOOPBACK = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;

export function pickWriter({ params, sample }) {
  const mac = globalThis.stashMac;
  if (mac && (mac.version || 0) >= 2 && typeof mac.ai === "function") return macWriter(mac);
  const url = params.get("ai");
  if (url && LOOPBACK.test(url)) return llamaWriter(url);
  if (sample) return sampleWriter(sample);
  return null;
}

function macWriter(mac) {
  return { kind: "mac", async write(lines, lang, onPartial, { slide = "" } = {}) {
    const { system, user, picked } = gistPrompt(lines, lang, { slide });   // the Mac builds the same prompt itself from the lines
    const id = crypto.randomUUID();
    const off = mac.on("ai", (d) => { if (d?.id === id && typeof d.text === "string") onPartial?.(gistSoFar(d.text)); });
    try {
      const r = await mac.ai({ id, task: "map_gist", lang, lines: picked.map((l) => String(l.text)), ...(slide ? { slide } : {}) });
      const g = r?.text ? parseGist(r.text, picked) : null;
      return g ? { ...g, model: r.model || "built-in" } : null;
    } catch { return null; } finally { off?.(); void system; void user; }
  } };
}

function llamaWriter(base) {
  return { kind: "llama", async write(lines, lang, onPartial, { slide = "" } = {}) {
    const { system, user, picked } = gistPrompt(lines, lang, { slide });
    try {
      const res = await fetch(`${base}/v1/chat/completions`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "system", content: system }, { role: "user", content: user }], max_tokens: 160, temperature: 0.2,
          stream: true, chat_template_kwargs: { enable_thinking: false } }) });
      if (!res.ok || !res.body) return null;
      const rd = res.body.getReader(), dec = new TextDecoder(); let buf = "", text = "";
      for (;;) {
        const { value, done } = await rd.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let i; while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line.startsWith("data:") || line.includes("[DONE]")) continue;
          try { const piece = JSON.parse(line.slice(5)).choices?.[0]?.delta?.content; if (piece) { text += piece; onPartial?.(gistSoFar(text)); } } catch { /* a partial line */ }
        }
      }
      const g = parseGist(text, picked);
      return g ? { ...g, model: "gemma (this computer)" } : null;
    } catch { return null; }
  } };
}

// The demo: the real model's answers for the sample lecture, matched by the part's first line, revealed as a model writes.
function sampleWriter(sample) {
  return { kind: "sample", async write(lines, lang, onPartial) {
    const a = sample.find(lines); if (!a) return null;
    const raw = `TITLE: ${a.title}\nGIST: ${a.gist}\nFROM: ${a.from.join(", ")}`;
    for (let i = 1; i <= raw.length; i += 3) { onPartial?.(gistSoFar(raw.slice(0, i))); await new Promise((r) => setTimeout(r, 24)); }
    const { picked } = gistPrompt(lines, lang);
    const g = parseGist(raw, picked);
    return g ? { ...g, model: "gemma4:e2b (recorded)" } : null;
  } };
}
