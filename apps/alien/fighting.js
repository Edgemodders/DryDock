'use strict';
// The page "Fighting": it attacks androids, and what a shotgun does to it.
const Fighting = Live('fighting', 'fighting', ({ set, el, onOff, slider, choice, panel, readout }) => {
  const saves = onOff('saves', 'Cooldown on save', 'One stun, and one more each time you use a save station. Never more than one to come. Loading a game gives it back', 'saves'), seconds = slider('Stun duration', 'It may get up half a second sooner. More hits while it is down add nothing', 'seconds', { min: 1, max: 30, step: 1, unit: 's' });
  const extra = el('div', { id: 'each-hit', hidden: set.stun !== 1 }, saves, seconds); extra.style.borderTop = '1px solid var(--dd-line)';
  return ['What it fights, and what stops it. This works at once, also in a game you are playing. It keeps working with this window closed.',
    panel('Androids', onOff('androids', 'Attacks androids', 'It goes for Working Joes it notices, as it does for people. They do not fight back', 'androids')),
    panel('Shotgun', choice('stun', 'Stunned by shotgun', 'As always: only a full hit from near by stuns it. On: every hit does. Off: none does', 'stun', { 0: 'As always', 1: 'On', 2: 'Off' }), extra),
    panel('In this game', readout('stun-now', 'Shotgun'), readout('stun-count', 'Stunned'))];
}, ({ set, alien, say }) => {
  const none = !alien ? 'no game' : alien.problem ? '-' : '';
  say('stun-now', none || (alien.stunned > 0 ? `it is down, ${Math.ceil(alien.stunned)} s` : set.stun === 0 ? 'as always' : set.stun === 2 ? 'does not stun it' : alien.ready ? 'can stun it' : 'used up: find a save station'), none ? '' : alien.stunned > 0 ? 'ok' : set.stun === 1 && !alien.ready ? 'warn' : '');
  say('stun-count', none ? '-' : `${alien.stuns ?? 0} ${alien.stuns === 1 ? 'time' : 'times'}`);
});
