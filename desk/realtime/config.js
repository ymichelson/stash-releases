// Which server the desk talks to. Only PUBLIC values here: the project URL and the publishable key (the same ones the
// Mac app and site/hub ship). Never a secret key — scripts/hub/publish-web.sh refuses to publish one.
//   ?backend=mock   the demo server in this browser (no network)
//   ?backend=local  a local Supabase (classhub/desk/stack/up.sh), URL/key from ?sb=&key= or the defaults below
//   ?backend=live   the live Stash project (only works once the Class Hub SQL is applied there — go-live)
// Default: live on the published site (github.io), local on localhost / 127.0.0.1, mock anywhere else.

export const LIVE = { url: "https://gvxouyoucqojpghqzuks.supabase.co", key: "sb_publishable_PomoWbTbDphGFReApvWYIA_GHWqam62" };
export const LOCAL = { url: "http://127.0.0.1:54321", key: "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH" };   // the Supabase CLI's fixed local demo key

// A link can't point the desk at someone's server on the internet: only this computer or a private network.
const PRIVATE = /^http:\/\/(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/;

export function resolveConfig(loc = location, params = new URLSearchParams(loc.search), override = globalThis.DESK_CONFIG) {
  if (override?.backend) return { linkParam: "", ...override };
  const host = loc.hostname;
  const asked = params.get("backend");
  const backend = asked && ["mock", "local", "live"].includes(asked) ? asked
    : /\.github\.io$/.test(host) ? "live" : /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host) ? "local" : "mock";
  // invite links keep a non-default choice so a friend lands on the same server
  const linkParam = asked ? `&backend=${asked}${params.get("sb") ? `&sb=${encodeURIComponent(params.get("sb"))}` : ""}${params.get("key") ? `&key=${encodeURIComponent(params.get("key"))}` : ""}` : "";
  if (backend === "live") return { backend, ...LIVE, linkParam };
  if (backend === "local") {
    const sb = params.get("sb"), key = params.get("key");
    const url = sb && PRIVATE.test(sb) ? sb : LOCAL.url;   // this computer or the local network only
    return { backend, url, key: key && /^sb_publishable_|^eyJ/.test(key) ? key : LOCAL.key, linkParam };
  }
  return { backend: "mock", linkParam };
}
