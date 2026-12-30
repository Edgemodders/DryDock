// The apps that change the game's files, on a copy of the real ones: every address they use, putting everything back, and the windows themselves.
// Usage: node apps.mjs <the game's folder> <empty output folder> [theme=<id>]. Only reads in the game's folder. Not on GitHub: the files are the game's.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { createRequire } from 'node:module';
import { madeUpGame } from './made-up-game.mjs';
const root = path.resolve(import.meta.dirname, '..'), [from, out] = process.argv.slice(2, 4).map((p) => path.resolve(p)), theme = process.argv.find((a) => a.startsWith('theme='))?.slice(6);
const need = createRequire(path.join(root, 'host', 'package.json')), electron = need('electron'), bml = need('./bml'), loot = need('./loot');
const folder = path.join(out, 'game'), data = path.join(out, 'data'), pipe = `\\\\.\\pipe\\drydock-apps-${process.pid}`, LEVELS = ['TECH_HUB', 'HAB_AIRPORT'], DLC = path.join('PRODUCTION', 'DLC');
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), read = (f) => { try { return readFileSync(path.join(data, f), 'utf8'); } catch { return ''; } }; // not there yet, or being written
let bad = 0; const check = (what, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); bad += !ok; };
const soon = async (what, fn, ms = 10_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (await fn()) return check(what, true); check(what, false); };

for (const f of readdirSync(path.join(from, 'DATA'), { recursive: true })) if (/\.BML$/i.test(f) || (f.toUpperCase().includes(DLC) && /COMMANDS\.PAK$/i.test(f)) || LEVELS.some((l) => f.toUpperCase().endsWith(path.join('PRODUCTION', l, 'WORLD', 'COMMANDS.PAK')))) { const to = path.join(folder, 'DATA', f); mkdirSync(path.dirname(to), { recursive: true }); copyFileSync(path.join(from, 'DATA', f), to); }
writeFileSync(path.join(folder, 'AI.exe'), ''); mkdirSync(data, { recursive: true });
const hashes = () => Object.fromEntries(readdirSync(path.join(folder, 'DATA'), { recursive: true }).filter((f) => /\.(BML|PAK)$/i.test(f)).map((f) => [f, createHash('sha1').update(readFileSync(path.join(folder, 'DATA', f))).digest('hex')]));
const xml = (f) => bml.xml(bml.read(readFileSync(path.join(folder, 'DATA', f)))), before = hashes(), changed = () => { const now = hashes(); return Object.keys(before).filter((f) => now[f] !== before[f]); };
const SIZES = { alien: [980, 780], weapons: [880, 720], resources: [880, 760], ammo: [780, 700], challenges: [860, 740] };
writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ...(theme && { theme }), open: { ...Object.fromEntries(Object.keys(SIZES).map((id) => [id, true])), manager: true, status: false } }));

const game = madeUpGame(pipe, out);
const env = { ...process.env, DRYDOCK_PIPE: pipe, DRYDOCK_DATA: data, DRYDOCK_GAME: folder, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' }; delete env.ELECTRON_RUN_AS_NODE;
const host = spawn(electron, ['--remote-debugging-port=0', path.join(root, 'host'), '--plain'], { env, stdio: 'pipe' });
const limit = setTimeout(() => { console.log(`FAIL took too long\n${read('host.log')}`); host.kill(); process.exit(1); }, 58_000);

const problems = [];
async function open(id) { // that page, to look into it and to press its buttons
  let target; await soon(`${id} opens`, async () => { const port = read('DevToolsActivePort').split('\n')[0]; target = port && (await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => [])).find((t) => t.url.startsWith(`drydock://${id}.app`)); return !!target; }, 20_000);
  const ws = new WebSocket(target.webSocketDebuggerUrl), answers = new Map(); let n = 0; await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = ({ data: d }) => { const m = JSON.parse(d); if (m.result?.exceptionDetails) problems.push(`${id}: ${m.result.exceptionDetails.exception?.description}`); answers.get(m.id)?.(m.result?.result?.value); };
  const js = (expression) => new Promise((r) => { answers.set(++n, r); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } })); });
  const foot = () => js("document.querySelector('.foot span')?.textContent ?? ''");
  return { js, foot, window: () => game.sized(...(SIZES[id] ?? [820, 640])),
    page: async (name) => { await js(`[...document.querySelectorAll('nav button')].find((b) => b.firstChild.textContent === ${JSON.stringify(name)}).click()`); for (let i = 0; i < 50 && (await js("document.querySelector('nav [aria-current=true]')?.firstChild.textContent")) !== name; i++) await wait(50); await wait(150); },
    press: (text) => js(`[...document.querySelectorAll('dd-button')].find((b) => b.textContent === ${JSON.stringify(text)}).click()`),
    row: (label, what) => js(`(() => { const r = [...document.querySelectorAll('.row')].find((r) => r.querySelector('.name').textContent === ${JSON.stringify(label)}); ${what} })()`) };
}

