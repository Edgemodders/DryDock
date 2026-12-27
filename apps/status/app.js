'use strict';
const set = (id, value, tone = '') => { const e = document.getElementById(id); e.setAttribute('value', value); e.setAttribute('tone', tone); };

drydock.on((m) => {
  if (m.event !== 'state') return;
  const { connected, screen, stats, pictures } = m.state;
  set('link', connected ? 'LINKED' : 'NO SIGNAL', connected ? 'ok' : 'warn');
  set('screen', screen ? `${screen.backBufferWidth} x ${screen.backBufferHeight}` : '-');
  set('fps', stats ? stats.fps.toFixed(0) : '-');
  set('cost', stats ? `${stats.cpuMs.toFixed(2)} ms` : '-', stats && stats.cpuMs > 1 ? 'warn' : '');
  set('pictures', pictures === 'gpu' ? 'shared on GPU' : 'plain copy');
});

const tick = () => set('clock', new Date().toLocaleTimeString('en-GB'));
tick(); setInterval(tick, 1000);
const live = document.getElementById('live');
setInterval(() => live.setAttribute('value', 50 + 50 * Math.sin(Date.now() / 700)), 50);
