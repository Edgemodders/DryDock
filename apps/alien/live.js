'use strict';
// What the pages "Crawling" and "Fighting" share. They are not changes to the game's files: the plugin does it while the game runs (plugin/src/alien.cpp).
// what: the event with what is set, and the call in drydock.apps that sets it. fill(kit): the page's parts. now(kit): shows what the Alien does.
function Live(id, what, fill, now) {
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const row = (label, help, ...controls) => el('div', { className: 'row' }, el('div', {}, el('div', { className: 'name', textContent: label }), el('small', { textContent: help })), ...controls);
  const named = (e, label) => { e.setAttribute('label', label); return e; };
  let box = null;
  const kit = {
    set: null, alien: null, el, row,
    put: (o) => drydock.apps[what](o),
    panel: (label, ...rows) => named(el('dd-panel', {}, ...rows), label), readout: (id_, label) => named(el('dd-readout', { id: id_ }), label),
    text: (textContent) => el('p', { className: 'dim', textContent }),
    onOff(id_, label, help, name) {
      const b = el('dd-button', { className: 'switch', id: id_, textContent: kit.set[name] ? 'On' : 'Off', onclick: () => kit.put({ [name]: !kit.set[name] }) }); b.toggleAttribute('active', kit.set[name]);
      return row(label, help, b);
    },
    choice(id_, label, help, name, options) {
      const s = el('dd-select', { id: id_, onchange: () => kit.put({ [name]: Number(s.value) }) }, ...Object.entries(options).map(([value, textContent]) => el('option', { value, textContent, selected: Number(value) === kit.set[name] })));
      s.setAttribute('aria-label', label); return row(label, help, s);
    },
    slider(label, help, name, { min, max, step, unit }) {
      const input = el('input', { type: 'range', min, max, step, value: kit.set[name] }), text = el('span'), line = el('div', {}, input); // not the class "slide": that marks the original, and these have none
      const show = () => { text.textContent = `${input.value} ${unit}`; input.style.setProperty('--at', `${(input.value - min) / (max - min) * 100}%`); }; show();
      input.setAttribute('aria-label', label); input.oninput = show; input.onchange = () => kit.put({ [name]: Number(input.value) });
      return row(label, help, line, el('div', { className: 'num' }, text));
    },
    say(id_, value, tone = '') { const r = box.querySelector(`#${id_}`); r.setAttribute('value', value); r.setAttribute('tone', tone); },
  };
  const update = () => {
    if (!box?.isConnected || !kit.set) return;
    const problem = kit.alien?.problem, p = box.querySelector('.problem'); p.hidden = !problem; p.textContent = problem ? `It cannot work here: ${problem}` : '';
    now(kit);
  };
  const draw = () => { if (!box?.isConnected || !kit.set) return; const [intro, ...parts] = fill(kit), p = el('p', { className: 'problem', hidden: true }); p.style.color = 'var(--dd-warn)'; box.replaceChildren(kit.text(intro), p, ...parts); update(); };
  drydock.on((m) => { if (m.event === what) { kit.set = m.set; draw(); } else if (m.event === 'alien') { kit.alien = m.alien; update(); } });
  return { draw: (to) => { box = el('div', { id }); box.style.cssText = 'display: flex; flex-direction: column; gap: 12px;'; to.append(box); draw(); } };
}
