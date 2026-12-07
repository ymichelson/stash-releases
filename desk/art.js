// Icons (SF Symbols-like outlines, 1.5 stroke) and the sample pictures (projector photo, notebook sketch, slides,
// the board). Every colour is a token: style="fill:var(--…)". Nothing here is a real photo or anyone's asset.

const P = {
  people: '<circle cx="6" cy="5.5" r="2.4"/><path d="M1.8 13.2c.5-2.3 2.2-3.6 4.2-3.6s3.7 1.3 4.2 3.6"/><circle cx="11.3" cy="6.2" r="1.9"/><path d="M11.6 9.7c1.5.2 2.6 1.2 3 3"/>',
  lock: '<rect x="3.2" y="7" width="9.6" height="7" rx="1.8"/><path d="M5.3 7V5.2a2.7 2.7 0 0 1 5.4 0V7"/>',
  slides: '<rect x="1.8" y="2.8" width="12.4" height="8.4" rx="1.6"/><path d="M8 11.2v2.4M5.4 13.8h5.2"/>',
  board: '<path d="M2 12.5c1.6-4.8 3.4-7 4.6-6.4 1.3.7-.7 4.5.6 5 1.4.6 3-5.6 4.6-5.2 1 .3.4 2.6 2.2 3"/>',
  transcript: '<path d="M2.5 4h11M2.5 7h11M2.5 10h7.5M2.5 13h5"/>',
  chat: '<path d="M2.4 7.6c0-2.8 2.5-4.6 5.6-4.6s5.6 1.8 5.6 4.6-2.5 4.6-5.6 4.6c-.7 0-1.4-.1-2-.3L3 13.4l.8-2.6c-.9-.8-1.4-1.9-1.4-3.2z"/>',
  photo: '<rect x="1.8" y="3" width="12.4" height="10" rx="1.8"/><circle cx="5.6" cy="6.6" r="1.2"/><path d="M2.4 12l3.8-3.4 2.6 2.2 2-1.6 3.2 2.6"/>',
  link: '<path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2.3-2.3a2.6 2.6 0 0 0-3.7-3.7l-.9.9"/><path d="M9.2 6.8a2.6 2.6 0 0 0-3.7 0L3.2 9.1a2.6 2.6 0 0 0 3.7 3.7l.9-.9"/>',
  note: '<path d="M3 2.5h7.2L13 5.3v8.2H3z"/><path d="M10 2.5v3h3M5.5 8h5M5.5 10.6h3.6"/>',
  clock: '<circle cx="8" cy="8" r="6"/><path d="M8 4.6V8l2.2 1.4"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  close: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>',
  more: '<circle cx="3.6" cy="8" r=".9" fill="currentColor"/><circle cx="8" cy="8" r=".9" fill="currentColor"/><circle cx="12.4" cy="8" r=".9" fill="currentColor"/>',
  undo: '<path d="M5.5 3.6L2.6 6.5l2.9 2.9"/><path d="M2.8 6.5h6.4a4 4 0 0 1 0 8H7"/>',
  chevL: '<path d="M10 3.5L5.5 8l4.5 4.5"/>', chevR: '<path d="M6 3.5L10.5 8 6 12.5"/>', chevD: '<path d="M3.5 6L8 10.5 12.5 6"/>',
  search: '<circle cx="7" cy="7" r="4.4"/><path d="M10.3 10.3l3.3 3.3"/>',
  paste: '<rect x="3" y="3" width="10" height="11" rx="1.8"/><path d="M6 3V2h4v1M5.8 7.2h4.4M5.8 9.8h3"/>',
  wave: '<path d="M2 8h1.5M4.5 5.5v5M7 3.5v9M9.5 5.5v5M12 7v2M14 8h0"/>',
  play: '<path d="M5 3.4v9.2L12.4 8z"/>',
  open: '<path d="M9 2.8h4.2V7M13 3L7.6 8.4"/><path d="M11.8 9.6v2.6a1.6 1.6 0 0 1-1.6 1.6H3.8a1.6 1.6 0 0 1-1.6-1.6V5.8a1.6 1.6 0 0 1 1.6-1.6h2.6"/>',
  pointer: '<path d="M4 2.5l8.5 5-3.8.9 2.2 3.9-1.6.9-2.2-3.9L4.4 12z"/>',
  rect: '<rect x="2.6" y="3.6" width="10.8" height="8.8" rx="1.4"/>',
  text: '<path d="M3.2 3.6h9.6M8 3.6v9.2"/>',
  pen: '<path d="M10.6 2.8l2.6 2.6-7.3 7.3-3.3.7.7-3.3z"/>',
  folder: '<path d="M1.8 4.4c0-.7.5-1.2 1.2-1.2h3l1.4 1.6h5.6c.7 0 1.2.5 1.2 1.2v6.4c0 .7-.5 1.2-1.2 1.2H3c-.7 0-1.2-.5-1.2-1.2z"/>',
  info: '<circle cx="8" cy="8" r="6"/><path d="M8 7.2v4M8 4.9v.1"/>',
  check: '<path d="M3.2 8.4l3 3 6.6-6.8"/>',
  back: '<path d="M10 3.5L5.5 8l4.5 4.5"/>',
  share: '<path d="M8 10V2.4M5.2 5L8 2.2 10.8 5"/><path d="M5 7H4a1.4 1.4 0 0 0-1.4 1.4v4.2A1.4 1.4 0 0 0 4 14h8a1.4 1.4 0 0 0 1.4-1.4V8.4A1.4 1.4 0 0 0 12 7h-1"/>',
  compare: '<rect x="1.8" y="3" width="5.6" height="10" rx="1.2"/><rect x="8.6" y="3" width="5.6" height="10" rx="1.2"/>',
  calendar: '<rect x="2.2" y="3.2" width="11.6" height="10.6" rx="1.8"/><path d="M2.2 6.6h11.6M5.4 1.8v2.6M10.6 1.8v2.6"/>',
  exam: '<path d="M4 2.5h8v11H4z"/><path d="M6 5.5h4M6 8h4M6 10.5h2.4"/>',
  sidebar: '<rect x="1.8" y="2.8" width="12.4" height="10.4" rx="2"/><path d="M6.2 2.8v10.4"/>',
  layout: '<rect x="1.8" y="2.6" width="5.4" height="5" rx="1"/><rect x="8.8" y="2.6" width="5.4" height="10.8" rx="1"/><rect x="1.8" y="9.2" width="5.4" height="4.2" rx="1"/>',
  follow: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2"/>',
  eye: '<path d="M1.6 8s2.4-4.4 6.4-4.4S14.4 8 14.4 8 12 12.4 8 12.4 1.6 8 1.6 8z"/><circle cx="8" cy="8" r="1.9"/>',
  mic: '<rect x="5.8" y="1.8" width="4.4" height="7.6" rx="2.2"/><path d="M3.6 7.6a4.4 4.4 0 0 0 8.8 0M8 12v2.2"/>',
  minus: '<path d="M3 8h10"/>',
  trash: '<path d="M2.8 4.4h10.4M6.2 4.4V3h3.6v1.4M4.2 4.4l.7 9h6.2l.7-9"/>',
  hand: '<path d="M5.2 8.4V3.8a1 1 0 0 1 2 0V7.6M7.2 7.4V2.9a1 1 0 0 1 2 0v4.5M9.2 7.4V3.6a1 1 0 0 1 2 0v5.2M11.2 6.4a1 1 0 0 1 2 0v2.8c0 2.6-1.8 4.6-4.4 4.6H8.2c-1.4 0-2.4-.6-3.2-1.7L2.8 9.4a1 1 0 0 1 1.6-1.1l.8.9"/>',
  connector: '<circle cx="3.6" cy="12.4" r="1.6"/><path d="M5 11c1.6-4.6 3.6-6.6 7.2-7"/><path d="M10 2.4l2.6 1.6L11 6.6"/>',
  section: '<path d="M2.4 5.2V3.6c0-.7.5-1.2 1.2-1.2h1.6M10.8 2.4h1.6c.7 0 1.2.5 1.2 1.2v1.6M13.6 10.8v1.6c0 .7-.5 1.2-1.2 1.2h-1.6M5.2 13.6H3.6c-.7 0-1.2-.5-1.2-1.2v-1.6"/><path d="M7 2.4h2M7 13.6h2M2.4 7v2M13.6 7v2"/>',
  redo: '<path d="M10.5 3.6l2.9 2.9-2.9 2.9"/><path d="M13.2 6.5H6.8a4 4 0 0 0 0 8H9"/>',
  keyboard: '<rect x="1.6" y="4" width="12.8" height="8.4" rx="1.6"/><path d="M4.2 6.6h.1M6.6 6.6h.1M9 6.6h.1M11.4 6.6h.1M4.6 9.8h6.8"/>',
  stickyT: '<path d="M3 2.6h10v6.6l-3.8 4.2H3z"/><path d="M13 9.2H9.2v4.2"/>',
  alignL: '<path d="M2.4 2v12"/><rect x="4.4" y="3.6" width="8.4" height="3.2" rx=".8"/><rect x="4.4" y="9.2" width="5" height="3.2" rx=".8"/>',
  alignC: '<path d="M8 2v12"/><rect x="3.4" y="3.6" width="9.2" height="3.2" rx=".8"/><rect x="5.2" y="9.2" width="5.6" height="3.2" rx=".8"/>',
  alignR: '<path d="M13.6 2v12"/><rect x="3.2" y="3.6" width="8.4" height="3.2" rx=".8"/><rect x="6.6" y="9.2" width="5" height="3.2" rx=".8"/>',
  alignT: '<path d="M2 2.4h12"/><rect x="3.6" y="4.4" width="3.2" height="8.4" rx=".8"/><rect x="9.2" y="4.4" width="3.2" height="5" rx=".8"/>',
  alignM: '<path d="M2 8h12"/><rect x="3.6" y="3.4" width="3.2" height="9.2" rx=".8"/><rect x="9.2" y="5.2" width="3.2" height="5.6" rx=".8"/>',
  alignB: '<path d="M2 13.6h12"/><rect x="3.6" y="3.2" width="3.2" height="8.4" rx=".8"/><rect x="9.2" y="6.6" width="3.2" height="5" rx=".8"/>',
  distH: '<path d="M2 2.4v11.2M14 2.4v11.2"/><rect x="6.4" y="4.6" width="3.2" height="6.8" rx=".8"/>',
  distV: '<path d="M2.4 2h11.2M2.4 14h11.2"/><rect x="4.6" y="6.4" width="6.8" height="3.2" rx=".8"/>',
};
export const icon = (name, cls = "") => `<svg class="ic ${cls}" viewBox="0 0 16 16" aria-hidden="true">${P[name] || ""}</svg>`;

