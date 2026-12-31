'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Updates, newer, pick } = require('../update');
const { install, makeList } = require('../install');

const release = (tag, more = {}, asset = {}) => ({ tag_name: tag, draft: false, prerelease: false, assets: [{ name: `DryDock-${tag.slice(1)}.zip`, size: 5, digest: `sha256:${'a'.repeat(64)}`, browser_download_url: `https://github.com/Edgemodders/DryDock/releases/download/${tag}/DryDock-${tag.slice(1)}.zip`, ...asset }], ...more });
test('only a newer release that can be checked counts', () => {
  assert.ok(newer('0.2.0', '0.1.9') && newer('v0.10.0', '0.9.0') && newer('1.0.0', '0.99.99'));
  for (const [a, b] of [['0.1.0', '0.1.0'], ['0.1.0', '0.2.0'], ['0.2.0-beta', '0.1.0'], ['next', '0.1.0'], [undefined, '0.1.0'], ['0.2', '0.1.0']]) assert.equal(newer(a, b), false, `${a} ${b}`);
  assert.deepEqual(pick(release('v0.2.0'), '0.1.0'), { version: '0.2.0', size: 5, sha256: 'a'.repeat(64), file: 'https://github.com/Edgemodders/DryDock/releases/download/v0.2.0/DryDock-0.2.0.zip', page: 'https://github.com/Edgemodders/DryDock/releases/tag/v0.2.0' });
  for (const bad of [null, {}, release('v0.1.0'), release('v0.2.0', { draft: true }), release('v0.2.0', { prerelease: true }), release('v0.2.0', { assets: [] }), release('v0.2.0', {}, { digest: null }), release('v0.2.0', {}, { size: 0 }), release('v0.2.0', {}, { name: 'other.zip' }), release('v0.2.0', {}, { browser_download_url: 'https://example.com/DryDock-0.2.0.zip' })]) assert.equal(pick(bad, '0.1.0'), null);
});

const temp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'drydock-update-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const HOME = 'scripts/DryDock', put = (root, files) => { for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); fs.writeFileSync(path.join(root, name), text); } };
const tree = (root) => Object.fromEntries(fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).map((f) => [path.relative(root, f).replaceAll('\\', '/'), fs.readFileSync(f, 'utf8')]).sort());
const dryDock = (v, more = {}) => ({ 'winmm.dll': `loader ${v}`, 'scripts/global.ini': `ini ${v}`, 'scripts/DryDock.asi': `asi ${v}`, [`${HOME}/README.txt`]: v, [`${HOME}/host/DryDock.exe`]: `exe ${v}`, [`${HOME}/host/resources/${v}.txt`]: v, ...more });
function both(t) {
  const dir = temp(t), game = path.join(dir, 'game'), from = path.join(dir, 'new');
  put(game, dryDock('1')); makeList(game, '1.0.0'); put(from, dryDock('2')); makeList(from, '2.0.0');
  put(game, { 'AI.exe': 'the game', 'scripts/other.asi': 'another mod', [`${HOME}/drydock.ini`]: 'the player', [`${HOME}/drydock.log`]: 'log' });
  return { game, from, version: '2.0.0', wait: 0.3 };
}
test('an update replaces DryDock and nothing else', (t) => {
  const o = both(t), list = fs.readFileSync(path.join(o.from, HOME, 'files.json'), 'utf8');
  install(o);
  assert.deepEqual(tree(o.game), Object.fromEntries(Object.entries({ ...dryDock('2'), 'AI.exe': 'the game', 'scripts/other.asi': 'another mod', [`${HOME}/drydock.ini`]: 'the player', [`${HOME}/drydock.log`]: 'log', [`${HOME}/files.json`]: list }).sort()));
});
test('another loader stays, and an .ini the player took out stays out', (t) => {
  const o = both(t); put(o.game, { 'winmm.dll': 'another loader' }); fs.rmSync(path.join(o.game, 'scripts/global.ini'));
  install(o);
  const now = tree(o.game); assert.equal(now['winmm.dll'], 'another loader'); assert.ok(!('scripts/global.ini' in now)); assert.equal(now['scripts/DryDock.asi'], 'asi 2');
});
test('a broken download changes nothing', (t) => {
  for (const spoil of [(f) => put(f, { 'scripts/DryDock.asi': 'half' }), (f) => fs.rmSync(path.join(f, HOME, 'host/DryDock.exe')), (f) => fs.rmSync(path.join(f, HOME, 'files.json')), (f) => makeList(f, '3.0.0')]) {
    const o = both(t), before = tree(o.game); spoil(o.from);
    assert.throws(() => install(o)); assert.deepEqual(tree(o.game), before);
  }
});
test('when the swap fails half way, the old version is back', (t) => {
  const real = fs.renameSync, count = 16; // more than there are steps
  let failed = 0;
  for (let at = 0; at < count; at++) {
    const o = both(t), before = tree(o.game); let n = 0;
    fs.renameSync = (a, b) => { if (n++ === at) throw Object.assign(new Error('no room'), { code: 'ENOSPC' }); real(a, b); };
    try { install(o); assert.equal(tree(o.game)['scripts/DryDock.asi'], 'asi 2'); } catch (e) { assert.equal(e.code, 'ENOSPC'); failed++; assert.deepEqual(Object.fromEntries(Object.entries(tree(o.game)).filter(([f]) => !f.startsWith(`${HOME}/update/`))), before); } finally { fs.renameSync = real; }
  }
  assert.ok(failed >= 10 && failed < count, `${failed}`);
});
test('it waits for the game to close, and gives up without a change', (t) => {
  const o = both(t), before = tree(o.game), real = fs.openSync; let left = 1e9;
  fs.openSync = (f, how, ...a) => { if (how === 'r+' && String(f).endsWith('DryDock.asi') && left-- > 0) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return real(f, how, ...a); };
  try { assert.throws(() => install(o), /still running/); assert.deepEqual(tree(o.game), before); left = 1; install({ ...o, wait: 5 }); } finally { fs.openSync = real; }
  assert.equal(tree(o.game)['scripts/DryDock.asi'], 'asi 2');
});

