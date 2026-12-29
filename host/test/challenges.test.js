// The survivor challenges, on a made-up level. tests/apps.mjs does the same with the real ones.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { GameFiles } = require('../gamefiles');
const { id } = require('../loot');
const challenges = require('../challenges');

const INTEGER = 3878011271, STRING = 952963460, INPUTS = [0x2ab12e02, 0x8db6f2b4, 0x9bba1779];
// A COMMANDS.PAK with the overlay's part and a mission that uses it. values: [type, value], named by their place in the list.
function level({ scores, decays, floats = [0.1, 0.2, 0.25, 0.3, 0.5, 1], ints = 60 }) {
  const words = new Array(8).fill(0), put = (...w) => { const at = words.length; words.push(...w); return at; }, float = (v) => { const b = Buffer.alloc(4); b.writeFloatLE(v); return b.readUInt32LE(0); };
  const text = (s) => { const b = Buffer.alloc(Math.ceil((s.length + 1) / 4) * 4); b.write(s, 'latin1'); return Array.from({ length: b.length / 4 }, (_, i) => b.readUInt32LE(i * 4)); };
  const refs = new Map(), value = (type, v, own = '') => { const k = `${type} ${v}${own}`; if (!refs.has(k)) refs.set(k, type === STRING ? put(type, 0, 0, ...text(v)) : put(type, type === INTEGER ? v : float(v))); return refs.get(k); };
  for (let i = 0; i <= ints; i++) value(INTEGER, i);
  for (const f of floats) value(id('float'), f);
  const part = (name, own, { functions = [], links = [], params = [] }) => {
    const n = put(0, ...text(name)), groups = (list, of) => list.map(([from, ...rows]) => [from, put(...rows.flatMap(of)), rows.length]);
    const l = groups(links, ([param, toParam, to]) => [0, param, toParam, to]), p = groups(params, ([param, ref]) => [param, ref]), at = [put(...l.flat()), put(...p.flat()), put(...functions.flat())];
    const head = put(...new Array(24).fill(0)); words[head + 1] = n; words[head + 4] = own; [[5, at[0], l], [7, at[1], p], [17, at[2], functions]].forEach(([w, a, list]) => { words[head + w] = a; words[head + w + 1] = list.length; });
    return head;
  };
  const inputs = [11, 12, 13, 21, 22, 23], call = (method) => [[1, value(STRING, method)]];
  const ui = part('DLC\\UI\\SURVIVORUILOGIC', 777, {
    functions: [[1, id('Thinker')], [2, id('UpdateLeaderBoardDisplay')], [3, id('FlashInvoke')], [4, id('FlashInvoke')], [5, id('Thinker')]],
    links: [[1, [9, 9, 2]], [3, ...INPUTS.map((p, i) => [p, inputs[i], 0])], [4, ...INPUTS.map((p, i) => [p, inputs[i + 3], 0])], [5, [9, 9, 3]]],
    params: [[1, [id('delay_between_triggers'), value(id('float'), 0.1)]], [5, [id('delay_between_triggers'), value(id('float'), 0.1)]], [3, ...call('setScoreValues')], [4, ...call('setDecayValues')]],
  });
  const mission = part('DLC\\MISSION_CHALLENGEMAP2', 778, { functions: [[1, 777]], params: [[1, ...[...scores, ...decays].map((v, i) => [inputs[i], value(INTEGER, v)])]] });
  const list = put(...refs.values()), parts = put(ui, mission);
  words[3] = list; words[4] = refs.size; words[5] = parts; words[6] = 2;
  const b = Buffer.alloc(words.length * 4); words.forEach((w, i) => b.writeUInt32LE(w >>> 0, i * 4)); return b;
}
const NORMAL = { scores: [6000, 9000, 12000], decays: [1, 2, 3] };
const look = (b) => { const x = challenges.read(b, 'CHALLENGEMAP2', true); return `${x.tick.value} ${x.objectives.map((o) => `${o.score.value}/${o.decay.value}`).join(' ')}`; };
const minutes = (b) => { const x = challenges.read(b, 'CHALLENGEMAP2'); return x.objectives.map((o) => o.score.value / o.decay.value * x.tick.value / 60); };
function setup(t, b = level(NORMAL)) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drydock-challenges-')), file = path.join(dir, 'DATA', 'ENV', 'PRODUCTION', 'DLC', 'CHALLENGEMAP2', 'WORLD', 'COMMANDS.PAK'); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, b);
  const f = new GameFiles(dir, path.join(dir, 'store'));
  return { f, b, now: () => fs.readFileSync(file), set: (v) => { f.set('m', { CHALLENGES: v }); assert.deepEqual(f.apply(['m']).problems, []); return fs.readFileSync(file); }, get: (...a) => f.get('m', { CHALLENGES: a }).CHALLENGES };
}

