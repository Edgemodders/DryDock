'use strict';
// The game's files call some things by other names than its screens do: a pipe is a sensor.
const PARTS = { scrap: ['Scrap', 'object', 500], gel: ['Compound B', 'object', 50], adhesive: ['Bonding agent', 'object', 50], sharp_blade: ['SCJ injectors', 'object', 50], pipe: ['Sensors', 'object', 30], gasoline: ['Ethanol', 'object', 30], explosive: ['Blasting caps', 'object', 30], high_voltage_battery: ['Charge packs', 'object', 30] };
const AMMO = { '9mm_pistol_ammo': ['Revolver rounds', 'ammo', 300], shotgun_shells: ['Shotgun shells', 'ammo', 300], bolt: ['Bolts', 'ammo', 200], flamer_fuel: ['Flamethrower fuel', 'ammo', 2000], charge: ['Stun baton charges', 'ammo', 50] };
const TOOLS = { flare: ['Flares', 'light', 50], torch_battery: ['Flashlight batteries', 'object', 50] };
const DEVICES = { small_medikit: ['Medikits', 'medikit', 30], pipe_bomb: ['Pipe bombs', 'ied', 30], molotov_cocktail: ['Molotovs', 'ied', 30], emp_mine: ['EMP mines', 'ied', 30], smoke_bomb: ['Smoke bombs', 'ied', 30], flashbang: ['Flashbangs', 'ied', 30], noisemaker: ['Noisemakers', 'ied', 30] };
const all = { ...AMMO, ...TOOLS, ...PARTS };

(async () => {
  const { items } = await drydock.files.loot().catch(() => ({ items: {} })); // DryDockTune says what is wrong
  const count = (list) => Object.entries(list).map(([id, [label]]) => ({ id, label, at: ['LOOT', `${id}.count`], loot: true, times: true, max: 5, step: 0.25, help: items[id] ? `${items[id].hidden} finds in ${items[id].missions.length} missions` : '' }));
  const amount = (list) => Object.entries(list).map(([id, [label]]) => ({ id: `${id}+`, label, at: ['LOOT', `${id}.amount`], loot: true, times: true, max: 5, step: 0.5 }));
  const carry = (list) => Object.entries(list).map(([id, [label, kind, max]]) => ({ label, at: ['GBL_ITEM.BML', `item_database/objects/${kind}[name=${id}]@stack_limit`], min: 1, max, step: 1 }));
  const every = (n) => Object.fromEntries(Object.keys(all).map((id) => [id, n]));
  DryDockTune({ title: 'Resources', pages: [
    { name: 'How often', intro: 'How many of each item a level puts into its lockers, boxes and bodies. A level only has so many places to put things, so far above ×3 there may be no more room. Missions you already started keep what is in them. The finds count all difficulties together.',
      presets: [
        { name: 'Original', values: {} },
        { name: 'Plenty', help: 'Twice as much of everything', values: every(2) },
        { name: 'Scarce', help: 'Half of everything', values: every(0.5) },
        { name: 'Survivor', help: 'Hardly any ammo, and fewer parts', values: { ...every(0.5), ...Object.fromEntries(Object.keys(AMMO).map((id) => [id, 0.25])) } },
        { name: 'Tinkerer', help: 'Little ammo, but many parts to build with', values: { ...Object.fromEntries(Object.keys(AMMO).map((id) => [id, 0.5])), ...Object.fromEntries(Object.keys(PARTS).map((id) => [id, 2])) } },
      ],
      groups: [{ title: 'Ammo and fuel', rows: count(AMMO) }, { title: 'Light', rows: count(TOOLS) }, { title: 'Parts to build with', rows: count(PARTS) }] },
    { name: 'How much', intro: 'How much you get from one find. One of a thing stays at least one.', groups: [{ title: 'Ammo and fuel', rows: amount(AMMO) }, { title: 'Light', rows: amount(TOOLS) }, { title: 'Parts to build with', rows: amount(PARTS) }] },
    { name: 'Carry limits', intro: 'How much of each thing fits into your pockets.', groups: [{ title: 'Ammo and fuel', rows: carry(AMMO) }, { title: 'Light', rows: carry(TOOLS) }, { title: 'Parts to build with', rows: carry(PARTS) }, { title: 'Things you built', rows: carry(DEVICES) }] },
  ] });
})();
