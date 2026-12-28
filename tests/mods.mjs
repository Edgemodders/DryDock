// Node mods, notices, hot reload and the Mod Manager, with a made-up game at the other end of the pipe. Needs no graphics card.
// Usage: node mods.mjs <empty output folder> [theme=<id>]. Saves the newest picture of each window as <title>.bgra in "pictures".
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { madeUpGame } from './made-up-game.mjs';
const root = path.resolve(import.meta.dirname, '..'), out = path.resolve(process.argv[2]), theme = process.argv.find((a) => a.startsWith('theme='))?.slice(6);
const electron = createRequire(path.join(root, 'host', 'package.json'))('electron');
const data = path.join(out, 'data'), mine = path.join(data, 'apps'), pipe = `\\\\.\\pipe\\drydock-mods-${process.pid}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const put = (id, files, more = {}) => { mkdirSync(path.join(mine, id), { recursive: true }); for (const [f, text] of Object.entries(files)) writeFileSync(path.join(mine, id, f), text); writeFileSync(path.join(mine, id, 'drydock-app.json'), JSON.stringify({ id, name: `The ${id}`, ...more })); };
let bad = 0; const check = (what, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); bad += !ok; };
const read = (f) => (existsSync(path.join(data, f)) ? readFileSync(path.join(data, f), 'utf8') : '');
const soon = async (what, fn, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (fn()) return check(what, true); check(what, false); };

mkdirSync(mine, { recursive: true });
cpSync(path.join(root, 'examples', 'low-health'), path.join(mine, 'low-health'), { recursive: true });
put('crasher', { 'mod.mjs': "import { game } from 'drydock';\ngame.on('update', () => { null.boom(); });\n" }, { main: 'mod.mjs' });
put('typo', { 'mod.mjs': "const a = ;\n" }, { main: 'mod.mjs' });
put('hang', { 'mod.mjs': "console.log('before the loop, process ' + process.pid); for (;;) {}\n" }, { main: 'mod.mjs' });
put('noisy', { 'mod.mjs': "for (let i = 0; i < 5000; i++) console.log('line', i);\nsetInterval(() => {}, 1000);" }, { main: 'mod.mjs' });
put('untrusted', { 'mod.mjs': "console.log('I must not run');" }, { main: 'mod.mjs' });
put('talker', { 'mod.mjs': "import { page, mod } from 'drydock';\nimport { writeFileSync } from 'node:fs';\nawait new Promise((r) => setTimeout(r, 3000)); // slower than its page, which must not matter\npage.on((m) => { console.log('page said', m.hello); page.send({ answer: m.hello * 2 }); });\nwriteFileSync(mod.data + '/saved.txt', 'kept');\nconsole.log('first version');",
  'index.html': `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' drydock://ui; style-src 'unsafe-inline' drydock://theme"><script src="drydock://ui/drydock-ui.js"></script><script>drydock.on((m) => { if (m.event === 'mod') console.log('mod said ' + m.data.answer); }); drydock.apps.list().catch((e) => console.log('refused: ' + e.message)); drydock.send({ hello: 21 });</script>` },
{ main: 'mod.mjs', window: { page: 'index.html', width: 300, height: 100, anchor: 'top', y: 500, hud: true } });
mkdirSync(path.join(mine, 'broken')); writeFileSync(path.join(mine, 'broken', 'drydock-app.json'), '{ "id": "broken", }');
const on = Object.fromEntries(['low-health', 'crasher', 'typo', 'hang', 'noisy', 'talker'].map((id) => [id, 'node']));
writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ...(theme && { theme }), on, places: { launcher: { x: 1393, y: 505 } }, open: { manager: true, status: false } }));

const game = madeUpGame(pipe, out), { sized, save, click } = game;

