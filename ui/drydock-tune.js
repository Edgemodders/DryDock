/* A window of settings that change the game's own files. An app only says which: see docs/files.md.
 *   <script src="drydock://ui/drydock-ui.js"></script> <script src="drydock://ui/drydock-tune.js"></script>
 *   DryDockTune({ title: 'My tuning', pages: [{ name: 'Alien', groups: [{ title: 'Health', rows: [
 *     { label: 'Health', at: ['CHR_INFO/ATTRIBUTES/ALIEN.BML', 'Attribute/Health/Max_Health'], min: 100, max: 50000, step: 100 } ] }] }] });
 * A page may have pick: { label, options: { value: 'Name' }, groups: (value) => [...] } instead of groups, or draw(box, tools) for something else.
 * A row: label, help, and at: [file, address] or a list of them. min, max, step, unit: a number. times: true: a multiple of the originals.
 * on: 'x': a switch that writes x; off: 'x': one that is on until it writes x. choices: { value: 'What it means' }. loot: true: at is ['LOOT', 'scrap.count']. */
(() => {
  'use strict';
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k !== null && k !== undefined)); return e; };
  const style = el('style', { textContent: `
.tune { flex: 1; min-height: 0; display: grid; grid-template-columns: 190px 1fr; gap: 14px; } .tune.one { grid-template-columns: 1fr; }
.tune nav { display: flex; flex-direction: column; overflow: auto; } .tune nav button { padding: 8px 10px; border: 0; border-left: 3px solid transparent; background: none; color: var(--dd-fg); font: 600 15px var(--dd-display); letter-spacing: .03em; text-align: left; cursor: pointer; }
.tune nav button:hover, .tune nav button:focus-visible { background: var(--dd-panel); outline: none; } .tune nav button[aria-current="true"] { background: var(--dd-panel); border-left-color: var(--dd-accent); } .tune nav i { float: right; color: var(--dd-accent); font: 13px var(--dd-mono); }
.tune .page { min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 12px; padding-right: 6px; scrollbar-color: var(--dd-line) transparent; } .tune .page > * { flex: none; }
.tune p { margin: 0; } .tune .dim, .tune small { color: var(--dd-dim); } .tune dd-panel > p { margin-bottom: 8px; }
.row { display: grid; grid-template-columns: minmax(0, 1fr) 210px 96px 26px; align-items: center; gap: 2px 12px; padding: 6px 0; } .row + .row { border-top: 1px solid var(--dd-line); } .row small { display: block; font-size: 13px; line-height: 1.3; }
.row .none { grid-column: 2 / -1; } .row.mine .name { color: var(--dd-accent); } .row .slide { position: relative; height: 26px; } .row .slide::after { content: ""; position: absolute; left: calc(7px + (100% - 14px) * var(--was)); top: 3px; width: 1px; height: 5px; background: var(--dd-fg); }
.row input[type=range] { width: 100%; height: 26px; margin: 0; appearance: none; background: none; cursor: pointer; } .row input::-webkit-slider-runnable-track { height: 4px; background: linear-gradient(90deg, var(--dd-accent) var(--at), var(--dd-line) var(--at)); }
.row input::-webkit-slider-thumb { appearance: none; width: 14px; height: 16px; margin-top: -6px; border: 0; background: var(--dd-accent); clip-path: polygon(4px 0, 100% 0, 100% calc(100% - 4px), calc(100% - 4px) 100%, 0 100%, 0 4px); } .row input:focus-visible { outline: 1px solid var(--dd-accent); }
.row .num { display: flex; align-items: baseline; gap: 5px; font-family: var(--dd-mono); } .row .num input { width: 62px; padding: 3px 5px; border: 1px solid var(--dd-line); background: var(--dd-panel); color: var(--dd-fg); font: 14px var(--dd-mono); text-align: right; }
.row .switch { grid-column: 2 / 4; justify-self: end; min-width: 84px; text-align: center; }
.undo { width: 26px; height: 24px; padding: 0; border: 0; background: none; color: var(--dd-dim); font: 17px/1 var(--dd-mono); cursor: pointer; } .undo:hover, .undo:focus-visible { color: var(--dd-accent); outline: 1px solid currentColor; } .undo[hidden] { visibility: hidden; display: block; }
.pick { display: flex; align-items: center; gap: 12px; font-weight: 600; } .pick select { flex: 1; } .row select, .pick select { padding: 5px; border: 1px solid var(--dd-line); background: var(--dd-bg); color: var(--dd-fg); font: 14px var(--dd-body); } .row select { grid-column: 2 / 4; }
.presets { display: flex; flex-wrap: wrap; gap: 8px; } .foot { flex: none; display: flex; align-items: center; gap: 12px; min-height: 34px; } .foot span { flex: 1; } .foot .warn { color: var(--dd-warn); } .foot .bad { color: var(--dd-danger); }` });
  document.head.append(style);

  const targets = (row) => (Array.isArray(row.at[0]) ? row.at : [row.at]);
  const tidy = (n) => String(Number(Number(n).toFixed(3)));

  window.DryDockTune = ({ title, pages, page = 0 }) => {
    const known = new Map(); // "file address" -> what the host said
    const key = (f, a) => `${f} ${a}`, get = ([f, a]) => known.get(key(f, a));
    let status = null, at = page, sure = false, note = '';
    const groupsOf = (p) => (p.pick ? p.pick.groups(p.pick.now ??= Object.keys(p.pick.options)[0]) : p.groups ?? []);
    const allRows = (p) => groupsOf(p).flatMap((g) => g.rows ?? []);
    const everyRow = (p) => (p.pick ? Object.keys(p.pick.options).flatMap((o) => p.pick.groups(o)).flatMap((g) => g.rows ?? []) : allRows(p));

    async function load(rows) {
      const wanted = {}; let loot = false;
      for (const row of rows) for (const [f, a] of targets(row)) if (f === 'LOOT') loot = true; else (wanted[f] ??= []).push(a);
      if (loot) { const { mine } = await drydock.files.loot(); for (const row of rows) for (const [f, a] of targets(row)) if (f === 'LOOT') known.set(key(f, a), { original: '1', own: true, ...(mine[a] !== undefined && { mine: `*${mine[a]}`, now: String(mine[a]) }) }); }
      if (Object.keys(wanted).length) for (const [f, values] of Object.entries(await drydock.files.get(wanted))) for (const [a, v] of Object.entries(values)) known.set(key(f, a), v);
    }
    // A multiple is written where a file has its own value; the files that take it from another follow by themselves.
    const parts = (row) => targets(row).filter((t) => { const v = get(t); return v?.original != null && (!row.times || row.create || v.own); });
    const changed = (row) => parts(row).some((t) => get(t).mine !== undefined);
    async function put(row, value) { // null: the original
      const changes = {};
      for (const [f, a] of parts(row)) (changes[f] ??= {})[a] = value === null ? null : row.loot ? Number(value) : row.times ? `*${value}${row.whole ? 'w' : ''}` : value;
      await send(changes, [row]);
    }
    async function send(changes, rows) {
      note = '';
      try { status = await drydock.files.set(changes); await load(rows); } catch (e) { note = e.message.replace(/^.*?Error: /, ''); }
      draw(true);
    }

    // Nothing to set: a multiple of nothing, or a value that this file does not have.
    const useless = (row) => (row.times ? parts(row).length > 0 && parts(row).every((t) => Number(get(t).original) === 0) : row.optional && !parts(row).length);
    function control(row) {
      const own = parts(row), first = own[0] && get(own[0]), undo = el('button', { className: 'undo', textContent: '↺', title: 'Original', hidden: !changed(row), onclick: () => put(row, null) });
      undo.setAttribute('aria-label', `${row.label}: original`);
      const name = el('div', {}, el('div', { className: 'name', textContent: row.label }), row.help ? el('small', { textContent: row.help }) : null);
      const box = el('div', { className: `row${changed(row) ? ' mine' : ''}` }, name);
      if (!first) { box.append(el('small', { className: 'none', textContent: 'Not in your game’s files' })); return box; }
      if (row.on !== undefined || row.off !== undefined) {
        const set = own.every((t) => (get(t).now ?? get(t).original) === String(row.on ?? row.off)), on = row.on !== undefined ? set : !set, b = el('dd-button', { className: 'switch', textContent: on ? 'On' : 'Off', onclick: () => put(row, set ? null : row.on ?? row.off) });
        b.toggleAttribute('active', on); box.append(b, undo); return box;
      }
      if (row.choices) {
        const now = first.now ?? first.original, s = el('select', { onchange: () => put(row, s.value === first.original ? null : s.value) }, ...Object.entries({ ...(row.choices[now] === undefined && { [now]: now }), ...row.choices }).map(([value, text]) => el('option', { value, textContent: text, selected: value === now })));
        s.setAttribute('aria-label', row.label); box.append(s, undo); return box;
      }
      const factors = new Set(own.map((t) => { const v = get(t); return v.mine === undefined ? 1 : Number(/^\*([\d.]+)/.exec(v.mine)?.[1] ?? NaN); }));
      const mixed = row.times && factors.size > 1, was = row.times ? 1 : Number(first.original), now = row.times ? (mixed ? 1 : [...factors][0]) : Number(first.now ?? first.original);
      const min = Math.min(row.min ?? 0, was), max = Math.max(row.max ?? (row.times ? 3 : 100), was, Number.isFinite(now) ? now : was), share = (v) => (max > min ? (v - min) / (max - min) : 0);
      const slide = el('input', { type: 'range', min, max, step: row.step ?? (row.times ? 0.05 : 'any'), value: Number.isFinite(now) ? now : was }), text = el('input', { value: mixed || !Number.isFinite(now) ? 'mixed' : tidy(now), spellcheck: false });
      const show = () => slide.style.setProperty('--at', `${share(slide.value) * 100}%`); show();
      slide.oninput = () => { text.value = tidy(slide.value); show(); };
      slide.onchange = () => put(row, Number(slide.value) === was ? null : tidy(slide.value));
      text.onkeydown = (e) => { if (e.key === 'Enter') text.blur(); };
      text.onchange = () => { const n = Number(text.value.replace(',', '.').replace(/^[×x*]/, '')); if (text.value.trim() && Number.isFinite(n) && (n >= 0 || !row.times)) put(row, n === was ? null : tidy(n)); else draw(true); }; // beyond the slider's ends is allowed
      for (const i of [slide, text]) i.setAttribute('aria-label', row.label);
      const line = el('div', { className: 'slide' }, slide); line.style.setProperty('--was', share(was)); line.title = `Original: ${row.times ? '×1' : tidy(was)}${row.unit ? ` ${row.unit}` : ''}`;
      box.append(line, el('div', { className: 'num' }, row.times ? '×' : null, text, row.unit && !row.times ? el('small', { textContent: row.unit }) : null), undo);
      return box;
    }

    const nav = el('nav'), body = el('div', { className: 'page' }), foot = el('div', { className: 'foot' }), win = el('dd-window'); win.setAttribute('title', title);
    win.append(el('div', { className: `tune${pages.length < 2 ? ' one' : ''}` }, ...(pages.length < 2 ? [] : [nav]), body), foot);
    document.body.append(win);

    function drawFoot() {
      const s = status, words = note ? [note, 'bad'] : !s ? ['Reading the game’s files...', 'dim'] : !s.found ? ['DryDock does not know where the game is. It has to be in the game’s folder.', 'bad'] : s.problems?.length ? [s.problems[0], 'bad']
        : s.waiting ? ['Saving...', 'dim'] : s.restart ? ['Saved. Restart the game to play with it.', 'warn'] : s.changes ? ['Saved. The game uses it from its next start.', 'dim'] : ['Everything is as the game came.', 'dim'];
      const back = el('dd-button', { textContent: sure ? 'Yes, all of it' : 'Put originals back', onclick: async () => { if (!sure) { sure = true; drawFoot(); return; } sure = false; status = await drydock.files.reset(); await loadPage(); } });
      back.toggleAttribute('active', sure); back.toggleAttribute('disabled', !s?.changes);
      foot.replaceChildren(el('span', { textContent: words[0], className: words[1] }), back);
    }
    function draw(stay = false) {
      const p = pages[at], top = body.scrollTop;
      nav.replaceChildren(...pages.map((x, i) => { const n = everyRow(x).filter((r) => changed(r) && (r.times || r.on || r.off || parts(r).some((t) => get(t).mine && !/^\*/.test(get(t).mine)))).length, // a multiple counts where it was set, not at each number it reaches
        b = el('button', { onclick: () => { at = i; sure = false; loadPage(); } }, x.name, n ? el('i', { textContent: n, title: 'Changed' }) : null); b.setAttribute('aria-current', i === at); return b; }));
      if (p.draw) { if (!stay) { body.replaceChildren(); p.draw(body, { el, set: (s) => { status = s; note = ''; draw(true); }, fail: (e) => { note = e.message.replace(/^.*?Error: /, ''); drawFoot(); } }); } drawFoot(); return; }
      const presets = p.presets && el('dd-panel', {}, el('div', { className: 'presets' }, ...p.presets.map((x) => el('dd-button', { textContent: x.name, title: x.help ?? '', onclick: () => preset(p, x) }))));
      presets?.setAttribute('label', p.presetsTitle ?? 'Start from');
      body.replaceChildren(...(p.intro ? [el('p', { className: 'dim', textContent: p.intro })] : []), ...(presets ? [presets] : []), ...(p.pick ? [picker(p)] : []), ...groupsOf(p).filter((g) => !g.rows?.length || g.rows.some((r) => !useless(r))).map((g) => { const panel = el('dd-panel', {}, g.help ? el('p', { className: 'dim', textContent: g.help }) : null, ...(g.rows ?? []).filter((r) => !useless(r)).map(control)); panel.setAttribute('label', g.title ?? ''); return panel; }));
      if (stay) body.scrollTop = top;
      drawFoot();
    }
    function picker(p) {
      const s = el('select', { onchange: () => { p.pick.now = s.value; loadPage(); } }, ...Object.entries(p.pick.options).map(([value, text]) => el('option', { value, textContent: text, selected: value === p.pick.now })));
      s.setAttribute('aria-label', p.pick.label);
      return el('div', { className: 'pick' }, el('span', { textContent: p.pick.label }), s);
    }
    // values: { row id: value }. Every other row that a preset of this page can touch goes back to its original.
    function preset(p, { values }) {
      const changes = {}, rows = allRows(p).filter((r) => r.id && p.presets.some((x) => r.id in x.values));
      for (const row of rows) for (const [f, a] of parts(row)) (changes[f] ??= {})[a] = !(row.id in values) ? null : row.loot ? Number(values[row.id]) : row.times ? `*${values[row.id]}${row.whole ? 'w' : ''}` : String(values[row.id]);
      return send(changes, rows);
    }
    async function loadPage() { try { status = await drydock.files.status(); if (status.found) await load(allRows(pages[at])); } catch (e) { note = e.message.replace(/^.*?Error: /, ''); } draw(); }

    drydock.on((m) => { if (m.event === 'files') { const before = status?.changes; status = m.files; if (before !== undefined && before !== status.changes && !pages[at].draw && document.activeElement === document.body) loadPage(); else drawFoot(); } });
    draw();
    // The current page first, then the others in the background, for the numbers in the list.
    loadPage().then(async () => { for (const p of pages) if ((p !== pages[at] || p.pick) && status?.found) await load(everyRow(p)).catch(() => {}); draw(true); });
  };
})();