export const MARK = '<svg viewBox="0 0 160 112" aria-label="Stash"><path d="M12 94C7 92 7 87 11 82C28 61 42 42 60 45C76 47 76 69 87 70C105 73 119 51 125 17C126 9 134 5 140 8C147 11 149 16 147 23C139 62 122 95 98 96C76 100 67 83 63 72C60 64 57 62 51 64C39 69 28 82 20 92C17 96 14 96 12 94Z"/></svg>';
export const AGENT_POINTER = '<svg viewBox="0 0 20 22"><path d="M2 1.5l15 8.6-6.6 1.5 3.6 6.8-2.8 1.6-3.6-6.8L2.6 18z" style="fill:var(--sky);stroke:var(--white);stroke-width:1.4;stroke-linejoin:round"/></svg>';
export const PEER_POINTER = '<svg viewBox="0 0 20 22"><path d="M2 1.5l15 8.6-6.6 1.5 3.6 6.8-2.8 1.6-3.6-6.8L2.6 18z" style="fill:var(--butter-deep);stroke:var(--white);stroke-width:1.4;stroke-linejoin:round"/></svg>';

const f = (v, extra = "") => `style="fill:var(--${v})${extra}"`;
const s = (v, w = 1.5, extra = "") => `style="fill:none;stroke:var(--${v});stroke-width:${w};stroke-linecap:round;stroke-linejoin:round${extra}"`;

