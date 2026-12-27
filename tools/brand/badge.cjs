// One README badge as an SVG, in EDGE's badge shape with DryDock's colours. System fonts only: GitHub shows an SVG as a picture,
// and web fonts do not load there. textLength keeps the layout the same whichever font is used.
'use strict';
const COLORS = { green: '#8fdc9a', teal: '#8fbdb4', amber: '#e0a53c' };
const CHAR = 7, PAD = 8, CUT = 5, HEIGHT = 22;

function badge({ label, value, color }) {
  const lw = label.length * CHAR + 2 * PAD, vw = value.length * CHAR + 2 * PAD, w = lw + vw, c = COLORS[color];
  const text = (x, fill, s) => `<text x="${x}" y="15" fill="${fill}" textLength="${s.length * CHAR}" lengthAdjust="spacingAndGlyphs">${s.toUpperCase()}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${HEIGHT}" viewBox="0 0 ${w} ${HEIGHT}" role="img" aria-label="${label}: ${value}">
  <title>${label}: ${value}</title>
  <path d="M${CUT},0 H${w} V${HEIGHT - CUT} L${w - CUT},${HEIGHT} H0 V${CUT} Z" fill="#1b2320" stroke="#3b4742"/>
  <path d="M${lw},0.5 V${HEIGHT - 0.5}" stroke="#3b4742"/>
  <path d="M0,${HEIGHT - 1} H${lw}" stroke="${c}" stroke-width="2"/>
  <g font-family="Consolas, 'DejaVu Sans Mono', Menlo, monospace" font-size="11" text-anchor="middle">
    ${text(lw / 2, '#9aa89f', label)}
    ${text(lw + vw / 2, c, value)}
  </g>
</svg>
`;
}
module.exports = { badge };