const [alien, ammo, weapons, resources, challenges, manager] = [await open('alien'), await open('ammo'), await open('weapons'), await open('resources'), await open('challenges'), await open('manager')];
await soon('the Alien app read the files', async () => /as the game came/.test(await alien.foot()) && await alien.js("document.querySelectorAll('.row').length > 10"));
game.save('alien-hunt', alien.window());
for (const [id, p] of Object.entries({ alien, ammo, weapons, resources, challenges })) { // every page of every app: no value may be missing
  const names = await p.js("[...document.querySelectorAll('nav button')].map((b) => b.firstChild.textContent)"), missing = [];
  for (const name of names.length ? names : ['']) { if (name) await p.page(name); const k = await p.js("document.querySelectorAll('.row .none').length"), rows = await p.js("document.querySelectorAll('.row, .step').length"); if (k || !rows) missing.push(`${name}: ${k} of ${rows}`); if (id === 'alien' || name === names[0]) game.save(`${id}-${name.toLowerCase().replaceAll(' ', '-') || 'page'}`, p.window()); }
  check(`${id}: every setting is in the game's files${missing.length ? ` (${missing.join('; ')})` : ''}`, !missing.length);
}

await alien.page('The hunt'); await alien.press('Relentless');
await soon('a preset changes all setups', () => /<max_menaces>20</.test(xml('ALIENCONFIGS/INTENSE.BML')) && /<max_menaces>12</.test(xml('ALIENCONFIGS/MILD.BML')) && /<role_timeout_min>11.25</.test(xml('ALIENCONFIGS/DEFAULT.BML'))); game.save('alien-relentless', alien.window());
await alien.page('Habits'); await alien.row('Sets traps in vents', "r.querySelector('.switch').click()");
await soon('a habit can be turned off', () => !/WILL_KILLTRAP/.test(xml('BINARY_BEHAVIOR/_DIRECTORY_CONTENTS.BML')) && /WILL_AMBUSH/.test(xml('BINARY_BEHAVIOR/_DIRECTORY_CONTENTS.BML'))); game.save('alien-habits-off', alien.window());
await alien.page('Behaviour trees'); await alien.js("[...document.querySelectorAll('.step')].find((s) => s.textContent.includes('Wait for a time')).click()"); await alien.js("(() => { const i = [...document.querySelectorAll('.about input')].at(-1); i.value = '7'; i.onchange(); })()");
await soon('a number in a tree can be changed', () => / Time="7"/.test(xml('BINARY_BEHAVIOR/_DIRECTORY_CONTENTS.BML'))); game.save('alien-tree', alien.window()); await alien.js("document.querySelector('.about dd-select').open()"); await wait(300); game.save('alien-tree-list', alien.window()); await alien.js("document.querySelector('.about dd-select').close()");
await ammo.row('Revolver', "r.querySelector('.switch').click()");
await soon('ammo can be endless', () => /<projectile_units_consumed_per_shot>0</.test(xml('WEAPON_INFO/AMMO/PISTOL_NORMAL.BML')) && /<projectile_units_consumed_per_shot>1</.test(xml('WEAPON_INFO/AMMO/SHOTGUN_NORMAL.BML'))); game.save('ammo-endless', ammo.window());
await weapons.page('Shotgun'); await weapons.row('To androids', "const i = r.querySelector('.num input'); i.value = '2'; i.onchange();");
await soon('damage can be changed', () => /range="10" vs_NPC="179" vsPlayer="100" vsAndroid="572" vsAndroidHeavy="358"/.test(xml('WEAPON_INFO/AMMO/SHOTGUN_NORMAL.BML'))); game.save('weapons-shotgun', weapons.window());
const scrap = () => { const l = new loot.Level(readFileSync(path.join(folder, 'DATA', 'ENV', 'PRODUCTION', LEVELS[0], 'WORLD', 'COMMANDS.PAK'))); return loot.read(l).counts.filter((c) => c.item === 'scrap').reduce((n, c) => n + c.value, 0); }, few = scrap();
await resources.page('How often'); await resources.press('Plenty'); await soon(`levels can hide twice as much (scrap: ${few})`, () => few > 0 && scrap() === few * 2); game.save('resources-plenty', resources.window());

