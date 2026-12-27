'use strict';
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
let apps = [], broken = [], picked = null, lines = [], all = true, errors = false, sure = false;

const WORDS = { running: 'Running in the background', ended: 'Ended by itself', crashed: 'Crashed', stuck: 'Not answering', off: 'Off' };
const bad = (a) => a.on && (a.status === 'crashed' || a.status === 'stuck');
const kind = (a) => [a.node && 'Node mod', a.hud ? 'HUD' : a.window && 'window'].filter(Boolean).join(' and ');

async function load() {
  [apps, broken] = await Promise.all([drydock.apps.list(), drydock.apps.broken()]);
  if (!apps.some((a) => a.id === picked) && !broken.some((b) => b.dir === picked)) picked = (apps.find((a) => !a.builtin) ?? apps[0])?.id;
  drawList(); drawDetails();
}
function pick(id) { picked = id; sure = false; drawList(); drawDetails(); drawLog(); }

function drawList() {
  const item = (key, name, cls) => {
    const b = el('button', undefined, `item ${cls}`); b.append(el('i', undefined, 'dot'), el('span', name));
    b.setAttribute('aria-current', key === picked); b.onclick = () => pick(key);
    return b;
  };
  const row = (a) => item(a.id, a.name, bad(a) ? 'bad' : a.on ? 'ok' : 'off');
  const mine = apps.filter((a) => !a.builtin);
  $('list').replaceChildren(el('div', 'Yours', 'group'), ...mine.map(row), ...broken.map((b) => item(b.dir, b.name, 'bad')),
    ...(mine.length + broken.length ? [] : [el('p', 'None yet. Put a mod in your mods folder and it appears here.', 'dim')]),
    el('div', 'With DryDock', 'group'), ...apps.filter((a) => a.builtin).map(row));
}

function drawDetails() {
  const a = apps.find((x) => x.id === picked), b = broken.find((x) => x.dir === picked);
  const button = (text, fn, active) => { const e = el('dd-button', text); e.toggleAttribute('active', !!active); e.onclick = fn; return e; };
  if (b) { $('details').replaceChildren(el('h1', b.name), el('p', 'This mod cannot be read. Its drydock-app.json has a mistake:'), el('div', b.message, 'error')); return; }
  if (!a) { $('details').replaceChildren(); return; }
  const title = el('h1', a.name); title.append(el('small', a.version));
  const out = [title, el('p', `${kind(a)}${a.author ? ` by ${a.author}` : ''}${a.node ? `. ${WORDS[a.status]}` : ''}`, 'dim'), el('p', a.description)];
  if (a.on && a.window && a.id !== 'manager' && !a.hud) out.push(el('p', a.open ? 'Its window is open.' : 'Its window is closed.', a.open ? 'dim' : 'warn'));
  if (a.changes) out.push(el('p', `${a.changes} ${a.changes === 1 ? 'change' : 'changes'} in the game's files${a.on ? '' : ', while it is on'}.`));
  if (a.node && !a.on) out.push(el('p', 'A Node mod can read and change anything on this PC. Turn it on only if you trust who made it.', 'warn'));
  if (bad(a) && a.error) out.push(el('div', a.error, 'error'));
  const row = el('div', undefined, 'buttons');
  if (a.on && a.window && a.id !== 'manager') { // first: it is what most people want here
    row.append(button(a.open ? 'Bring to front' : 'Open window', () => drydock.apps.setOpen(a.id, true), !a.open));
    if (a.open) row.append(button('Close window', () => drydock.apps.setOpen(a.id, false)));
  }
  if (!a.builtin || a.node || a.changesGame) row.append(button(a.on ? 'Turn off' : 'Turn on', () => drydock.apps.setOn(a.id, !a.on), !a.on));
  if (a.on && a.node) row.append(button('Restart', () => drydock.apps.restart(a.id)));
  if (a.changes) row.append(button('Put originals back', () => drydock.apps.originals(a.id)));
  if (!a.builtin) row.append(button('Folder', () => drydock.apps.openFolder(a.id)), button(sure ? 'Yes, remove it' : 'Remove', async () => {
    if (!sure) { sure = true; drawDetails(); return; }
    sure = false; await drydock.apps.remove(a.id).catch((e) => { throw new Error(`Could not remove ${a.name}: ${e.message}`); });
  }, sure));
  if (sure) out.push(el('p', 'It goes to the Recycle Bin. What it saved stays.', 'warn'));
  if (row.childElementCount) out.push(row);
  $('details').replaceChildren(...out);
}

const shows = (l) => (all || l.id === picked) && (!errors || l.level !== 'info');
function lineOf(l) {
  const d = el('div', undefined, `${l.level}-line`);
  d.append(el('time', `${new Date(l.time).toTimeString().slice(0, 8)} `), ...(all ? [el('i', `${l.id}: `)] : []), l.text);
  return d;
}
function drawLog() {
  const own = apps.find((a) => a.id === picked)?.name;
  $('all').textContent = all ? 'All mods' : `Only ${own ?? 'this one'}`;
  $('errors').toggleAttribute('active', errors);
  const seen = lines.filter(shows).slice(-300);
  $('lines').replaceChildren(...(seen.length ? seen.map(lineOf) : [el('div', errors ? 'No problems.' : 'Nothing yet. What Node mods print with console.log shows here.', 'dim')]));
  $('lines').scrollTop = $('lines').scrollHeight;
}
$('all').onclick = () => { all = !all; drawLog(); };
$('errors').onclick = () => { errors = !errors; drawLog(); };
$('mine').onclick = () => drydock.apps.openFolder();

drydock.on((m) => {
  if (m.event === 'apps') load();
  if (m.event !== 'log') return;
  lines = [...lines, ...m.lines.filter((l) => !lines.length || l.n > lines.at(-1).n)].slice(-600);
  const box = $('lines'), atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 30, top = box.scrollTop;
  drawLog();
  if (!atEnd) box.scrollTop = top; // reading further up: stay there
});
(async () => { lines = await drydock.apps.log(); await load(); drawLog(); })();