/** The loop diagram as a small slide (used in thumbs, slides window, the projector photo). */
function loopMini(x, y, k, muted = false) {
  const c = muted ? ["coral-muted", "butter-muted", "sky-muted"] : ["coral-fill", "butter-fill", "sky-fill"];
  return `<g transform="translate(${x} ${y}) scale(${k})">
    <circle cx="50" cy="16" r="14" ${f(c[0])}/><circle cx="22" cy="58" r="14" ${f(c[1])}/><circle cx="78" cy="58" r="14" ${f(c[2])}/>
    <path d="M64 20c8 4 13 12 14 22" ${s("ink-2", 2)}/><path d="M64 62c-8 6-20 6-28 0" ${s("ink-2", 2)}/><path d="M20 42c1-10 7-19 16-23" ${s("ink-2", 2)}/>
  </g>`;
}

export const art = {
  /** A phone/laptop photo of the projector in the hall: dark room, bright screen, heads at the bottom. */
  projector(slide = "loop") {
    const inner = slide === "loop"
      ? `<text x="96" y="58" style="fill:var(--ink);font:600 15px var(--serif)">Referral loop</text>
         <text x="96" y="74" style="fill:var(--ink-2);font:400 8.5px var(--font)">Lower the friction of the invite</text>
         ${loopMini(196, 46, 0.62)}`
      : `<text x="96" y="58" style="fill:var(--ink);font:600 15px var(--serif)">K-factor</text>
         <text x="96" y="74" style="fill:var(--ink-2);font:400 8.5px var(--font)">invites per user × join rate</text>
         ${[18, 26, 34, 40, 52].map((h, i) => `<rect x="${196 + i * 13}" y="${112 - h}" width="9" height="${h}" rx="1.5" ${f("sky")}/>`).join("")}`;
    return `<svg class="pic-light" viewBox="0 0 320 240" preserveAspectRatio="xMidYMid slice"><defs>
      <linearGradient id="room" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--graphite-top)"/><stop offset="1" style="stop-color:var(--graphite-bottom)"/></linearGradient>
      <radialGradient id="spill" cx=".5" cy=".42" r=".6"><stop offset="0" style="stop-color:var(--white);stop-opacity:.22"/><stop offset="1" style="stop-color:var(--white);stop-opacity:0"/></radialGradient></defs>
      <rect width="320" height="240" fill="url(#room)"/><rect width="320" height="240" fill="url(#spill)"/>
      <path d="M70 30 L290 22 L292 150 L72 160 Z" style="fill:var(--white);opacity:.96"/>
      <g transform="translate(-12 0) rotate(-1.6 180 90)">${inner}</g>
      <g ${f("graphite-bottom")}><ellipse cx="40" cy="236" rx="34" ry="30"/><circle cx="40" cy="196" r="17"/>
        <ellipse cx="130" cy="244" rx="38" ry="30"/><circle cx="130" cy="202" r="19"/>
        <ellipse cx="236" cy="240" rx="36" ry="28"/><circle cx="236" cy="200" r="18"/><circle cx="306" cy="208" r="16"/></g></svg>`;
  },
  kfactor() { return art.projector("k"); },
  /** A notebook sketch: lined paper, hand-drawn loop, a short checklist. */
  notebook() {
    return `<svg class="pic-light" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice"><rect width="320" height="200" ${f("white")}/>
      ${Array.from({ length: 9 }, (_, i) => `<path d="M0 ${24 + i * 21}h320" ${s("sky-fill", 1)}/>`).join("")}
      <text x="22" y="40" style="fill:var(--ink);font:italic 600 20px var(--serif)">Loop v2</text>
      <path d="M22 46c22 3 46 2 64-2" ${s("coral", 2.2)}/>
      <g ${s("ink", 1.6)}><ellipse cx="78" cy="88" rx="30" ry="15"/><ellipse cx="40" cy="152" rx="28" ry="14"/><ellipse cx="124" cy="152" rx="28" ry="14"/>
        <path d="M104 96c14 8 22 26 22 40M98 156H70M26 138c-2-20 8-36 24-46"/></g>
      <g style="fill:var(--ink);font:400 13px var(--serif)"><text x="62" y="92">Invite</text><text x="27" y="156">Refer</text><text x="112" y="156">Join</text></g>
      <g style="fill:var(--ink);font:400 12px var(--serif)"><text x="196" y="94">✓ Lower CAC</text><text x="196" y="122">☐ Higher K</text><text x="196" y="150">☐ Test w/ cohort</text></g></svg>`;
  },
  cohort() {
    const rows = [["A", "0.32", "0.41", "0.13"], ["B", "0.37", "0.46", "0.17"], ["C", "0.40", "0.49", "0.20"]];
    return `<svg class="pic-light" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice"><rect width="320" height="200" ${f("white")}/>
      <text x="20" y="34" style="fill:var(--ink);font:600 14px var(--font)">Referral growth by cohort</text>
      <g style="fill:var(--ink-2);font:500 11px var(--font)"><text x="20" y="66">Cohort</text><text x="100" y="66">Invite</text><text x="170" y="66">Join</text><text x="240" y="66">K</text></g>
      <path d="M20 76h282" ${s("line", 1)}/>
      ${rows.map((r, i) => `<g style="fill:var(--ink);font:400 12px var(--font)"><text x="20" y="${100 + i * 30}">${r[0]}</text><text x="100" y="${100 + i * 30}">${r[1]}</text>
        ${i === 2 ? `<rect x="164" y="${86 + i * 30}" width="40" height="20" rx="4" ${f("butter-fill")}/>` : ""}<text x="170" y="${100 + i * 30}">${r[2]}</text><text x="240" y="${100 + i * 30}">${r[3]}</text></g>
        <path d="M20 ${110 + i * 30}h282" ${s("line", 1)}/>`).join("")}</svg>`;
  },
  slideThumb(n) {
    const body = n === 1 ? `<rect x="10" y="12" width="44" height="6" rx="2" ${f("ink")}/><path d="M60 70c20-30 40-40 70-42" ${s("coral-fill", 10)}/>`
      : n === 2 ? [16, 28, 40, 52].map((y) => `<rect x="12" y="${y}" width="${y === 16 ? 50 : 80}" height="5" rx="2" ${f(y === 16 ? "ink" : "line")}/>`).join("")
      : n === 3 ? loopMini(26, 10, 0.72)
      : [20, 30, 26, 44, 52].map((h, i) => `<rect x="${22 + i * 16}" y="${74 - h}" width="10" height="${h}" rx="2" ${f("sky")}/>`).join("");
    return `<svg class="pic-light" viewBox="0 0 120 90"><rect width="120" height="90" ${f("surface")}/>${body}</svg>`;
  },
  /** The class board: a hand-made loop with a New York headline and coral underline (BRAND "headline word"). */
  board(year = 2026) {
    const old = year === 2025;
    const node = (id, x, y, w, label, fill) => `<g class="node" data-node="${id}"><rect x="${x}" y="${y}" width="${w}" height="40" rx="20" style="fill:var(--${fill});stroke:transparent"/>
      <text x="${x + w / 2}" y="${y + 25}" text-anchor="middle" style="fill:var(--ink);font:500 13px var(--font)">${label}</text></g>`;
    return `<svg class="draw" viewBox="0 0 540 346" preserveAspectRatio="xMidYMin meet">
      <text x="28" y="50" style="fill:var(--ink);font:italic 600 26px var(--serif)">${old ? "Referral loop · 2025" : "Referral loop"}</text>
      <path d="M28 60c40 5 108 5 160-3" ${s(old ? "line" : "coral", 3)}/>
      <defs><marker id="ah${year}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M1 1l8 4-8 4" ${s("ink-2", 1.6)}/></marker></defs>
      ${node("user", 60, 150, 96, "User", "sky-fill")}
      ${node("invite", 216, 150, 128, "Invites a friend", "coral-fill")}
      ${node("join", 404, 150, 108, "Friend joins", "butter-fill")}
      <path d="M160 170h50" ${s("ink-2", 1.6)} marker-end="url(#ah${year})"/>
      <path d="M348 170h50" ${s("ink-2", 1.6)} marker-end="url(#ah${year})"/>
      ${old ? `<text x="404" y="220" style="fill:var(--ink-2);font:italic 400 13px var(--serif)">…and then?</text>`
      : `<path d="M458 196c0 50-80 70-200 70s-150-26-150-62" ${s("ink-2", 1.6)} marker-end="url(#ah${year})"/>
      <text x="168" y="300" style="fill:var(--ink-2);font:italic 400 13px var(--serif)">more users → lower CAC</text>`}
    </svg>`;
  },
};

