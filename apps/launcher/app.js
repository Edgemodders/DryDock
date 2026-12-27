'use strict';
const el = (tag, text) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; return e; };
const $ = (id) => document.getElementById(id);
const CLOSED = [190, 44], OPEN = [440, 620];
let theme = '', blink = true;

function show(open) {
  $('panel').hidden = !open;
  $('toggle').toggleAttribute('active', open); $('toggle').setAttribute('aria-expanded', open);
  drydock.resize(...(open ? OPEN : CLOSED));
}
$('toggle').onclick = () => show($('panel').hidden);
document.querySelector('.grip').onpointerdown = (e) => { if (e.button === 0) drydock.drag(); };

async function draw() {
  const [apps, themes] = await Promise.all([drydock.apps.list(), drydock.apps.themes()]);
  const here = apps.filter((a) => a.id !== 'launcher' && a.on), off = apps.filter((a) => !a.on).length;
  $('off').hidden = !off;
  $('off').textContent = off === 1 ? '1 mod is off. Turn it on in the Mod Manager.' : `${off} mods are off. Turn them on in the Mod Manager.`;
  $('apps').replaceChildren(...here.map((a) => {
    const row = el('div'); row.className = 'app';
    const wrong = a.status === 'crashed' ? 'Crashed. The Mod Manager says why.' : a.status === 'stuck' ? 'Not answering.' : '';
    row.append(el('b', a.name), Object.assign(el('small', wrong || a.description), { className: wrong && 'wrong' }));
    if (!a.window) return row; // it only works in the background
    const button = el('dd-button', a.open ? 'Close' : 'Open');
    button.toggleAttribute('active', a.open);
    button.onclick = () => drydock.apps.setOpen(a.id, !a.open);
    row.append(button);
    return row;
  }));
  $('themes').replaceChildren(...themes.map((t) => {
    const button = el('dd-button', t.name);
    button.title = t.description;
    button.toggleAttribute('active', t.id === theme);
    button.onclick = () => drydock.apps.setTheme(t.id);
    return button;
  }));
  const lamps = $('blink');
  lamps.hidden = !themes.find((t) => t.id === theme)?.blinks;
  lamps.toggleAttribute('active', blink);
  lamps.onclick = () => drydock.apps.setBlink(!blink);
}

drydock.on((m) => {
  if (m.event === 'shown') $('key').textContent = m.input ? '' : 'F10'; // the button works once the windows have the mouse
  if (m.event === 'state' && (m.state.theme !== theme || m.state.blink !== blink)) { ({ theme, blink } = m.state); draw(); }
  if (m.event === 'apps' || m.event === 'theme') draw();
});
draw();
