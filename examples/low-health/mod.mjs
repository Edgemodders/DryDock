import { game, notify } from 'drydock';

const LIMIT = 0.3;
let warned = false;

game.on('update', (g) => {
  if (!g?.player) return; // no level is running
  const share = g.player.health / g.player.healthMax;
  if (share < LIMIT && !warned) {
    warned = true;
    console.log(`Health is ${g.player.health} of ${g.player.healthMax}`);
    notify(`Health is down to ${Math.round(share * 100)}%`, { title: 'Medical', tone: 'danger' });
  }
  if (share > LIMIT + 0.1) warned = false;
});