/** Desktop icon glyphs: a sheet of paper, a deadline sheet, a folder, chat, info — monochrome, quiet. */
export function glyph(kind) {
  if (kind === "folder") return `<svg viewBox="0 0 46 40" width="46" height="40"><path d="M3 8c0-2 1.4-3.4 3.4-3.4h10l3.6 4h19.6c2 0 3.4 1.4 3.4 3.4v21.6c0 2-1.4 3.4-3.4 3.4H6.4C4.4 37 3 35.6 3 33.6z" ${f("sky-muted")}/><path d="M3 13.4h40v20.2c0 2-1.4 3.4-3.4 3.4H6.4C4.4 37 3 35.6 3 33.6z" style="fill:var(--sky-fill)"/></svg>`;
  if (kind === "chat") return `<svg viewBox="0 0 46 46" width="44" height="44"><rect x="3" y="3" width="40" height="40" rx="11" style="fill:var(--surface);stroke:var(--hairline)"/><g transform="translate(11 11) scale(1.5)" ${s("ink-2", 1.1)}>${P.chat}</g></svg>`;
  if (kind === "info") return `<svg viewBox="0 0 46 46" width="44" height="44"><rect x="3" y="3" width="40" height="40" rx="11" style="fill:var(--surface);stroke:var(--hairline)"/><g transform="translate(11 11) scale(1.5)" ${s("ink-2", 1.1)}>${P.info}</g></svg>`;
  const due = kind === "due";
  return `<svg viewBox="0 0 40 50" width="36" height="46"><path d="M4 3h22l10 10v34H4z" style="fill:var(--surface);stroke:var(--hairline);stroke-width:1"/><path d="M26 3v10h10" style="fill:var(--well);stroke:var(--hairline);stroke-width:1"/>
    ${[20, 25, 30, 35].map((y) => `<rect x="9" y="${y}" width="${y === 35 ? 12 : 22}" height="2" rx="1" ${f("line")}/>`).join("")}
    ${due ? `<rect x="7" y="8" width="15" height="7" rx="2" ${f("butter")}/>` : `<rect x="9" y="11" width="12" height="3" rx="1.5" ${f("ink-2")}/>`}</svg>`;
}