const answer = (body, status = 200) => async () => ({ ok: status < 300, status, json: async () => body });
const make = (t, o = {}) => { const said = [], u = new Updates({ version: '0.1.0', folder: path.join(temp(t), 'update'), game: temp(t), saved: {}, save() {}, fetch: answer(release('v0.2.0')), onChange() {}, tell: (title) => said.push(title), log() {}, ...o }); return { u, said }; };
test('auto-update is off until the player turns it on: nothing goes online', async (t) => {
  let asked = 0; const { u, said } = make(t, { fetch: async () => { asked++; throw new Error('offline'); } });
  assert.equal(u.now().auto, false); await u.start(); clearInterval(u.timer); await u.look(); assert.deepEqual([asked, said], [0, []]);
  u.setAuto(true); assert.equal(asked, 1); assert.equal(u.now().auto, true);
});
test('with auto-update on it fetches by itself, but not a version the player put off', async (t) => {
  const { u } = make(t, { saved: { auto: true } }); let loads = 0; u.load = () => { loads++; };
  await u.look(); assert.equal(loads, 1);
  u.state = 'ready'; await u.drop(); assert.equal(u.now().state, 'new'); u.saved.at = 0; await u.look(); assert.equal(loads, 1);
  u.fetch = answer(release('v0.3.0')); u.saved.at = 0; await u.look(); assert.equal(loads, 2);
  u.state = 'ready'; u.setAuto(false); assert.equal(u.now().auto, false); await new Promise((r) => setTimeout(r, 200)); assert.equal(u.now().state, 'new'); // off means off: what waited is dropped
});
test('it looks once a day, says it once, and can be told not to', async (t) => {
  let asked = 0; const saved = { auto: true }, fetch = (...a) => { asked++; return answer(release('v0.2.0'))(...a); }, { u, said } = make(t, { saved, fetch }); u.load = () => {};
  await u.look(); await u.look(); assert.equal(asked, 1); assert.equal(u.now().state, 'new'); assert.deepEqual(said, ['DryDock 0.2.0 is out']);
  saved.at -= 25 * 3600_000; await u.look(); assert.equal(asked, 2); assert.equal(said.length, 1);
  assert.equal(make(t, { saved }).u.now().state, 'new'); assert.equal(make(t, { saved, version: '0.2.0' }).u.now().state, 'none'); // known at the next start; gone once it is in
  saved.auto = false; saved.at = 0; await u.look(); assert.equal(asked, 2); await u.look(true); assert.equal(asked, 3); assert.equal(said.length, 2);
});
test('no release, no answer, and nothing new', async (t) => {
  const none = make(t, { saved: { auto: true }, fetch: answer({}, 404) }); await none.u.look(); assert.deepEqual([none.u.now().state, none.said], ['none', []]); await none.u.look(true); assert.deepEqual(none.said, ['DryDock 0.1.0']);
  const saved = { auto: true }, down = make(t, { saved, fetch: async () => { throw new Error('offline'); } }); await down.u.look(); assert.deepEqual([down.said, saved.at], [[], undefined]); await down.u.look(true); assert.deepEqual(down.said, ['No answer']);
});
test('what came of an update is told at the next start', async (t) => {
  const found = pick(release('v0.2.0'), '0.1.0');
  for (const [problem, version, says, state, wrong] of [[null, '0.2.0', ['DryDock is now 0.2.0'], 'none', ''], [{ code: 'EPERM', text: 'x' }, '0.1.0', ['DryDock is still 0.1.0'], 'ready', 'Windows did not let DryDock change its files.'], [{ code: 'RUNNING', text: 'x' }, '0.1.0', [], 'ready', '']]) {
    const { u, said } = make(t, { version, saved: { found } }); put(u.folder, { 'result.json': JSON.stringify({ version: '0.2.0', problem }), 'ready.json': JSON.stringify(found), 'new/x': '' });
    await u.start(); clearInterval(u.timer); assert.deepEqual([said, u.now().state, u.now().problem], [says, state, wrong]); assert.equal(fs.existsSync(path.join(u.folder, 'new')), state === 'ready');
  }
});
test('in a place it does not know, it only says so', async (t) => {
  const { u } = make(t, { game: null, saved: { auto: true } }); await u.look(); await u.load(); assert.deepEqual([u.now().state, u.now().lost], ['new', true]);
});
