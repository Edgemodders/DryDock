'use strict';
const $ = (id) => document.getElementById(id), ask = (order, o) => drydock.apps.xray(order, o);
const KEYS = { 0: 'None', 2: 'Right mouse', 4: 'Middle mouse', 5: 'Mouse 4', 6: 'Mouse 5', 8: 'Backspace', 9: 'Tab', 13: 'Enter', 16: 'Shift', 17: 'Ctrl', 18: 'Alt', 19: 'Pause', 20: 'Caps Lock', 32: 'Space', 33: 'Page Up', 34: 'Page Down', 35: 'End', 36: 'Home', 37: 'Left', 38: 'Up', 39: 'Right', 40: 'Down', 44: 'Print Screen', 45: 'Insert', 46: 'Delete', 106: 'Num *', 107: 'Num +', 109: 'Num -', 110: 'Num .', 111: 'Num /', 144: 'Num Lock', 145: 'Scroll Lock' };
const PAD = { 0: 'None', 0x1: 'D-pad up', 0x2: 'D-pad down', 0x4: 'D-pad left', 0x8: 'D-pad right', 0x10: 'Start', 0x20: 'Back', 0x40: 'Left stick', 0x80: 'Right stick', 0x100: 'Left bumper', 0x200: 'Right bumper', 0x1000: 'A', 0x2000: 'B', 0x4000: 'X', 0x8000: 'Y', 0x10000: 'Left trigger', 0x20000: 'Right trigger' };
const GAMES = new Set([2, 9, 16, 17, 32, 37, 38, 39, 40, 112, 113, 115, ...'0123456789ACDEFIQRSUW'].map((k) => (typeof k === 'string' ? k.charCodeAt(0) : k))); // what the game uses itself
const LASTS = [10, 20, 30, 45, 60, 120, 300], NOISES = [0, 5, 10, 15, 25, 40];
const keyName = (k) => KEYS[k] ?? (k >= 48 && k <= 90 ? String.fromCharCode(k) : k >= 96 && k <= 105 ? `Num ${k - 96}` : k >= 112 && k <= 135 ? `F${k - 111}` : `Key ${k}`);
let mine = '', heard = ''; // which of the two this window asked to be listened for

$('seconds').append(...LASTS.map((n) => new Option(n < 60 ? `${n} seconds` : n === 60 ? '1 minute' : `${n / 60} minutes`, n)));
$('noise').append(...NOISES.map((n) => new Option(n ? `${n} m` : 'Silent', n)));

function show(set, now) { // set: what the player chose. now: what the plugin last said, or null
  const problem = now?.problem, listens = now?.listens ?? '';
  $('problem').hidden = !problem; $('problem').textContent = problem ? `It cannot be used: ${problem}` : '';
  for (const b of document.querySelectorAll('[data-set]')) { const [[name, value]] = Object.entries(JSON.parse(b.dataset.set)); b.toggleAttribute('active', set[name] === value && value !== 0); }
  $('now').setAttribute('value', !now ? 'no game' : problem ? '-' : now.on ? (now.aliens ? 'shows the Alien' : 'on, no Alien to see') : now.none ? 'no battery' : set.enabled ? 'waits for the button' : 'off');
  $('now').setAttribute('tone', now?.on ? 'ok' : now?.none ? 'danger' : '');
  $('spare').setAttribute('value', now?.batteries >= 0 ? now.batteries : '-'); $('spare').setAttribute('tone', now?.batteries === 0 && !set.free ? 'warn' : '');
  $('left').setAttribute('value', set.free ? 'not used' : now ? `${Math.round((now.charge ?? 0) * set.seconds)} s` : '-'); $('charge').setAttribute('value', set.free || !now ? 0 : now.charge * 100);
  $('look').toggleAttribute('disabled', !now || !!problem);
  for (const [id, text] of [['key', keyName(set.key)], ['pad', PAD[set.pad] ?? 'Several']]) {
    $(id).textContent = listens === id ? (id === 'key' ? 'Press a key... (Esc: stop)' : 'Press a button...') : text;
    $(id).toggleAttribute('active', listens === id); $(id).toggleAttribute('disabled', !now || !!problem);
  }
  const both = [GAMES.has(set.key) && keyName(set.key), ![0, 1].includes(set.pad) && PAD[set.pad]].filter(Boolean);
  $('taken').hidden = !both.length; $('taken').textContent = both.length ? `The game may use ${both.join(' and ')} too. Then both happen.` : '';
  if (!LASTS.includes(set.seconds) && ![...$('seconds').options].some((o) => o.value === String(set.seconds))) $('seconds').append(new Option(`${set.seconds} seconds`, set.seconds));
  $('seconds').value = set.seconds;
  if (![...$('noise').options].some((o) => o.value === String(set.noise))) $('noise').append(new Option(`${set.noise} m`, set.noise));
  $('noise').value = set.noise;
  // What was pressed while it listened, for the button this window asked about
  if (mine && heard === mine && !listens) { const what = mine === 'key' ? now?.heardKey : now?.heardPad; mine = ''; if (what) ask('set', { [heard]: what }); }
  heard = listens;
}

for (const b of document.querySelectorAll('[data-set]')) b.onclick = () => ask('set', JSON.parse(b.dataset.set));
for (const id of ['key', 'pad']) $(id).onclick = () => { document.activeElement?.blur(); if (mine === id && heard === id) { mine = ''; ask('stop'); return; } mine = id; ask('listen', { for: id }); }; // blur: or Space and Enter would press it again
$('look').onclick = () => ask('show', { seconds: 5 });
$('seconds').onchange = () => ask('set', { seconds: Number($('seconds').value) });
$('noise').onchange = () => ask('set', { noise: Number($('noise').value) });
drydock.on((m) => { if (m.event === 'xray') show(m.set, m.xray); });
