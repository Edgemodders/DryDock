'use strict';
// The page "Crawling": the Alien goes down by itself at times. Not a change to the game's files: the plugin does it while the game runs (plugin/src/alien.cpp).
const Crawling = (() => {
  const AWARE = { 0: 'Blind and deaf', 25: 'A quarter', 50: 'Half', 75: 'Most of it', 100: 'As always' };
  let set = null, alien = null, box = null, el = null;
  const put = (o) => drydock.apps.crawling(o);

  function slider(label, help, name, { min, max, step, unit }) {
    const input = el('input', { type: 'range', min, max, step, value: set[name] }), text = el('span'), line = el('div', {}, input); // not the class "slide": that marks the original, and these have none
    const show = () => { text.textContent = `${input.value} ${unit}`; input.style.setProperty('--at', `${(input.value - min) / (max - min) * 100}%`); }; show();
    input.setAttribute('aria-label', label); input.oninput = show; input.onchange = () => put({ [name]: Number(input.value) });
    return row(label, help, line, el('div', { className: 'num' }, text));
  }
  const row = (label, help, ...controls) => el('div', { className: 'row' }, el('div', {}, el('div', { className: 'name', textContent: label }), el('small', { textContent: help })), ...controls);
  const panel = (label, ...rows) => { const p = el('dd-panel', {}, ...rows); p.setAttribute('label', label); return p; };
  const readout = (id, label) => { const r = el('dd-readout', { id }); r.setAttribute('label', label); return r; };

  function draw(to, tools) {
    el = tools.el; box = el('div', { id: 'crawling' }); box.style.cssText = 'display: flex; flex-direction: column; gap: 12px;'; to.append(box); fill();
  }
  function fill() {
    if (!box?.isConnected || !set) return;
    const on = el('dd-button', { className: 'switch', id: 'crawls', textContent: set.enabled ? 'On' : 'Off', onclick: () => put({ enabled: !set.enabled }) }); on.toggleAttribute('active', set.enabled);
    const aware = el('dd-select', { id: 'aware', onchange: () => put({ aware: Number(aware.value) }) }, ...Object.entries({ ...AWARE, ...(!AWARE[set.aware] && { [set.aware]: `${set.aware}%` }) }).map(([value, textContent]) => el('option', { value, textContent, selected: Number(value) === set.aware })));
    aware.setAttribute('aria-label', 'Awareness while crawling');
    box.replaceChildren(
      el('p', { className: 'dim', textContent: 'When it has noticed something and slows down, it may go down on all fours and creep on without a sound. This works at once, also in a game you are playing. It keeps working with this window closed.' }),
      el('p', { id: 'crawl-problem', hidden: true }),
      panel('Crawling', row('Crawling', 'It stands up to attack, and in a vent it does as always', on),
        slider('How often', 'The chance each time it slows down. After each one it waits 20 seconds', 'chance', { min: 0, max: 100, step: 5, unit: '%' }),
        slider('How long', 'Then it stands up again', 'seconds', { min: 5, max: 60, step: 5, unit: 's' }),
        row('Awareness while crawling', 'How well it sees and hears you while it is down. It always feels a hit, fire, and you bumping into it', aware)),
      panel('In this game', readout('crawl-now', 'Now'), readout('crawl-count', 'Went down')));
    now();
  }
  function now() {
    if (!box?.isConnected || !set) return;
    const say = (id, value, tone = '') => { const r = box.querySelector(`#${id}`); r.setAttribute('value', value); r.setAttribute('tone', tone); }, h = alien?.here, problem = alien?.problem, p = box.querySelector('#crawl-problem');
    p.hidden = !problem; p.textContent = problem ? `It cannot work here: ${problem}` : ''; p.style.color = 'var(--dd-warn)';
    say('crawl-now', !alien ? 'no game' : problem ? '-' : !h ? 'no Alien here' : h.ours ? `crawls${alien.left > 0 ? `, ${Math.ceil(alien.left)} s` : ''}` : !set.enabled ? 'off' : h.vent || h.backstage ? 'in the vents' : h.aware ? 'has noticed something' : 'has noticed nothing', h?.ours ? 'ok' : '');
    say('crawl-count', alien ? `${alien.downs ?? 0} of ${(alien.downs ?? 0) + (alien.stays ?? 0)} times` : '-');
  }
  drydock.on((m) => { if (m.event === 'crawling') { set = m.set; fill(); } else if (m.event === 'alien') { alien = m.alien; now(); } });
  return { draw };
})();
