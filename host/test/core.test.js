'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { Decoder, encode, TYPE } = require('../link');
const { Themes, parseTheme, TOKENS } = require('../themes');
const { parseApp, findApps, fileInside } = require('../apps');
const { keyEvent, mouseEvents, moved, sameTop } = require('../input');
const { trayMenu, tooltip } = require('../tray');
const ROOT = path.join(__dirname, '..', '..');

test('messages survive being cut up or stuck together', () => {
  const all = Buffer.concat(['{"a":1}', '{"b":"é"}', '{}'].map((s) => encode(TYPE.JSON, Buffer.from(s))));
  for (const size of [1, 3, 7, all.length]) {
    const d = new Decoder(); const out = [];
    for (let i = 0; i < all.length; i += size) out.push(...d.push(all.subarray(i, i + size)));
    assert.deepEqual(out.map((m) => m.body.toString()), ['{"a":1}', '{"b":"é"}', '{}']);
  }
  const huge = Buffer.alloc(8); huge.writeUInt32LE(2, 0); huge.writeUInt32LE(0xffffffff, 4);
  assert.throws(() => new Decoder().push(huge));
});
test('every built-in theme is valid, and the default sets every token', () => {
  const problems = []; const t = new Themes([path.join(ROOT, 'themes')], (p) => problems.push(p));
  assert.deepEqual(problems, []);
  assert.deepEqual(t.list().map((x) => x.id), ['drydock', 'loader', 'muthur', 'terminal']);
  for (const token of TOKENS) assert.match(t.css('drydock'), new RegExp(`--dd-${token}: `));
  assert.match(t.css('terminal'), /--dd-scan: 1;/);
  assert.match(t.css('loader'), /--dd-danger: #d0523a;/); // taken from the default
  assert.equal(t.css('nope'), t.css('drydock'));
  assert.deepEqual(t.list().filter((x) => x.blinks).map((x) => x.id), ['muthur']);
  assert.match(t.css('muthur'), /--dd-lamp-blink: 5s;/); assert.match(t.css('muthur', false), /--dd-lamp-blink: 0s;/); // the player wants them steady
});
test('a bad theme is refused and says why', () => {
  for (const bad of ['red; } body { display: none', 'url(http://x)', '</style>', '', 5]) assert.throws(() => parseTheme('x', { name: 'x', tokens: { bg: bad } }), /not allowed/);
  assert.throws(() => parseTheme('x', { name: 'x', tokens: { colour: 'red' } }), /unknown token/);
  assert.throws(() => parseTheme('../x', { name: 'x' })); assert.throws(() => parseTheme('x', {}), /name/);
});
test('a player\'s theme file is found, can replace a built-in one, and a broken one is skipped', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drydock-'));
  fs.writeFileSync(path.join(dir, 'mine.json'), '{"name":"Mine","tokens":{"accent":"#123456"}}');
  fs.writeFileSync(path.join(dir, 'loader.json'), '{"name":"My loader"}');
  fs.writeFileSync(path.join(dir, 'broken.json'), '{');
  const problems = []; const t = new Themes([path.join(ROOT, 'themes'), dir], (p) => problems.push(p));
  assert.equal(t.has('mine'), true); assert.equal(t.has('broken'), false); assert.equal(problems.length, 1);
  assert.equal(t.list().find((x) => x.id === 'loader').name, 'My loader');
  fs.rmSync(dir, { recursive: true });
});
test('the built-in apps are valid', () => {
  const problems = []; const apps = findApps([{ folder: path.join(ROOT, 'apps'), builtin: true }], (p) => problems.push(p));
  assert.deepEqual(problems, []); assert.deepEqual([...apps.keys()], ['alien', 'ammo', 'bench', 'challenges', 'launcher', 'manager', 'muthur', 'notices', 'resources', 'status', 'telemetry', 'weapons', 'xray']);
});
test('every app and mod has a place in the library', () => {
  const page = fs.readFileSync(path.join(ROOT, 'docs', 'library.md'), 'utf8'), ids = [...findApps([{ folder: path.join(ROOT, 'apps'), builtin: true }, { folder: path.join(ROOT, 'examples'), builtin: false }], () => {}).values()].filter((a) => !a.hidden).map((a) => a.id);
  for (const id of ids) assert.ok(page.includes(`](#${id}) |`) && page.includes(` {#${id}}`) && page.includes(`shot.html id="${id}"`), `docs/library.md needs a row, a section and a picture's place for ${id}`);
  for (const f of fs.readdirSync(path.join(ROOT, 'docs', 'assets', 'library')).filter((x) => !x.startsWith('.'))) assert.ok(ids.includes(path.parse(f).name), `docs/assets/library/${f} is not named after an app: ${ids.join(', ')}`);
});
test('what a page says while its mod restarts reaches the new one', () => {
  const { Mods } = require('../mods'), { EventEmitter } = require('node:events'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drydock-')), procs = [];
  const fork = () => { const p = Object.assign(new EventEmitter(), { got: [], postMessage: (m) => p.got.push(m), kill() {} }); procs.push(p); return p; };
  const mods = new Mods({ fork, logFile: path.join(dir, 'log'), dataRoot: dir, onChange() {}, onLog() {}, onMessage() {} }), app = { id: 'a', dir, main: 'mod.mjs' }, said = (p) => p.got.filter((m) => m.t === 'page').map((m) => m.data);
  mods.start(app); mods.send('a', { t: 'page', data: 1 }); mods.start(app); mods.send('a', { t: 'page', data: 2 }); procs[0].emit('exit', 0);
  assert.deepEqual(procs.map(said), [[1], [2]]); mods.stopAll(); fs.rmSync(dir, { recursive: true });
});
test('a file is replaced also while another program reads it', async () => {
  const replace = require('../replace'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drydock-')), file = path.join(dir, 'a.json'); fs.writeFileSync(file, '0');
  const reader = require('node:child_process').spawn(process.execPath, ['-e', 'console.log(1); for (;;) try { fs.readFileSync(process.argv[1]); } catch {}', file]); await new Promise((r) => reader.stdout.once('data', r));
  try { for (let i = 1; i <= 40; i++) { replace(file, String(i)); assert.equal(fs.readFileSync(file, 'utf8'), String(i)); } } finally { reader.kill(); await new Promise((r) => reader.once('exit', r)); }
  assert.deepEqual(fs.readdirSync(dir), ['a.json']); fs.rmSync(dir, { recursive: true });
});
test('an app is a page, a Node mod, or both', () => {
  assert.equal(parseApp({ id: 'a', name: 'x', main: 'mod.mjs' }).window, null); assert.equal(parseApp({ id: 'a', name: 'x', window: { page: 'a.html' } }).main, null);
  assert.equal(parseApp({ id: 'a', name: 'x', main: 'm.js', window: { page: 'a.html', hud: true } }).window.hud, true);
  assert.throws(() => parseApp({ id: 'a', name: 'x' }), /it needs/); assert.throws(() => parseApp({ id: 'a', name: 'x', main: '../m.mjs' }), /"main"/); assert.throws(() => parseApp({ id: 'a', name: 'x', main: 'm.exe' }), /"main"/);
  assert.deepEqual([...findApps([{ folder: path.join(ROOT, 'examples'), builtin: false }], (p) => assert.fail(p)).keys()], ['low-health']);
});
test('bad app files are refused', () => {
  assert.throws(() => parseApp({ id: 'A B', name: 'x', window: { page: 'a.html' } })); assert.throws(() => parseApp({ id: 'a', name: 'x', window: { page: '../a.html' } }));
  assert.throws(() => parseApp({ id: 'a', window: { page: 'a.html' } })); assert.equal(parseApp({ id: 'a', name: 'x', window: { page: 'a.html', width: 1e9 } }).window.width, 2048);
});
test('pages cannot read files outside their folder', () => {
  const root = path.join(ROOT, 'ui');
  assert.equal(fileInside(root, '/drydock-ui.js'), path.join(root, 'drydock-ui.js'));
  for (const bad of ['/../host/main.js', '/%2e%2e/host/main.js', '/..%5chost%5cmain.js', '/%00', '/%', '/']) assert.equal(fileInside(root, bad), null, bad);
});
test('a dragged window stays on the screen and keeps its anchor', () => {
  const screen = { width: 1920, height: 1080 }; const win = { width: 400, height: 300, x: 40, y: 40 };
  assert.deepEqual(moved({ ...win, anchor: 'top-left' }, 100, 50, screen), { x: 140, y: 90 });
  assert.deepEqual(moved({ ...win, anchor: 'top-right' }, -100, 50, screen), { x: 140, y: 90 });
  assert.deepEqual(moved({ ...win, anchor: 'bottom-right' }, 10, 10, screen), { x: 30, y: 30 });
  assert.deepEqual(moved({ ...win, anchor: 'center', x: 0, y: 0 }, 25, -25, screen), { x: 25, y: -25 });
  assert.deepEqual(moved({ ...win, anchor: 'top', x: 0, y: 24 }, 10, 0, screen), { x: 10, y: 24 }); assert.deepEqual(moved({ ...win, anchor: 'right', x: 16, y: 0 }, 0, 5, screen), { x: 16, y: 5 });
  assert.deepEqual(moved({ ...win, anchor: 'top-left' }, 1e6, 1e6, screen), { x: 1520, y: 780 });
  assert.deepEqual(moved({ ...win, anchor: 'top-left', width: 3000 }, 50, -500, screen), { x: 0, y: 0 });
});
test('a window that rolls up keeps its title bar where it is', () => {
  const screen = { width: 1920, height: 1080 };
  for (const anchor of ['top-left', 'top', 'right', 'center', 'bottom', 'bottom-left']) {
    const top = (y, height) => (anchor.includes('bottom') ? 1080 - height - y : ['right', 'center'].includes(anchor) ? (1080 - height) / 2 + y : y);
    const y = sameTop(anchor, 40, 300, 38);
    assert.equal(top(y, 38), top(40, 300), anchor); assert.equal(sameTop(anchor, y, 38, 300), 40, anchor);
    assert.deepEqual(moved({ anchor, width: 400, height: 38, x: 0, y }, 0, 0, screen).y, Math.round(y), anchor);
  }
});
test('keys become the right page events', () => {
  assert.deepEqual(keyEvent({ kind: 'down', code: 65, mods: 2, repeat: false }), { type: 'rawKeyDown', windowsVirtualKeyCode: 65, key: 'a', code: 'KeyA', modifiers: 2, autoRepeat: false });
  assert.equal(keyEvent({ kind: 'char', code: 1, mods: 2 }), null); // Ctrl+A makes no character
  assert.equal(keyEvent({ kind: 'char', code: 13, mods: 0 }).text, '\r');
  const at = keyEvent({ kind: 'char', code: 64, mods: 6 }); assert.equal(at.text, '@'); assert.equal(at.modifiers, 0); // AltGr
  const held = {}; assert.equal(keyEvent({ kind: 'char', code: 0xd83d, mods: 0 }, held), null); assert.equal(keyEvent({ kind: 'char', code: 0xde80, mods: 0 }, held).text, '🚀');
  assert.equal(keyEvent({ kind: 'char', code: 0xde80, mods: 0 }, {}), null);
});
test('the tray menu shows and does the right things', () => {
  const did = []; const act = Object.fromEntries(['setOpen', 'setTheme', 'setBlink', 'openFolder', 'openLog', 'openSite', 'quit'].map((n) => [n, (...a) => did.push([n, ...a])]));
  const s = { version: '1.2.3', connected: false, theme: 'b', themes: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], apps: [{ id: 'x', name: 'X', open: true }, { id: 'y', name: 'Y', open: false }] };
  const menu = trayMenu(s, act); const item = (label) => menu.find((m) => m.label === label);
  assert.ok(item('DryDock 1.2.3') && item('Waiting for the game')); assert.ok(trayMenu({ ...s, connected: true }, act).some((m) => m.label === 'Connected to the game'));
  assert.deepEqual(item('Apps').submenu.map((m) => m.checked), [true, false]); assert.deepEqual(item('Theme').submenu.map((m) => m.checked), [false, true]);
  item('Apps').submenu[0].click(); item('Apps').submenu[1].click(); item('Theme').submenu[0].click(); item('Quit DryDock').click();
  assert.deepEqual(did, [['setOpen', 'x', false], ['setOpen', 'y', true], ['setTheme', 'a'], ['quit']]);
  assert.equal(item('Blinking lamps'), undefined);
  trayMenu({ ...s, blink: true, themes: [{ id: 'b', name: 'B', blinks: true }] }, act).find((m) => m.label === 'Blinking lamps').click(); assert.deepEqual(did.at(-1), ['setBlink', false]);
  assert.ok(tooltip(s).length < 128); // Windows cuts longer ones
});
test('the tray menu knows about a newer DryDock', () => {
  const did = [], act = { update: new Proxy({}, { get: (t, name) => (...a) => did.push([name, ...a.filter((x) => typeof x === 'boolean')]) }) };
  const s = { version: '1.0.0', theme: 'a', themes: [], apps: [] }, menu = (update, connected = false) => trayMenu({ ...s, connected, update: { version: '1.1.0', hand: '', check: true, ...update } }, act), press = (m, label) => m.find((x) => x.label === label).click();
  assert.ok(!trayMenu(s, act).some((m) => /new version/.test(m.label ?? ''))); // a copy without the updater
  press(menu({ state: 'none' }), 'Look for a new version now'); press(menu({ state: 'none' }), 'Look for new versions once a day');
  press(menu({ state: 'new' }), 'Update to DryDock 1.1.0'); press(menu({ state: 'new', hand: 'vortex' }), 'DryDock 1.1.0 is out'); assert.ok(!menu({ state: 'new', hand: 'vortex' }).some((m) => /^Update to/.test(m.label ?? '')));
  press(menu({ state: 'loading' }), 'Stop'); press(menu({ state: 'ready' }), 'Put in DryDock 1.1.0 now'); assert.equal(menu({ state: 'ready' }, true).find((m) => /goes in when you close the game/.test(m.label)).enabled, false);
  assert.deepEqual(did, [['look'], ['check', false], ['load'], ['page'], ['drop'], ['now']]);
});
test('the plugin, the host and the UI kit have the same version', () => {
  const { version } = require('../package.json'); const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
  assert.equal(/kVersion\[\] = "([^"]+)"/.exec(read('plugin', 'src', 'drydock.hpp'))[1], version);
  assert.equal(/DryDockUI = \{ version: '([^']+)'/.exec(read('ui', 'drydock-ui.js'))[1], version);
});
test('mouse messages follow the page\'s scale', () => {
  assert.deepEqual(mouseEvents({ kind: 'down', x: 10, y: 20, button: 0, value: 2, mods: 1 }, 2), [{ type: 'mouseDown', x: 20, y: 40, modifiers: ['shift'], button: 'left', clickCount: 2 }]);
  assert.deepEqual(mouseEvents({ kind: 'move', x: 1, y: 1, button: -1, mods: 0 }, 1), [{ type: 'mouseMove', x: 1, y: 1, modifiers: [] }]);
  assert.deepEqual(mouseEvents({ kind: 'nonsense', x: 1, y: 1, button: 9, mods: 0 }, 1), []);
});
