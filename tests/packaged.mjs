// Checks the player's download without Alien: Isolation: the stand-in game loads it the way the real one does, the plugin starts DryDock.exe,
// and DryDock.exe closes after the game. Usage: node packaged.mjs <build/release/game> <empty output folder> [4k] [seconds=12]
// seconds: how long DryDock.exe has until its page must be there; 6 is enough unless the computer is busy, for example with another game.
import { spawn, execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const [stage, out] = process.argv.slice(2, 4).map((p) => path.resolve(p));
const root = path.resolve(import.meta.dirname, '..');
const game = path.join(out, 'game folder'), data = path.join(out, 'data');
cpSync(stage, game, { recursive: true }); mkdirSync(data, { recursive: true });
cpSync(path.join(root, 'plugin', 'build', 'standin.exe'), path.join(game, 'standin.exe'));
writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ open: { telemetry: true }, on: { mine: 'node' } }));
const mine = path.join(data, 'apps', 'mine'); mkdirSync(mine, { recursive: true }); // a player's own mod
writeFileSync(path.join(mine, 'drydock-app.json'), JSON.stringify({ id: 'mine', name: 'Mine', main: 'mod.mjs' })); writeFileSync(path.join(mine, 'mod.mjs'), "import { mod } from 'drydock'; console.log(`${mod.id} runs`);");
// A settings file, and a change the Alien app made to it the last time: the download has to find its game and write it.
const bml = createRequire(import.meta.url)('../host/bml.js'), el = (name, kids, text = null) => ({ name, attrs: {}, text, end: '\r\n', kids }), settings = path.join(game, 'DATA', 'TEST.BML');
mkdirSync(path.dirname(settings), { recursive: true }); writeFileSync(path.join(game, 'AI.exe'), ''); writeFileSync(settings, bml.write(el('?xml', [el('a', [el('b', [], '1')])])));
const store = path.join(data, 'game-files', createHash('sha1').update(game.toLowerCase()).digest('hex').slice(0, 8)); mkdirSync(store, { recursive: true });
writeFileSync(path.join(store, 'changes.json'), JSON.stringify({ alien: { 'TEST.BML': { 'a/b': '2' } } }));
const env = { ...process.env, DRYDOCK_PIPE: `\\\\.\\pipe\\drydock-packaged-${process.pid}`, DRYDOCK_DATA: data }; delete env.ELECTRON_RUN_AS_NODE;
const seconds = process.argv.find((a) => /^seconds=\d+$/.test(a))?.slice(8) ?? '6';
let bad = 0;
const check = (what, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); bad += !ok; };
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '');
const run = spawn(path.join(game, 'standin.exe'), [path.join(game, 'scripts', 'DryDock.asi'), out, seconds, ...process.argv.slice(4).filter((a) => !a.startsWith('seconds=')), 'loader'], { env, cwd: game, stdio: ['ignore', 'pipe', 'inherit'] });
const limit = setTimeout(() => { console.log('FAIL took too long'); run.kill(); }, 45_000);
run.stdout.on('data', (d) => process.stdout.write(d));
run.on('exit', async (code) => {
  clearTimeout(limit); check('the stand-in game is content', code === 0);
  const plugin = read(path.join(game, 'scripts', 'DryDock', 'drydock.log'));
  check('the plugin started the tray app', plugin.includes('host: started') && /link: host .* connected/.test(plugin));
  const left = () => execFileSync('powershell.exe', ['-NoProfile', '-Command', `@(Get-CimInstance Win32_Process -Filter "name='DryDock.exe'" | Where-Object { $_.ExecutablePath -like '${game.replaceAll("'", "''")}*' }).Count`], { encoding: 'utf8' }).trim();
  for (let i = 0; i < 8 && left() !== '0'; i++) await new Promise((r) => setTimeout(r, 1000));
  check('the tray app closed after the game', left() === '0');
  const host = read(path.join(data, 'host.log'));
  check('the apps and themes came along', /14 apps, 4 themes/.test(host)); check('nothing was reported', !/error|warning|problem|stopped/i.test(host));
  check('it finds its game and changes a settings file', /<b>2</.test(bml.xml(bml.read(readFileSync(settings)))));
  check('a player\'s Node mod runs', read(path.join(data, 'mods.log')).includes('[mine] mine runs')); check('the log says that the game closed', plugin.trim().endsWith('the game closed'));
  console.log(`--- plugin\n${plugin.trim()}\n--- host\n${host.trim()}`);
  process.exitCode = bad ? 1 : 0;
});
