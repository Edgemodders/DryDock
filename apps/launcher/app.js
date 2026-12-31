'use strict';
const el = (tag, text) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; return e; };
const $ = (id) => document.getElementById(id);
const CLOSED = [190, 44], WIDE = [250, 44], OPEN = [440, 720], TALL = [440, 840]; // TALL: with the updates
let theme = '', blink = true;
let saves = null, sure = false; // saves: what the game last said about the switch that keeps it from saving

function show(open) {
  $('panel').hidden = !open;
  $('toggle').toggleAttribute('active', open); $('toggle').setAttribute('aria-expanded', open);
  size();
}
const size = () => drydock.resize(...(!$('panel').hidden ? ($('update').hidden ? OPEN : TALL) : saves?.held ? WIDE : CLOSED));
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

// The switch that keeps the game from saving. Turning it off asks once more: from then on, what happened meanwhile can be saved.
function drawSaves() {
  const { problem, wanted, held, kept, last } = saves ?? {}, on = !!(wanted || held);
  if (!on) sure = false;
  $('saving').hidden = !saves; $('saving').classList.toggle('on', on && !problem);
  if ($('nosave').hidden !== !held) { $('nosave').hidden = !held; $('key').hidden = !!held; document.querySelector('.tab').classList.toggle('wide', !!held); size(); }
  $('hold').hidden = !!problem;
  $('hold').textContent = !on ? 'Stop saving' : sure ? 'Yes, save again' : 'Save again'; $('hold').toggleAttribute('active', on);
  $('saves').textContent = problem ? `The game saves as usual. DryDock cannot stop it: ${problem}`
    : sure ? 'Load your last real save first. Otherwise the next save keeps what you did since.'
    : wanted !== held ? 'One moment: the game finishes what it is doing.'
    : held ? `Nothing is saved until you close the game: no checkpoints, progress or settings, and nothing at a save station.${kept ? ` Kept back: ${kept}, the last one: ${last}.` : ''}`
    : 'The game saves as usual. Stop it before you try something out, and your campaign stays as it is.';
}
$('hold').onclick = () => {
  const on = saves.wanted || saves.held;
  if (on && !sure) { sure = true; drawSaves(); return; }
  sure = false; drydock.apps.holdSaves(!on);
};

// A newer DryDock goes in once the game is closed. DryDock looks for one only when asked, unless auto-update is on.
const MB = (n) => Math.round(n / 1048576);
let loadDoes = 'load', auto = false;
function drawUpdate(u) {
  const there = !!u && u.state !== 'none', ready = u?.state === 'ready', busy = u?.state === 'loading' || u?.state === 'unpacking';
  if ($('update').hidden !== !u) { $('update').hidden = !u; size(); }
  $('new').hidden = u?.state !== 'new';
  if (!u) return;
  auto = u.auto; $('auto').toggleAttribute('active', auto); $('update').classList.toggle('there', there); // news goes to the top
  $('look').hidden = there;
  if (!there) {
    $('news').className = ''; $('far').hidden = $('load').hidden = $('page').hidden = true;
    $('news').textContent = !auto ? `This is DryDock ${u.mine}. It looks for a new version only when you press Look now.` : `This is DryDock ${u.mine}. It looks for a new version once a day${u.lost ? ' and tells you.' : ', and puts it in when you close the game.'}`;
    return;
  }
  $('news').className = u.problem ? 'wrong' : '';
  $('news').textContent = (u.problem ? `${u.problem} ` : '') + (ready ? `DryDock ${u.version} is ready. It goes in when you close the game.`
    : u.state === 'unpacking' ? `Unpacking DryDock ${u.version}.`
    : busy ? `Fetching DryDock ${u.version}: ${MB(u.done)} of ${MB(u.size)} MB. You can play on.`
    : `DryDock ${u.version} is out (${MB(u.size)} MB).${u.lost ? ' Its page has the download.' : u.problem ? '' : ' Your settings and apps stay.'}`);
  $('far').hidden = !busy; $('far').setAttribute('value', u.state === 'unpacking' ? 100 : (100 * u.done) / u.size);
  $('load').hidden = u.lost; $('page').hidden = busy;
  loadDoes = busy || ready ? 'drop' : 'load';
  $('load').textContent = busy ? 'Stop' : ready ? 'Not now' : u.problem ? 'Try again' : 'Update';
  $('load').toggleAttribute('active', loadDoes === 'load');
}
$('load').onclick = () => drydock.apps.update(loadDoes);
$('look').onclick = () => drydock.apps.update('look');
$('auto').onclick = () => drydock.apps.update('auto', !auto);
$('page').onclick = () => drydock.apps.update('page');

drydock.on((m) => {
  if (m.event === 'update') drawUpdate(m.update);
  if (m.event === 'saves') { saves = m.saves; drawSaves(); }
  if (m.event === 'shown') $('key').textContent = m.input ? '' : 'F10'; // the button works once the windows have the mouse
  if (m.event === 'state' && (m.state.theme !== theme || m.state.blink !== blink)) { ({ theme, blink } = m.state); draw(); }
  if (m.event === 'apps' || m.event === 'theme') draw();
});
draw();
