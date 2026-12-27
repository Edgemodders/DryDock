// Looks into the game's files, to find what a mod could change. Only reads.
//   node look.cjs <game folder> settings GBL_ITEM.BML [filter]        every value, with the address files.set takes
//   node look.cjs <game folder> tree alien_behave [another ...]       a behaviour tree, indented. Y and N: what follows yes and no
//   node look.cjs <game folder> trees                                 the names of all trees
//   node look.cjs <game folder> level TECH_HUB [filter]               the script parts of a level, and what it hides
'use strict';
const fs = require('node:fs'), path = require('node:path');
const bml = require('../../host/bml.js'), loot = require('../../host/loot.js');
const [game, what, name, ...more] = process.argv.slice(2);
const data = (f) => fs.readFileSync(path.join(game, 'DATA', f)), attrs = (e) => Object.entries(e.attrs).map(([k, v]) => `@${k}=${v}`).join(' ');
const trees = () => bml.read(data('BINARY_BEHAVIOR/_DIRECTORY_CONTENTS.BML')).kids.find((k) => k.name === 'DIR').kids;

if (what === 'settings') {
  const show = (e, at) => {
    const line = `${at} = ${e.text?.trim() ?? ''} ${attrs(e)}`.trimEnd();
    if ((!e.kids.length || Object.keys(e.attrs).length) && new RegExp(more[0] ?? '.', 'i').test(line)) console.log(line);
    const n = {}; for (const k of e.kids) { const i = n[k.name] = (n[k.name] ?? -1) + 1; show(k, `${at}/${k.name}${i ? `[${i}]` : ''}`); }
  };
  for (const e of bml.read(data(name)).kids) show(e, e.name);
} else if (what === 'trees') console.log(trees().map((t) => t.attrs.name).join('\n'));
else if (what === 'tree') {
  for (const wanted of [name, ...more]) {
    const show = (e, depth, answer) => {
      if (e.name === 'Node') { const { Class, Name, ...rest } = e.attrs; console.log(`${' '.repeat(depth)}${{ ConditionTrue: 'Y ', ConditionFalse: 'N ' }[answer] ?? ''}${Class.replace(/.*Nodes\./, '')} ${attrs({ attrs: rest })}`.trimEnd()); depth++; answer = ''; }
      for (const k of e.kids) show(k, depth, k.name === 'Connector' ? k.attrs.Identifier : answer);
    };
    console.log(`== ${wanted}`); for (const t of trees()) if (t.attrs.name?.toLowerCase() === `${wanted.toLowerCase()}.bml`) show(t, 0, '');
  }
} else if (what === 'level') {
  const level = new loot.Level(data(`ENV/PRODUCTION/${name}/WORLD/COMMANDS.PAK`)), { counts, amounts } = loot.read(level);
  for (const p of level.parts) if (new RegExp(more[0] ?? 'ITEMDISTRIBUTION', 'i').test(p.name)) console.log(p.name, `(${level.functions(p).length} entities)`);
  for (const c of counts) console.log(`${c.mission}: ${c.item} ${c.value}`);
  console.log(`one find: ${amounts.map((a) => `${a.item} ${a.value}`).join(', ')}`);
} else console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(0, 5).join('\n'));
