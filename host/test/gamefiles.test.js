// Mods' changes to settings files, on made-up ones. tests/apps.mjs does the same with the real files, which cannot be in this repository.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bml = require('../bml');
const { GameFiles } = require('../gamefiles');
const { id } = require('../loot');

const e = (name, content, attrs = {}) => ({ name, attrs, text: typeof content === 'string' ? content : null, end: '\r\n', kids: Array.isArray(content) ? content : [] });
const file = (...kids) => bml.write(e('?xml', kids));
const node = (cls, ...connectors) => e('Node', connectors, { Class: `LegendPlugin.Nodes.${cls}` });
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drydock-files-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (f, b) => { fs.mkdirSync(path.dirname(path.join(dir, 'DATA', f)), { recursive: true }); fs.writeFileSync(path.join(dir, 'DATA', f), b); };
  put('A/BASE.BML', file(e('Cfg', [e('Template_Name', ''), e('Hunt', [e('near', '10'), e('far', '40'), e('on', 'True')])])));
  put('A/CHILD.BML', file(e('Cfg', [e('Template_Name', 'BASE'), e('Hunt', [e('near', '5')])])));
  put('ITEMS.BML', file(e('db', [e('ammo', null, { name: 'bolt', limit: '40' }), e('ammo', null, { name: 'fuel', limit: '500' })])));
  put('TREES.BML', file(e('DIR', [e('File', [node('Selector', e('Connector', [node('A'), node('B', e('Connector', [node('Deep')], { Identifier: 'Yes' }))], { Identifier: 'Kids' }))], { name: 'x.bml' })])));
  const read = (f) => fs.readFileSync(path.join(dir, 'DATA', f)), xml = (f) => bml.xml(bml.read(read(f)));
  return { dir, put, read, xml, open: () => new GameFiles(dir, path.join(dir, 'store')) };
}

test('a settings file comes back as it was written', () => {
  const b = file(e('a', [e('b', 'x'), e('c', [e('d', '1', { k: 'v' })]), e('b', 'y')])), top = bml.read(b);
  assert.deepEqual(bml.write(top), b); assert.equal(top.kids[0].kids[2].text, 'y'); assert.equal(top.kids[0].kids[1].kids[0].attrs.k, 'v');
});

test('changes go in, the last mod wins, and the originals come back byte for byte', (t) => {
  const g = setup(t), before = ['A/BASE.BML', 'A/CHILD.BML', 'ITEMS.BML'].map(g.read); let f = g.open();
  f.set('one', { 'A/BASE.BML': { 'Cfg/Hunt/near': 20 }, 'items.bml': { 'db/ammo[name=fuel]@limit': '*2w' } });
  f.set('two', { 'A/BASE.BML': { 'Cfg/Hunt/near': '*0.5', 'Cfg/Hunt/on': 'false' } });
  assert.deepEqual(f.apply(['one', 'two']).problems, []);
  assert.match(g.xml('A/BASE.BML'), /<near>5<\/near>[^]*<on>False<\/on>/); assert.match(g.xml('ITEMS.BML'), /name="fuel" limit="1000"/); assert.match(g.xml('ITEMS.BML'), /name="bolt" limit="40"/);
  f = g.open(); // as after a restart
  assert.deepEqual(f.apply(['one', 'two']).written, []);
  assert.deepEqual(f.get('one', { 'A/BASE.BML': ['Cfg/Hunt/near'] }), { 'A/BASE.BML': { 'Cfg/Hunt/near': { original: '10', own: true, mine: '20', now: '20' } } });
  f.apply(['one']); assert.match(g.xml('A/BASE.BML'), /<near>20<\/near>[^]*<on>True<\/on>/);
  f.apply([]); assert.deepEqual(['A/BASE.BML', 'A/CHILD.BML', 'ITEMS.BML'].map(g.read), before);
  assert.equal(f.count('one'), 2); f.forget('one'); assert.equal(f.count('one'), 0);
});

test('a value from the template can be changed in one file only', (t) => {
  const g = setup(t), f = g.open();
  assert.deepEqual(f.get('m', { 'A/CHILD.BML': ['Cfg/Hunt/far'] })['A/CHILD.BML']['Cfg/Hunt/far'], { original: '40', own: false });
  f.set('m', { 'A/CHILD.BML': { 'Cfg/Hunt/far': 60 } }); f.apply(['m']);
  assert.match(g.xml('A/CHILD.BML'), /<near>5<\/near>[^]*<far>60<\/far>/); assert.match(g.xml('A/BASE.BML'), /<far>40<\/far>/);
});

test("another tool's version of a file becomes the new original", (t) => {
  const g = setup(t), f = g.open(); f.set('m', { 'A/BASE.BML': { 'Cfg/Hunt/near': 20 } }); f.apply(['m']);
  const theirs = file(e('Cfg', [e('Template_Name', ''), e('Hunt', [e('near', '11'), e('far', '99')])])); g.put('A/BASE.BML', theirs);
  f.apply(['m']); assert.match(g.xml('A/BASE.BML'), /<near>20<\/near>[^]*<far>99<\/far>/);
  f.apply([]); assert.deepEqual(g.read('A/BASE.BML'), theirs);
});

test('a step of a behaviour tree can be skipped, and one inside it changed at the same time', (t) => {
  const g = setup(t), f = g.open(), a = 'DIR/File[name=x.bml]/Node/Connector', before = g.read('TREES.BML');
  f.set('m', { 'TREES.BML': { [`${a}/Node[1]@skip`]: 'failure', [`${a}/Node[1]/Connector/Node@Class`]: 'Other' } });
  assert.deepEqual(f.apply(['m']).problems, []); assert.match(g.xml('TREES.BML'), /Nodes\.A"\/>\s*<Node Class="LegendPlugin\.Nodes\.ActionFail"\/>/); assert.doesNotMatch(g.xml('TREES.BML'), /Deep|Other/);
  assert.equal(f.get('m', { 'TREES.BML': [`${a}/Node@skip`] })['TREES.BML'][`${a}/Node@skip`].original, 'normal');
  assert.throws(() => f.set('m', { 'TREES.BML': { 'DIR/File[name=x.bml]/Node@skip': 'success' } }), /only a step/); // the whole tree
  f.apply([]); assert.deepEqual(g.read('TREES.BML'), before);
});

test('what the game could not read is refused, and nothing of it is kept', (t) => {
  const f = setup(t).open(), base = (a, v) => ({ 'A/BASE.BML': { 'Cfg/Hunt/far': 1, [a]: v } });
  for (const bad of [base('Cfg/Hunt/near', 'x'), base('Cfg/Hunt/on', '3'), base('Cfg/Nope', 1), base('Cfg/Hunt', 1), base('//', 1), { '../AI.BML': { a: 1 } }, { 'C:/x.BML': { a: 1 } }, { 'AI.EXE': { a: 1 } }, { LOOT: { 'scrap.count': 99 } }, { LOOT: { x: 1 } }]) assert.throws(() => f.set('m', bad), undefined, JSON.stringify(bad));
  assert.equal(f.count('m'), 0);
});

test('names of the level scripts have the ids the game uses', () => assert.equal(id('quantity') !== id('item') && id('item') > 0, true));