const env = { ...process.env, DRYDOCK_PIPE: pipe, DRYDOCK_DATA: data, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' }; // its warnings are for developers, and never in the download
delete env.ELECTRON_RUN_AS_NODE;
const host = spawn(electron, [path.join(root, 'host'), '--plain'], { env, stdio: 'pipe' });
const limit = setTimeout(() => { console.log('FAIL took too long'); host.kill(); process.exit(1); }, 58_000);
const log = () => read('mods.log'), hostLog = () => read('host.log');

await soon('a mod runs and its page and it can talk', () => log().includes('[talker] page said 21') && hostLog().includes('mod said 42'), 15_000);
check('a mod can save in a folder of its own', readFileSync(path.join(data, 'data', 'talker', 'saved.txt'), 'utf8') === 'kept');
check('a page that did not come with DryDock cannot manage apps', hostLog().includes('refused:'));
check('the launcher button is in the lower left, also when an old version kept another place', [...game.windows.values()].some((w) => w.height === 44 && w.anchor === 'bottom-left' && w.x === 16 && w.y === 16));
check('a HUD is placed as one', sized(300, 100)?.hud === true && sized(300, 100)?.pinned === true && sized(300, 100)?.anchor === 'top');
await soon('a crash is caught, with its place in the file', () => /\[crasher\] error: Crashed: TypeError: .*boom/.test(log()) && log().includes('mod.mjs:2:'));
await soon('a typing mistake is named, with its line', () => /\[typo\] error: Crashed: SyntaxError/.test(log()) && log().includes('mod.mjs:1'));
check('a mod that prints too much is held back', log().includes('[noisy] warning: More than 100 lines') && !log().includes('line 500'));
check('a Node mod that was not switched on does not run', !log().includes('must not run'));
check('a broken drydock-app.json is reported', hostLog().includes('app broken:'));
check('no notice while health is fine', !sized(520, 400));
game.health = 20;
await soon('the example warns at low health', () => log().includes('[low-health] Health is 20 of 100') && sized(520, 400));
await wait(900); save('notice', sized(520, 400));
await soon('the notice goes away by itself', () => !sized(520, 400), 9000);

writeFileSync(path.join(mine, 'talker', 'mod.mjs'), "console.log('second version'); setInterval(() => {}, 1000);");
await soon('a saved file restarts its mod', () => log().includes('[talker] second version'));
put('late', { 'index.html': `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>late</title><body style="background:#345">hi` }, { open: true, window: { page: 'index.html', width: 222, height: 111 } });
await soon('a new app is noticed and opens', () => sized(222, 111));
rmSync(path.join(mine, 'late'), { recursive: true });
await soon('a removed app closes', () => !sized(222, 111));
await soon('a mod that hangs is named, and the rest goes on', () => log().includes('[hang] error: It does not answer'), 20_000);

const manager = sized(820, 640); check('the Mod Manager is open', !!manager);
await wait(500); save('manager', manager);
if (manager) { // the first of "Yours" is picked: The crasher. Its first button turns it off
  const before = JSON.parse(read('settings.json')).on.crasher; await click(manager, 345, Number(process.env.OFF_Y ?? 222));
  await soon('a mod can be turned off in the Mod Manager', () => before === 'node' && JSON.parse(read('settings.json')).on.crasher === false); await wait(500); save('manager-off', manager);
}
if (manager) { // rolled up it is only its title bar, in the same place; the host remembers it
  const { window: id, y } = manager, now = () => game.windows.get(id), rolled = () => JSON.parse(read('settings.json')).rolled?.manager;
  await game.twice(manager, 300, 18); await soon('a double-click on a title bar rolls the window up', () => rolled() === true && now().height === 38 && now().width === 820);
  await wait(300); save('manager-rolled', now()); check('its title bar stays where it was', now().y === (now().anchor === 'center' ? y - (640 - 38) / 2 : y));
  await game.twice(now(), 763, 18); check('a double-click on a button there does not', now() === undefined || now().height === 38);
  if (now()) { await game.twice(now(), 300, 18); await soon('and the next one rolls it down', () => rolled() === false && now().height === 640 && now().y === y); }
}
{ // the no-save switch, in the launcher
  const launcher = () => [...game.windows.values()].find((w) => w.anchor === 'bottom-left' && w.x === 16 && w.width !== 820);
  await click(launcher(), 100, 22); await soon('the launcher opens', () => launcher().height === 720); await wait(500); save('launcher', launcher());
  const y = Number(process.env.HOLD_Y ?? 505);
  await click(launcher(), 220, y); await soon('the launcher can stop the game from saving', () => game.saves.wanted); await wait(400); save('launcher-held', launcher());
  game.send({ event: 'saves', saves: Object.assign(game.saves, { kept: 1, last: 'checkpoint' }) }); await soon('a save that was kept back is told', () => sized(520, 400)); await wait(400); save('not-saved', sized(520, 400)); save('launcher-kept', launcher());
  await click(launcher(), 100, 698); await soon('closed, the button says that nothing is saved', () => launcher().height === 44 && launcher().width === 250); await wait(400); save('button-held', launcher());
  await click(launcher(), 100, 22); await soon('and it opens again', () => launcher().height === 720); await wait(300);
  await click(launcher(), 220, y); await wait(400); check('saving again asks once more', game.saves.wanted); save('launcher-sure', launcher());
  await click(launcher(), 220, y); await soon('and then the game saves again', () => !game.saves.wanted);
}
check('no page and nothing in the host reported a problem', !/\] (error|warning):|page stopped|TypeError|Uncaught/.test(hostLog()));
if (bad) console.log(`--- host\n${hostLog()}\n--- mods\n${log().split('\n').filter((l) => !l.includes('[noisy]')).slice(-40).join('\n')}`);
host.kill(); await wait(4500); // by force, as if it had crashed: the hung mod must not stay behind
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } }, pid = Number(/before the loop, process (\d+)/.exec(log())?.[1]);
check('no mod outlives DryDock', pid > 0 && !alive(pid)); clearTimeout(limit);
console.log(bad ? 'FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
