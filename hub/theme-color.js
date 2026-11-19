// The phone's status bar (<meta name="theme-color">) in the page colour from tokens.css (--paper): light, dark and the
// hub's data-theme switch. Classic script, loaded right after tokens.css (so the colours are there when it runs).
// Shared by site/hub, site/hub/nearby and site/join.
(() => {
  const root = document.documentElement;
  const set = () => {
    const c = getComputedStyle(root).getPropertyValue("--paper").trim();
    if (!c) return;
    let m = document.querySelector('meta[name="theme-color"]');
    if (!m) { m = document.createElement("meta"); m.name = "theme-color"; document.head.append(m); }
    if (m.content !== c) m.content = c;
  };
  set();
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", set);
  new MutationObserver(set).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  addEventListener("DOMContentLoaded", set);
})();
