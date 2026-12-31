'use strict';
const $ = (id) => document.getElementById(id), set = (id, value, tone = '') => { $(id).setAttribute('value', value); $(id).setAttribute('tone', tone); };
const AWARE = ['unaware', 'creeping', 'stalking', 'charging'];
const DOES = { 0: 'nothing', 1: 'waits', 8: 'leaps', 18: 'plays a scene', 19: 'attacks', 36: 'vent opening', 46: 'moves', 55: 'sets off', 56: 'moves', 57: 'turns', 58: 'moves in a vent', 59: 'stops', 60: 'hits and runs', 65: 'attacks', 75: 'moves, out of the level', 76: 'moves, out of the level', 77: 'waits, out of the level', 78: 'attacks', 83: 'reacts to you', 84: 'searches', 85: 'threatens', 86: 'stunned', 87: 'driven off by fire', 88: 'watches a threat', 89: 'stunned' };
let alien = null, was = {}, notes = [];

const does = (h) => DOES[h.action] ?? `action ${h.action}`;
function note(text) {
  notes = [...notes, `${new Date().toTimeString().slice(0, 8)}  ${text}`].slice(-5);
  $('notes').textContent = notes.join('\n');
}

const high = (a) => !a.where || !(a.high > 0) ? 'on the floor' : a.high < 1 ? 'on its way' : a.where === 2 ? 'on a wall' : 'on the ceiling';

function show(a) { // a: what the plugin last said, or null
  const h = a?.here, problem = !a ? 'No game. Start Alien: Isolation and load a level.' : a.problem && `The Alien cannot be given orders: ${a.problem}`;
  $('problem').hidden = !problem; $('problem').textContent = problem || '';
  for (const b of document.querySelectorAll('dd-button')) b.toggleAttribute('disabled', !!problem);
  set('where', h ? `${h.distance < 0 ? '?' : h.distance.toFixed(0)} m, ${h.speed.toFixed(1)} m/s` : a && !problem ? 'none here' : '-', h && h.distance >= 0 && h.distance < 15 ? 'danger' : '');
  set('mood', h ? AWARE[h.aware] ?? h.aware : '-', h?.aware > 1 ? 'danger' : h?.aware ? 'warn' : '');
  set('does', h ? (h.vent ? 'in a vent' : h.backstage ? 'out of the level' : does(h)) : '-');
  const left = a?.left > 0 ? `, ${Math.ceil(a.left)} s` : '';
  set('crawls', !a || problem ? '-' : a.jump === 2 ? 'jumps up' : a.jump === 1 ? 'waits to jump' : a.grab > 1 ? 'grabs you' : h?.ours ? `${high(a)}${left}${a.itself ? ', by itself' : ''}` : a.on ? `waits for its chance${left}` : h?.crouched ? 'by itself' : 'no', a?.grab > 1 ? 'danger' : h?.ours || a?.jump === 2 ? 'ok' : a?.on || a?.jump ? 'warn' : '');
  for (const b of document.querySelectorAll('[data-feet]')) b.toggleAttribute('active', a?.feet === Number(b.dataset.feet));
  for (const b of document.querySelectorAll('[data-where]')) b.toggleAttribute('active', a?.where === Number(b.dataset.where));
  for (const b of document.querySelectorAll('[data-notice]')) b.toggleAttribute('active', a?.notice === Number(b.dataset.notice));
  for (const b of document.querySelectorAll('[data-rustle]')) b.toggleAttribute('active', String(a?.rustle) === b.dataset.rustle);
  for (const b of document.querySelectorAll('[data-rise]')) b.toggleAttribute('active', String(a?.rise) === b.dataset.rise);
  for (const what of ['snatch', 'spare']) for (const b of document.querySelectorAll(`[data-${what}]`)) b.toggleAttribute('active', String(a?.[what]) === b.dataset[what]);
  document.querySelector('[data-do="grab"]').toggleAttribute('active', a?.grab > 0);
  for (const b of document.querySelectorAll('[data-androids]')) b.toggleAttribute('active', String(a ? !!(a.androids || a.hunts) : undefined) === b.dataset.androids);
  $('safe').toggleAttribute('active', !!a?.safe);

  const now = { ours: !!h?.ours, aware: h?.aware, action: h && does(h), again: a?.again ?? 0, attacks: a?.attacks ?? 0, high: a?.high ?? 0, jump: a?.jump ?? 0, grab: a?.grab ?? 0, away: !!(h?.vent || h?.backstage), here: !!h, said: a?.said ?? '', stunned: a?.stunned > 0 };
  if (now.said && now.said !== was.said) note(now.said);
  document.querySelector('[data-do="bring"]').toggleAttribute('active', !!a?.bring);
  if (was.here && now.here) {
    if (now.aware !== was.aware) note(`${AWARE[now.aware] ?? now.aware}, ${Math.round(h.distance)} m away`);
    if (now.action !== was.action && now.ours) note(`crawling: ${now.action}`);
  }
  if (now.stunned && !was.stunned) note(`stunned, ${Math.round(a.stunned)} s`);
  if (!now.stunned && was.stunned) note('no longer stunned');
  if (now.jump === 2 && was.jump !== 2) note('it jumps');
  if (now.grab > 1 && !(was.grab > 1)) note('it grabs you from the ceiling');
  if (now.away && !was.away && was.here) note('it is gone: in a vent or out of the level');
  if (now.ours && !was.ours && !now.jump && was.jump !== 2) note('it goes down');
  if (now.high === 1 && was.high !== 1) note(`it is ${high(a)}`);
  if (!now.high && was.high) note('back on the floor');
  if (!now.ours && was.ours) note(`up again; ${a?.steps ?? 0} footsteps kept silent`);
  if (now.again > (was.again ?? 0)) note('the game stood it up; down again');
  if (now.attacks > (was.attacks ?? 0)) note('an attack was held back');
  was = now;
}

for (const b of document.querySelectorAll('[data-do]')) b.onclick = () => { const { do: order, seconds } = b.dataset; note(`you: ${order}${seconds > 0 ? `, ${seconds} s` : ''}`); drydock.apps.alien(order, seconds === undefined ? {} : { seconds: Number(seconds) }); };
for (const b of document.querySelectorAll('[data-feet]')) b.onclick = () => drydock.apps.alien('set', { feet: Number(b.dataset.feet) });
for (const b of document.querySelectorAll('[data-where]')) b.onclick = () => drydock.apps.alien('set', { where: Number(b.dataset.where) });
for (const b of document.querySelectorAll('[data-notice]')) b.onclick = () => drydock.apps.alien('set', { notice: Number(b.dataset.notice) });
for (const b of document.querySelectorAll('[data-rustle]')) b.onclick = () => drydock.apps.alien('set', { rustle: b.dataset.rustle === 'true' });
for (const b of document.querySelectorAll('[data-rise]')) b.onclick = () => drydock.apps.alien('set', { rise: b.dataset.rise === 'true' });
for (const b of document.querySelectorAll('[data-androids]')) b.onclick = () => drydock.apps.alien('set', { androids: b.dataset.androids === 'true' });
for (const what of ['snatch', 'spare']) for (const b of document.querySelectorAll(`[data-${what}]`)) b.onclick = () => drydock.apps.alien('set', { [what]: b.dataset[what] === 'true' });
$('safe').onclick = () => drydock.apps.alien('set', { safe: !alien?.safe });

show(null);
drydock.on((m) => { if (m.event === 'alien') { alien = m.alien; show(alien); } });
