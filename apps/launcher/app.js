'use strict';
const el = (tag, text) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; return e; };
let theme = '', blink = true;

async function draw() {
  const [apps, themes] = await Promise.all([drydock.apps.list(), drydock.apps.themes()]);
  document.getElementById('apps').replaceChildren(...apps.filter((a) => a.id !== 'launcher').map((a) => {
    const row = el('div'); row.className = 'app';
    const button = el('dd-button', a.open ? 'Close' : 'Open');
    button.toggleAttribute('active', a.open);
    button.onclick = () => drydock.apps.setOpen(a.id, !a.open);
    row.append(el('b', a.name), button, el('small', a.description));
    return row;
  }));
  document.getElementById('themes').replaceChildren(...themes.map((t) => {
    const button = el('dd-button', t.name);
    button.title = t.description;
    button.toggleAttribute('active', t.id === theme);
    button.onclick = () => drydock.apps.setTheme(t.id);
    return button;
  }));
  const lamps = document.getElementById('blink');
  lamps.hidden = !themes.find((t) => t.id === theme)?.blinks;
  lamps.toggleAttribute('active', blink);
  lamps.onclick = () => drydock.apps.setBlink(!blink);
}

drydock.on((m) => {
  if (m.event === 'state' && (m.state.theme !== theme || m.state.blink !== blink)) { ({ theme, blink } = m.state); draw(); }
  if (m.event === 'apps' || m.event === 'theme') draw();
});
draw();
