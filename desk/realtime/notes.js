// A typed or pasted note → the item's title and body (the server needs body text for a note). A link stays a link.
// One line: body only (no title echoing it). Several lines: the first is the title, the rest the body.
export function noteParts(text) {
  const t = String(text || "").trim();
  if (/^https?:\/\/\S+$/i.test(t)) return { p_title: null, p_body: null, p_url: t };
  const lines = t.split(/\r?\n/), rest = lines.slice(1).join("\n").trim();
  return rest ? { p_title: lines[0].slice(0, 120), p_body: rest, p_url: null } : { p_title: null, p_body: t, p_url: null };
}

/** The invite preview: ch_desk_invite (+ Live now, 1300_desk_invite.sql); if that file isn't live yet, the older
 *  ch_invite_preview (no Live now). The desk works either way. */
export async function invitePreview(call, code) {
  try { return await call("ch_desk_invite", { p_code: code }); }
  catch (e) {
    if (e?.code === "PGRST202" || e?.status === 404 || /Could not find the function|not in the demo/i.test(e?.message || "")) return { ...(await call("ch_invite_preview", { p_code: code })), live_now: false };
    throw e;
  }
}