const scores = need('./challenges'), survivor = (map) => { const x = scores.read(readFileSync(path.join(folder, 'DATA', 'ENV', 'PRODUCTION', 'DLC', map, 'WORLD', 'COMMANDS.PAK')), map, true); return `${x.tick.value} ${x.objectives.map((o) => `${o.score.value}/${o.decay.value}`).join(' ')}`.trim(); };
const CLOCKS = readdirSync(path.join(folder, 'DATA', 'ENV', 'PRODUCTION', 'DLC')).filter((m) => scores.mapOf(`DLC/${m}`)), clocks = Object.fromEntries(CLOCKS.map((m) => [m, survivor(m)]));
check(`all twelve challenges can be read (${CLOCKS.length})`, CLOCKS.length === 12); await challenges.page('One challenge');
{ const maps = await challenges.js("[...document.querySelector('.pick dd-select').options].map((o) => o.value)"), none = []; let slowest = 0;
  for (const m of maps) { await challenges.js(`(() => { const s = document.querySelector('.pick dd-select'); s.value = '${m}'; s.onchange(); })()`); const want = clocks[m].split(' ').slice(1).map((x) => x.split('/')[0]).join(' '), began = Date.now(); let got;
    do { await wait(30); got = await challenges.js("[...document.querySelectorAll('.row .num input')].map((i) => i.value).filter((_, i) => i % 2 === 0).join(' ')"); } while (got !== want && Date.now() - began < 2000); // while the files are written, the answer takes a moment
    slowest = Math.max(slowest, Date.now() - began); if (got !== want) none.push(`${m}: ${got}`); }
  check(`the window shows the scores of every challenge (${maps.length}, the slowest after ${slowest} ms)${none.join('; ')}`, maps.length === 10 && !none.length); }
{ // the list of maps, with the mouse, as in the game
  const box = () => challenges.js("(() => { const r = document.querySelector('.pick dd-select').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()"), list = () => challenges.js("(() => { const l = document.querySelector('.dd-list'), r = l?.getBoundingClientRect(); return l && { rows: l.children.length, inside: r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }; })()");
  await game.click(challenges.window(), ...await box()); await soon('the list of maps opens inside the window', async () => { const l = await list(); return l?.rows === 10 && l.inside; }); await wait(300); game.save('challenges-list', challenges.window());
  const row = await challenges.js("(() => { const r = document.querySelector('.dd-list').children[3].getBoundingClientRect(); return [r.x + 40, r.y + r.height / 2]; })()"); await game.click(challenges.window(), ...row);
  await soon('and a map can be picked from it', async () => !await list() && await challenges.js("document.querySelector('.pick dd-select').selectedIndex") === 3); }
await challenges.page('All challenges'); await challenges.press('More time');
await soon('every challenge can have twice the time', () => CLOCKS.every((m) => survivor(m) === clocks[m].replace(/^0\.1/, '0.2'))); game.save('challenges-more-time', challenges.window());
check('the plugin is told to keep scores off the leaderboards', game.scores === 1);
await challenges.page('One challenge'); await challenges.js("(() => { const s = document.querySelector('.pick dd-select'); s.value = 'CHALLENGEMAP9'; s.onchange(); })()"); await wait(200);
await challenges.js("(() => { const i = [...document.querySelectorAll('.row .num input')]; i[0].value = '23456'; i[0].onchange(); })()"); await wait(300);
await challenges.js("(() => { const i = [...document.querySelectorAll('.row .num input')]; i[1].value = '25'; i[1].onchange(); })()");
await soon('one objective can have a score and a time of its own', () => { const [tick, ...o] = survivor('CHALLENGEMAP9').split(' '), t = o.map((x) => { const [s, d] = x.split('/'); return s / d * tick / 60; }); return o[0].startsWith('23456/') && o[1].startsWith('10000/') && Math.abs(t[0] / 25 - 1) < 0.03 && Math.abs(t[1] / 16.67 - 1) < 0.03 && Math.abs(t[2] / 18.89 - 1) < 0.03; }); await wait(300); game.save('challenges-one', challenges.window());
await challenges.page('All challenges'); await challenges.press('No countdown'); await soon('the countdown can be stopped', () => CLOCKS.filter((m) => /^CHAL/.test(m)).every((m) => survivor(m).split(' ').slice(1).every((x) => x.endsWith('/0'))) && survivor('SALVAGEMODE1') === '0.1');

await manager.js("document.querySelectorAll('button')"); await wait(300); game.save('manager', manager.window());
await manager.js("drydock.apps.setOn('ammo', false)"); await soon('a mod that is turned off leaves the files', () => /<projectile_units_consumed_per_shot>1</.test(xml('WEAPON_INFO/AMMO/PISTOL_NORMAL.BML')));
await manager.js("drydock.apps.setOn('ammo', true)"); await soon('and is back when it is on again', () => /<projectile_units_consumed_per_shot>0</.test(xml('WEAPON_INFO/AMMO/PISTOL_NORMAL.BML')));
for (const id of Object.keys(SIZES)) await manager.js(`drydock.apps.originals('${id}')`);
await soon('all originals come back, byte for byte', () => !changed().length); if (bad) console.log(changed().slice(0, 10));
check('no page and nothing in the host reported a problem', !problems.length && !/\] (error|warning):|page stopped|TypeError|Uncaught|Game files: (?!wrote)/.test(read('host.log')));
if (bad) console.log(`--- host\n${read('host.log')}\n--- pages\n${problems.join('\n')}`);
clearTimeout(limit); host.kill(); console.log(bad ? 'FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