test('a challenge is read, and nothing changes without a value', (t) => {
  const g = setup(t); assert.equal(look(g.b), '0.1 6000/1 9000/2 12000/3');
  assert.deepEqual(g.get('all.time', 'CHALLENGEMAP2.1.score', 'CHALLENGEMAP2.2.time', 'CHALLENGEMAP9.1.time'), { 'all.time': { original: '1', own: true }, 'CHALLENGEMAP2.1.score': { original: '6000', own: true, now: '6000' }, 'CHALLENGEMAP2.2.time': { original: '7.5', own: true, now: '7.5' }, 'CHALLENGEMAP9.1.time': { original: null, own: true } });
  assert.deepEqual(challenges.patches(g.b, 'CHALLENGEMAP2', { 'all.time': '*1', 'all.score': '*1' }), []);
});
test('more time for all of them only slows the clock', (t) => { const g = setup(t); assert.equal(look(g.set({ 'all.time': '*2' })), '0.2 6000/1 9000/2 12000/3'); assert.equal(g.get('CHALLENGEMAP2.2.time')['CHALLENGEMAP2.2.time'].now, '15'); });
test('more points keep the time', (t) => { const g = setup(t), b = g.set({ 'all.score': '*2' }); assert.equal(look(b), '0.1 12000/2 18000/4 24000/6'); });
test('no countdown', (t) => { const g = setup(t); assert.equal(look(g.set({ 'all.still': 'yes', 'all.time': '*3' })), '0.1 6000/0 9000/0 12000/0'); });
test('an objective of its own goes before the rest, and the others keep theirs', (t) => {
  const g = setup(t), b = g.set({ 'all.time': '*2', 'CHALLENGEMAP2.1.score': '12345', 'CHALLENGEMAP2.1.time': '30' }), m = minutes(b);
  assert.match(look(b), / 12345\/\d+ 9000\/\d+ 12000\/\d+$/); [30, 15, 13.33].forEach((want, i) => assert.ok(Math.abs(m[i] / want - 1) < 0.03, `${m[i]} is not ${want}`));
});
test('a score that something else uses too is not changed in its place', () => {
  const b = level({ scores: [6000, 6000, 12000], decays: [1, 2, 3] }), next = Buffer.from(b);
  for (const [at, was, now] of challenges.patches(b, 'CHALLENGEMAP2', { 'CHALLENGEMAP2.1.score': '11000' })) { assert.equal(next.readUInt32LE(at), was); next.writeUInt32LE(now, at); }
  assert.match(look(next), / 12000\/\d+ 6000\/\d+ 12000\/\d+$/); // the nearest score that the level has
});
test('the originals come back byte for byte, and what makes no sense is refused', (t) => {
  const g = setup(t); assert.notDeepEqual(g.set({ 'all.time': '*3', 'CHALLENGEMAP2.3.score': '99999' }), g.b); g.f.apply([]); assert.deepEqual(g.now(), g.b);
  for (const bad of [{ 'all.time': '*0' }, { 'all.time': '*11' }, { 'all.time': 'x' }, { 'all.still': 'maybe' }, { 'CHALLENGEMAP2.1.score': '0' }, { 'CHALLENGEMAP2.1.score': '100000' }, { 'CHALLENGEMAP2.1.time': 'NaN' }, { 'CHALLENGEMAP2.4.score': '5' }, { nope: 1 }]) assert.throws(() => g.f.set('bad', { CHALLENGES: bad }), undefined, JSON.stringify(bad));
  assert.equal(g.f.count('bad'), 0);
});
