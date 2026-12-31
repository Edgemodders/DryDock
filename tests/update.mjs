// The player's download updates itself: the real DryDock.exe in a made-up game's folder, a stand-in for GitHub on this PC, and a made-up game at the other
// end of the pipe. Needs no graphics card and no internet. Usage: node update.mjs <build/release/game> <empty output folder> [theme=<id>]
// Saves pictures of the launcher in "pictures".
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, cpSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { madeUpGame } from './made-up-game.mjs';
const [stage, out] = process.argv.slice(2, 4).map((p) => path.resolve(p)), theme = process.argv.find((a) => a.startsWith('theme='))?.slice(6), root = path.resolve(import.meta.dirname, '..');
const { makeList } = createRequire(import.meta.url)('../host/install.js'), NEW = '99.0.0', HOME = 'scripts/DryDock';
const folder = path.join(out, 'game folder'), next = path.join(out, 'next'), data = path.join(out, 'data'), zip = path.join(out, `DryDock-${NEW}.zip`), pipe = `\\\\.\\pipe\\drydock-update-${process.pid}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), read = (...f) => { try { return readFileSync(path.join(...f), 'utf8'); } catch { return ''; } }, sum = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
let bad = 0; const check = (what, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); bad += !ok; };
const soon = async (what, fn, ms = 15_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (await fn()) return check(what, true); check(what, false); };

// The installed one, with what a player may have there; and a "new" one, which is the same but for its number and one file more.
mkdirSync(data, { recursive: true }); cpSync(stage, folder, { recursive: true }); cpSync(stage, next, { recursive: true });
writeFileSync(path.join(folder, 'AI.exe'), 'not the game'); writeFileSync(path.join(folder, HOME, 'drydock.ini'), '[Overlay]\r\n'); writeFileSync(path.join(folder, 'winmm.dll'), 'another loader'); writeFileSync(path.join(folder, HOME, 'host', 'left over.txt'), 'x');
const about = path.join(next, HOME, 'host', 'resources', 'app', 'package.json'); writeFileSync(about, JSON.stringify({ ...JSON.parse(readFileSync(about, 'utf8')), version: NEW })); writeFileSync(path.join(next, HOME, 'host', 'new.txt'), 'new');
appendFileSync(path.join(next, 'scripts', 'DryDock.asi'), 'new'); makeList(next, NEW);
execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-c', '-f', zip, '--options', 'zip:compression=store', ...readdirSync(next)], { cwd: next });
const before = sum(path.join(folder, 'scripts', 'DryDock.asi')), after = sum(path.join(next, 'scripts', 'DryDock.asi')), asi = path.join(folder, 'scripts', 'DryDock.asi');

const hub = { digest: 'f'.repeat(64), slow: true, asked: [] };
const server = http.createServer(async (req, res) => {
  hub.asked.push({ url: req.url, agent: req.headers['user-agent'], cookie: req.headers.cookie });
  if (req.url === '/latest') { res.end(JSON.stringify({ tag_name: `v${NEW}`, draft: false, prerelease: false, assets: [{ name: `DryDock-${NEW}.zip`, size: statSync(zip).size, digest: `sha256:${hub.digest}`, browser_download_url: `${site}releases/download/v${NEW}/DryDock-${NEW}.zip` }] })); return; }
  if (!req.url.startsWith('/releases/download/')) { res.writeHead(302, { location: 'x' }).end(); return; }
  res.on('error', () => {}); let n = 0; const gone = new Promise((r) => res.once('close', r));
  for await (const piece of createReadStream(zip, { highWaterMark: 1 << 20 })) { if (res.destroyed) return; if (hub.slow && ++n > 40) await wait(100); if (!res.write(piece)) await Promise.race([new Promise((r) => res.once('drain', r)), gone]); }
  res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = `http://127.0.0.1:${server.address().port}/`;

const env = { ...process.env, DRYDOCK_PIPE: pipe, DRYDOCK_DATA: data, DRYDOCK_RELEASES: site }; delete env.ELECTRON_RUN_AS_NODE;
const exe = path.join(folder, HOME, 'host', 'DryDock.exe'), settings = () => JSON.parse(read(data, 'settings.json') || '{}');
writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ...(theme && { theme }), open: { launcher: true, status: false } }));
const mine = () => execFileSync('powershell.exe', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "name='DryDock.exe'" | Where-Object { $_.ExecutablePath -like '${out.replaceAll("'", "''")}*' } | ForEach-Object { $_.ProcessId }`], { encoding: 'utf8' }).split(/\s+/).filter(Boolean).map(Number);
const stop = () => { for (const p of mine()) try { process.kill(p); } catch { /* gone */ } };
const limit = setTimeout(() => { console.log(`FAIL took too long\n${read(data, 'host.log')}\n${read(data, 'update.log')}`); stop(); process.exit(1); }, 240_000);
const page = async (id) => { const port = read(data, 'DevToolsActivePort').split('\n')[0]; return port && (await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => [])).find((t) => t.url.startsWith(`drydock://${id}.app/`)); };
const talk = async (target) => {
  const ws = new WebSocket(target.webSocketDebuggerUrl), answers = new Map(); let n = 0; await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = ({ data: d }) => { const m = JSON.parse(d); answers.get(m.id)?.(m.result?.exceptionDetails ? `error: ${m.result.exceptionDetails.exception?.description}` : m.result?.result?.value); };
  return (expression) => new Promise((r) => { answers.set(++n, r); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } })); });
};
let game = madeUpGame(pipe, out), js;
const start = async (...args) => {
  rmSync(path.join(data, 'DevToolsActivePort'), { force: true });
  spawn(exe, ['--remote-debugging-port=0', '--plain', ...args], { env, stdio: 'ignore', cwd: path.dirname(exe) });
  let target; await soon('the launcher is there', async () => { target = await page('launcher'); return target; }, 30_000); js = await talk(target);
};
const text = (id) => js(`document.getElementById('${id}').textContent`), hidden = (id) => js(`document.getElementById('${id}').hidden`), press = (id) => js(`document.getElementById('${id}').click()`), notices = async () => { const t = await page('notices'); return t ? (await talk(t))('document.body.innerText') : ''; };
const shot = async (name, size = [440, 840]) => { let w; const fits = () => { w = game.sized(...size); const p = w && game.pictures.get(w.window); return p?.w === size[0] && p.h === size[1]; }; for (let i = 0; i < 100 && !fits(); i++) await wait(50); await wait(300); game.save(name, w); check(`a picture: ${name}`, fits()); }, whole = async () => await js("(() => { const m = document.querySelector('dd-window').shadowRoot.querySelector('main'); return m.scrollHeight <= m.clientHeight + 1 && m.scrollWidth <= m.clientWidth + 1; })()") === true;

