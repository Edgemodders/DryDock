// Node mods, notices, hot reload and the Mod Manager, with a made-up game at the other end of the pipe. Needs no graphics card.
// Usage: node mods.mjs <empty output folder> [theme=<id>]. Saves the newest picture of each window as <title>.bgra in "pictures".
import net from 'node:net';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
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
put('talker', { 'mod.mjs': "import { page, mod } from 'drydock';\nimport { writeFileSync } from 'node:fs';\npage.on((m) => { console.log('page said', m.hello); page.send({ answer: m.hello * 2 }); });\nwriteFileSync(mod.data + '/saved.txt', 'kept');\nconsole.log('first version');",
  'index.html': `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' drydock://ui; style-src 'unsafe-inline' drydock://theme"><script src="drydock://ui/drydock-ui.js"></script><script>drydock.on((m) => { if (m.event === 'mod') console.log('mod said ' + m.data.answer); }); drydock.apps.list().catch((e) => console.log('refused: ' + e.message)); setTimeout(() => drydock.send({ hello: 21 }), 500);</script>` },
{ main: 'mod.mjs', window: { page: 'index.html', width: 300, height: 100, anchor: 'top', y: 500, hud: true } });
mkdirSync(path.join(mine, 'broken')); writeFileSync(path.join(mine, 'broken', 'drydock-app.json'), '{ "id": "broken", }');
const on = Object.fromEntries(['low-health', 'crasher', 'typo', 'hang', 'noisy', 'talker'].map((id) => [id, true]));
writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ...(theme && { theme }), on, open: { manager: true, status: false } }));

// The made-up game
const json = (o) => { const b = Buffer.from(JSON.stringify(o)), h = Buffer.alloc(8); h.writeUInt32LE(2, 0); h.writeUInt32LE(b.length, 4); return Buffer.concat([h, b]); };
const windows = new Map(), pictures = new Map(); let health = 62, socket;
net.createServer((s) => {
  socket = s; let rest = Buffer.alloc(0); s.on('error', () => {});
  s.write(json({ event: 'hello', version: 'x', pid: 1 })); s.write(json({ event: 'screen', width: 1920, height: 1080, backBufferWidth: 1920, backBufferHeight: 1080 })); s.write(json({ event: 'shown', input: true, all: true }));
  setInterval(() => s.write(json({ event: 'game', game: { release: 'Steam', state: 'playing', level: 'X', time: 1, speed: 1, player: { x: 0, y: 0, z: 0, health, healthMax: 100, light: 1 }, others: 0 } })), 250).unref();
  s.on('data', (d) => {
    rest = Buffer.concat([rest, d]);
    while (rest.length >= 8 && rest.length >= 8 + rest.readUInt32LE(4)) {
      const type = rest.readUInt32LE(0), body = rest.subarray(8, 8 + rest.readUInt32LE(4)); rest = rest.subarray(8 + body.length);
      if (type === 2) { const m = JSON.parse(body); if (m.cmd === 'window.open') windows.set(m.window, m); if (m.cmd === 'window.close') windows.delete(m.window); }
      if (type === 4) pictures.set(body.readUInt32LE(0), { w: body.readUInt32LE(4), h: body.readUInt32LE(8), px: Buffer.from(body.subarray(28)) });
    }
  });
}).listen(pipe);
const sized = (width, height) => [...windows.values()].find((w) => w.width === width && w.height === height);
const save = (name, w) => { const p = w && pictures.get(w.window); if (!p) return; mkdirSync(path.join(out, 'pictures'), { recursive: true }); writeFileSync(path.join(out, 'pictures', `${name}-${p.w}x${p.h}.bgra`), p.px); };
const click = async (w, x, y) => { for (const [kind, value] of [['move', 0], ['down', 1], ['up', 1]]) { socket.write(json({ event: 'mouse', window: w.window, kind, x, y, sx: 0, sy: 0, button: kind === 'move' ? -1 : 0, value, mods: 0 })); await wait(60); } };

const env = { ...process.env, DRYDOCK_PIPE: pipe, DRYDOCK_DATA: data }; delete env.ELECTRON_RUN_AS_NODE;
const host = spawn(electron, [path.join(root, 'host'), '--plain'], { env, stdio: 'pipe' });
const limit = setTimeout(() => { console.log('FAIL took too long'); host.kill(); process.exit(1); }, 58_000);
const log = () => read('mods.log'), hostLog = () => read('host.log');

await soon('a mod runs and its page and it can talk', () => log().includes('[talker] page said 21') && hostLog().includes('mod said 42'), 15_000);
check('a mod can save in a folder of its own', readFileSync(path.join(data, 'data', 'talker', 'saved.txt'), 'utf8') === 'kept');
check('a page that did not come with DryDock cannot manage apps', hostLog().includes('refused:'));
check('a HUD is placed as one', sized(300, 100)?.hud === true && sized(300, 100)?.pinned === true && sized(300, 100)?.anchor === 'top');
await soon('a crash is caught, with its place in the file', () => /\[crasher\] error: Crashed: TypeError: .*boom/.test(log()) && log().includes('mod.mjs:2:'));
await soon('a typing mistake is named, with its line', () => /\[typo\] error: Crashed: SyntaxError/.test(log()) && log().includes('mod.mjs:1'));
check('a mod that prints too much is held back', log().includes('[noisy] warning: More than 100 lines') && !log().includes('line 500'));
check('a Node mod that was not switched on does not run', !log().includes('must not run'));
check('a broken drydock-app.json is reported', hostLog().includes('app broken:'));
check('no notice while health is fine', !sized(520, 400));
health = 20;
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
  await soon('a mod can be turned off in the Mod Manager', () => before === true && JSON.parse(read('settings.json')).on.crasher === false); await wait(500); save('manager-off', manager);
}
check('no page and nothing in the host reported a problem', !/\] (error|warning):|page stopped|TypeError|Uncaught/.test(hostLog()));
if (bad) console.log(`--- host\n${hostLog()}\n--- mods\n${log().split('\n').filter((l) => !l.includes('[noisy]')).slice(-40).join('\n')}`);
host.kill(); await wait(4500); // by force, as if it had crashed: the hung mod must not stay behind
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } }, pid = Number(/before the loop, process (\d+)/.exec(log())?.[1]);
check('no mod outlives DryDock', pid > 0 && !alive(pid)); clearTimeout(limit);
console.log(bad ? 'FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
