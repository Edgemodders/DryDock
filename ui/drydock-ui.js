/* DryDock UI kit: a few web components that follow the player's theme.
 *   <script src="drydock://ui/drydock-ui.js"></script>
 *   <dd-window title="My app"> <dd-panel label="Air"> <dd-readout label="Pressure" value="1.0"></dd-readout> </dd-panel> </dd-window>
 * Everything looks through the --dd-* variables a theme sets. See docs/themes.md. */
(() => {
  'use strict';
  if (window.DryDockUI) return;

  // The theme: a style sheet loaded with the page, then a style element when the player picks another.
  const first = document.createElement('link');
  first.rel = 'stylesheet';
  first.href = 'drydock://theme/current.css';
  const theme = document.createElement('style');
  document.head.prepend(first, theme);
  const setTheme = (css) => { theme.textContent = css; };
  window.drydock?.on((m) => { if (m.event === 'theme') setTheme(m.css); });

  const page = document.createElement('style');
  page.textContent = `html, body { margin: 0; height: 100%; background: transparent; overflow: hidden; }
body { color: var(--dd-fg); font: 15px/1.4 var(--dd-body); user-select: none; }`;
  document.head.append(page);

  const define = (name, css, html, extra = {}) => customElements.define(name, class extends HTMLElement {
    static observedAttributes = extra.watch ?? [];
    constructor() {
      super();
      this.attachShadow({ mode: 'open' }).innerHTML = `<style>*{box-sizing:border-box}${css}</style>${html}`;
      this.$ = (q) => this.shadowRoot.querySelector(q);
      extra.setup?.call(this);
    }
    connectedCallback() { extra.update?.call(this); }
    attributeChangedCallback() { extra.update?.call(this); }
  });

  // Rows of small lamps for themes that have them (--dd-lamp), eight and a gap, eight and a gap. Most stay lit, a few are always dim, and three
  // groups go off for a moment, each in its own time: a few steps a second, so a window with lamps costs the game next to nothing.
  const lamps = (() => {
    const cols = 27, rows = 3, pitch = 8, groups = [[], [], [], [], []]; let n = 7;
    for (let i = 0; i < cols * rows; i++) {
      n = (n * 73 + 41) % 1009; // the same "random" pattern every time
      const at = `cx="${(i % cols) * pitch + 4}" cy="${Math.floor(i / cols) * pitch + 4}"`;
      if (i % 9 !== 8) groups[n % 20 < 11 ? 0 : n % 20 < 18 ? 1 + (n % 3) : 4].push(`<circle ${at} r="3.2" opacity=".34"/><circle ${at} r="1.4"/>`);
    }
    return `<svg aria-hidden="true"><defs>${groups.map((g, k) => `<pattern id="l${k}" width="${cols * pitch}" height="${rows * pitch}" patternUnits="userSpaceOnUse">${g.join('')}</pattern>`).join('')}</defs>${groups.map((g, k) => `<rect class="g${k}" width="100%" height="100%" fill="url(#l${k})"/>`).join('')}</svg>`;
  })();

  define('dd-window', `
:host { position: absolute; inset: 0; display: flex; flex-direction: column; color: var(--dd-fg); }
.plate { position: absolute; inset: 0; background: var(--dd-frame-edge); clip-path: var(--shape); }
.plate::after { content: ""; position: absolute; inset: 1px; background: var(--dd-frame-bg); clip-path: var(--shape); }
:host { --shape: polygon(var(--dd-cut) 0, 100% 0, 100% calc(100% - var(--dd-cut)), calc(100% - var(--dd-cut)) 100%, 0 100%, 0 var(--dd-cut)); }
header { position: relative; display: flex; align-items: center; gap: 10px; height: 36px; margin: 1px; padding: 0 8px 0 calc(var(--dd-cut) + 8px); background: var(--dd-title-bg);
  clip-path: polygon(var(--dd-cut) 0, 100% 0, 100% 100%, 0 100%, 0 var(--dd-cut)); color: var(--dd-title-fg); font: 600 16px var(--dd-display); letter-spacing: .12em; text-transform: var(--dd-title-case); text-shadow: var(--dd-title-glow); cursor: move; }
header .t { padding-right: 9px; margin-right: -9px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.stripe { position: relative; height: 5px; margin: 0 1px; background: var(--dd-stripe); opacity: .85; }
button { width: 26px; height: 22px; border: 1px solid currentColor; background: none; color: inherit; font: 14px/1 var(--dd-mono); opacity: .75; cursor: pointer; }
button:hover, button:focus-visible { opacity: 1; outline: 1px solid currentColor; } .close:hover, .close:focus-visible { background: var(--dd-danger); color: #fff; outline: none; }
[hidden] { display: none; } .pin svg { display: block; margin: auto; } .pin[aria-pressed="true"] { opacity: 1; background: var(--dd-accent); color: var(--dd-on-accent); text-shadow: none; }
/* A frame: the content is a screen set into it, and the wider lower edge has lamps too. With --dd-frame 0px there is none of this. */
.screen { position: relative; flex: 1; min-height: 0; display: flex; overflow: hidden; margin: calc(var(--dd-frame) * .4) var(--dd-frame) calc(var(--dd-frame) * 2); border-radius: var(--dd-frame); background: var(--dd-screen);
  box-shadow: 0 0 0 calc(var(--dd-frame) * .2) rgba(24, 18, 14, .75), 0 0 0 calc(var(--dd-frame) * .3) rgba(255, 250, 232, .4), inset 0 0 calc(var(--dd-frame) * 3) rgba(0, 0, 0, .6); }
.lamps { position: relative; flex: 1; height: 24px; overflow: hidden; border-radius: 2px; background: var(--dd-lamp-panel); }
.lamps svg { display: block; width: round(down, 100%, 8px); height: 24px; fill: var(--dd-lamp); }
.chin { position: absolute; left: calc(var(--dd-frame) * 1.4); right: calc(var(--dd-frame) * 2.4); bottom: calc(var(--dd-frame) * .15); height: calc(var(--dd-frame) * 1.6); }
.g4 { opacity: .22; } .g1, .g2, .g3 { animation: lamp var(--dd-lamp-blink) step-end infinite; } .g2 { animation-duration: calc(var(--dd-lamp-blink) * 1.7); animation-delay: -1s; } .g3 { animation-duration: calc(var(--dd-lamp-blink) * 2.3); animation-delay: -3s; }
@keyframes lamp { 0% { opacity: 1; } 55% { opacity: .22; } 70% { opacity: 1; } 80% { opacity: .22; } }
main { position: relative; flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 12px; padding: calc(14px - var(--dd-frame) * .4) calc(16px - var(--dd-frame) * .4) calc(18px - var(--dd-frame) * .8); scrollbar-color: var(--dd-line) transparent; }
:host([rolled]) { --shape: polygon(var(--dd-cut) 0, 100% 0, 100% 100%, 0 100%, 0 var(--dd-cut)); } :host([rolled]) :is(.stripe, .screen, .chin, .scan) { display: none; }
.scan { position: absolute; inset: 0; margin: min(var(--dd-frame) * 9, 45px) var(--dd-frame) calc(var(--dd-frame) * 2); pointer-events: none; opacity: var(--dd-scan); background: repeating-linear-gradient(180deg, rgba(0,0,0,.28) 0 1px, transparent 1px 3px); clip-path: var(--shape); }`,
  `<div class="plate"></div><header part="title"><span class="t"></span><div class="lamps">${lamps}</div><slot name="status"></slot><button class="pin" title="Keep visible while playing" aria-label="Keep visible while playing" aria-pressed="false" hidden><svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor"><path d="M3 0h6v1.5H8.2v3.7L10 7v1H6.6v4H5.4V8H2V7l1.8-1.8V1.5H3z"/></svg></button><button class="close" title="Close" aria-label="Close">×</button></header><div class="stripe"></div><div class="screen"><main><slot></slot></main></div><div class="lamps chin">${lamps}</div><div class="scan"></div>`,
  { watch: ['title', 'fixed'],
    setup() {
      const pin = this.$('.pin');
      pin.onclick = () => window.drydock?.pin(pin.getAttribute('aria-pressed') !== 'true');
      window.drydock?.on((m) => { if (m.event === 'window') { pin.setAttribute('aria-pressed', m.pinned); pin.hidden = m.windowed || this.hasAttribute('fixed'); this.toggleAttribute('rolled', !!m.rolled); } });
      this.$('header').addEventListener('pointerdown', (e) => { if (e.button === 0 && !e.composedPath().some((n) => n.localName === 'button')) window.drydock?.drag(); });
      // A double-click rolls the window up to its title bar, and down again
      this.$('header').addEventListener('dblclick', (e) => { if (!this.hasAttribute('fixed') && !e.composedPath().some((n) => n.localName === 'button')) window.drydock?.roll(!this.hasAttribute('rolled')); });
      this.$('.close').onclick = () => { if (this.dispatchEvent(new Event('close', { cancelable: true }))) window.drydock?.close(); };
    },
    update() { this.$('.t').textContent = this.getAttribute('title') ?? ''; this.$('.close').hidden = this.hasAttribute('fixed'); } });

  define('dd-panel', `
:host { display: block; padding: 10px 12px 12px; background: var(--dd-panel); border: 1px solid var(--dd-line); border-left: 3px solid var(--dd-accent-2); }
.l { margin-bottom: 8px; color: var(--dd-dim); font: 600 12px var(--dd-display); letter-spacing: .16em; text-transform: var(--dd-title-case); } .l:empty { display: none; }`,
  '<div class="l"></div><slot></slot>', { watch: ['label'], update() { this.$('.l').textContent = this.getAttribute('label') ?? ''; } });

  define('dd-readout', `
:host { display: flex; justify-content: space-between; gap: 16px; padding: 3px 0; } .l { color: var(--dd-dim); }
.v { font-family: var(--dd-mono); text-shadow: var(--dd-glow); text-align: right; }
:host([tone="ok"]) .v { color: var(--dd-ok); } :host([tone="warn"]) .v { color: var(--dd-warn); } :host([tone="danger"]) .v { color: var(--dd-danger); }`,
  '<span class="l"></span><span class="v"></span>', { watch: ['label', 'value'], update() { this.$('.l').textContent = this.getAttribute('label') ?? ''; this.$('.v').textContent = this.getAttribute('value') ?? '-'; } });

  define('dd-meter', `
:host { display: block; height: 14px; padding: 2px; border: 1px solid var(--dd-line); } .f { height: 100%; width: 0; background: repeating-linear-gradient(90deg, var(--dd-accent) 0 7px, transparent 7px 9px); }
:host([tone="warn"]) .f { background: repeating-linear-gradient(90deg, var(--dd-warn) 0 7px, transparent 7px 9px); }`,
  '<div class="f"></div>', { watch: ['value'], update() { this.$('.f').style.width = `${Math.min(100, Math.max(0, Number(this.getAttribute('value')) || 0))}%`; } });

  define('dd-button', `
:host { display: inline-block; --shape: polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px); }
button { position: relative; z-index: 0; width: 100%; min-height: 32px; padding: 5px 16px; border: 0; background: var(--dd-edge); color: var(--dd-fg); cursor: pointer;
  font: 600 14px var(--dd-display); letter-spacing: .1em; text-transform: var(--dd-title-case); clip-path: var(--shape); }
button::before { content: ""; position: absolute; z-index: -1; inset: 1px; background: linear-gradient(var(--dd-panel), var(--dd-panel)), linear-gradient(var(--dd-bg), var(--dd-bg)), #000; clip-path: var(--shape); }
button:hover, button:focus-visible { background: var(--dd-accent); color: var(--dd-accent); outline: none; } button:active { transform: translateY(1px); }
:host([active]) button { background: var(--dd-accent); color: var(--dd-on-accent); } :host([active]) button::before { display: none; }
:host([active]) button:hover { filter: brightness(1.12); } :host([disabled]) { opacity: .4; pointer-events: none; }`,
  '<button><slot></slot></button>', { watch: ['disabled'], update() { this.$('button').disabled = this.hasAttribute('disabled'); } });

  window.DryDockUI = { version: '0.1.0', setTheme };
})();
