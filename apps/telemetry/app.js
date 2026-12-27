'use strict';
const set = (id, value, tone = '') => { const e = document.getElementById(id); e.setAttribute('value', value); e.setAttribute('tone', tone); };
const LIGHT = ['dark', 'partly lit', 'fully lit'];

function show(g) { // g: what the game last said, or null
  const p = g?.player, a = g?.alien;
  set('state', g ? g.state : 'no signal', g ? '' : 'warn');
  set('level', g?.level ? g.level.split('/').pop().toLowerCase().replace(/^bsp_/, '').replaceAll('_', ' ') : '-');
  set('position', p ? [p.x, p.y, p.z].map((v) => v.toFixed(1)).join('  ') : '-');
  const health = p?.healthMax ? 100 * p.health / p.healthMax : null;
  set('health', health === null ? '-' : `${p.health} / ${p.healthMax}`, health === null ? '' : health > 50 ? 'ok' : health > 25 ? 'warn' : 'danger');
  set('health-bar', health ?? 0, health !== null && health <= 50 ? 'warn' : '');
  set('stance', p ? [p.crouched ? 'crouched' : 'standing', p.hiding && 'hiding', p.inVent && 'in a vent', p.torch && 'torch out'].filter(Boolean).join(', ') : '-');
  set('light', LIGHT[p?.light] ?? '-');
  set('alien', a ? `${a.distance.toFixed(0)} m${a.inVents ? ', in the vents' : ''}` : p ? 'none' : '-', a ? (a.distance < 15 ? 'danger' : 'warn') : '');
  set('menace', a && a.menace >= 0 ? `${Math.round(a.menace * 100)}%` : '-');
  set('others', p ? g.others : '-');
}

show(null);
drydock.on((m) => { if (m.event === 'game') show(m.game); });
