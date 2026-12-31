'use strict';
// The page "Crawling": the Alien goes down by itself at times.
const AWARE = { 0: 'Blind and deaf', 25: 'A quarter', 50: 'Half', 75: 'Most of it', 100: 'As always' };
const Crawling = Live('crawling', 'crawling', ({ set, onOff, slider, choice, panel, readout }) => [
  'When it has noticed something and slows down, it may go down on all fours and creep on without a sound. This works at once, also in a game you are playing. It keeps working with this window closed.',
  panel('Crawling',
    onOff('crawls', 'Crawling', 'It stands up to attack, and in a vent it does as always', 'enabled'),
    slider('How often', 'The chance each time it slows down. After each one it waits 20 seconds', 'chance', { min: 0, max: 100, step: 5, unit: '%' }),
    slider('How long', 'Then it stands up again', 'seconds', { min: 5, max: 60, step: 5, unit: 's' }),
    choice('aware', 'Awareness while crawling', 'How well it sees and hears you while it is down. It always feels a hit, fire, and you bumping into it', 'aware', { ...AWARE, ...(!AWARE[set.aware] && { [set.aware]: `${set.aware}%` }) })),
  panel('In this game', readout('crawl-now', 'Now'), readout('crawl-count', 'Went down')),
], ({ set, alien, say }) => {
  const h = alien?.here;
  say('crawl-now', !alien ? 'no game' : alien.problem ? '-' : !h ? 'no Alien here' : h.ours ? `crawls${alien.left > 0 ? `, ${Math.ceil(alien.left)} s` : ''}` : !set.enabled ? 'off' : h.vent || h.backstage ? 'in the vents' : h.aware ? 'has noticed something' : 'has noticed nothing', h?.ours ? 'ok' : '');
  say('crawl-count', alien ? `${alien.downs ?? 0} of ${(alien.downs ?? 0) + (alien.stays ?? 0)} times` : '-');
});