// 1. By itself it never goes online. Asked to look, it says so, a wrong file is refused, and the player can stop it.
await start('--from-game');
await soon('auto-update is off, and the launcher says so', async () => await js("document.getElementById('auto').hasAttribute('active')") === false && /only when you press Look now/.test(await text('news'))); await press('toggle'); await shot('off'); check('nothing is cut off', await whole());
await wait(4000); check('nobody asked GitHub anything', hub.asked.length === 0); await press('look'); await press('toggle');
await soon('asked to look, it finds the new version, and marks the button', async () => await hidden('new') === false);
await soon('the player is told once the game is past its loading screens', async () => /99\.0\.0 is out/i.test(await notices() ?? ''));
await shot('button', [190, 44]); await press('toggle'); await soon('the launcher has it', async () => /99\.0\.0 is out \(\d+ MB\)/.test(await text('news')) && await text('load') === 'Update'); await shot('new'); check('nothing is cut off', await whole());
await press('load'); await soon('it shows how far it is', async () => /Fetching DryDock 99\.0\.0: \d+ of \d+ MB/.test(await text('news')) && Number(await js("document.getElementById('far').getAttribute('value')")) > 5); await shot('loading');
await press('load'); await soon('it stops when told to', async () => /is out/.test(await text('news')) && await text('load') !== 'Stop'); check('and leaves nothing', !existsSync(path.join(data, 'update')));
hub.slow = false; await press('load'); await soon('a file that is not what GitHub lists is refused', async () => /not the file GitHub lists/.test(await text('news')) && await text('load') === 'Try again', 60_000); await shot('refused'); check('and thrown away', !existsSync(path.join(data, 'update')));

// 2. The right file, fetched while the game runs, and put in after it.
hub.digest = sum(zip); await press('auto'); await soon('with auto-update on, the right one is fetched without asking', async () => /is ready/.test(await text('news')), 90_000); await shot('ready'); check('nothing is cut off then', await whole());
check('while the game runs, nothing of it is changed', sum(asi) === before && !existsSync(path.join(folder, HOME, 'update')));
check("it can't be put in while the game runs", await js("drydock.apps.update('now')") === false);
game.close(); await soon('the game closes, and the new version goes in', () => sum(asi) === after && existsSync(path.join(data, 'update', 'result.json')), 90_000);
check('the whole of it', existsSync(path.join(folder, HOME, 'host', 'new.txt')) && !existsSync(path.join(folder, HOME, 'host', 'left over.txt')) && JSON.parse(read(folder, HOME, 'host/resources/app/package.json')).version === NEW && read(folder, HOME, 'files.json') === read(next, HOME, 'files.json'));
check("the player's own files stay", read(folder, HOME, 'drydock.ini') === '[Overlay]\r\n' && read(folder, 'winmm.dll') === 'another loader' && read(folder, 'AI.exe') === 'not the game'); check('no old files are left', !existsSync(path.join(folder, HOME, 'update')));
await soon('DryDock is closed: the game starts it the next time', () => mine().length === 0, 30_000);

// 3. The next start is the new one, and says so.
game = madeUpGame(pipe, out); await start('--from-game'); check('the new version runs', await js('drydock.state().then((s) => s.version)') === NEW);
await soon('it says so', async () => /DryDock is now 99\.0\.0/i.test(await notices() ?? '')); check('there is nothing newer now', await hidden('new') === true && /This is DryDock 99\.0\.0/.test(await text('news')));
await soon('the download is cleaned up', () => !existsSync(path.join(data, 'update')));
check('GitHub was told nothing about the player', hub.asked.length > 0 && hub.asked.every((a) => a.agent === 'DryDock' && !a.cookie)); check('it asked only when told to, and once at the new start', hub.asked.filter((a) => a.url === '/latest').length <= 4); check('auto-update is still on', settings().updates.auto === true);
check('nothing in the host reported a problem', !/\] (error|warning):|page stopped|TypeError|Uncaught/.test(read(data, 'host.log')));
console.log(`--- update\n${read(data, 'update.log').trim()}`); if (bad) console.log(`--- host\n${read(data, 'host.log')}`);
clearTimeout(limit); stop(); console.log(bad ? 'FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
