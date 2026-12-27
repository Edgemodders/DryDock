'use strict';
const ammo = (file) => (what) => [`WEAPON_INFO/AMMO/${file}.BML`, `Ammo/Hand_Weapon_Data/${what}`];
const SHOT = 'projectile_units_consumed_per_shot', FIRING = 'fuel_units_consumed_per_second_if_firing', LIT = 'fuel_units_consumed_per_second_if_switched_on';
const endless = (label, files, whats, help) => ({ label, help, on: '0', at: files.flatMap((f) => whats.map(ammo(f))) });
const carry = (label, kind, name, max) => ({ label, at: ['GBL_ITEM.BML', `item_database/objects/${kind}[name=${name}]@stack_limit`], min: 1, max, step: 1 });

DryDockTune({ title: 'Ammo', pages: [{
  name: 'Ammo',
  groups: [
    { title: 'Endless ammo', help: 'The weapon works as always, but using it takes nothing from what you carry. You still need at least one round or a little fuel.', rows: [
      endless('Revolver', ['PISTOL_NORMAL'], [SHOT]),
      endless('Shotgun', ['SHOTGUN_NORMAL'], [SHOT]),
      endless('Bolt gun', ['BOLTGUN_NORMAL'], [SHOT]),
      endless('Flamethrower', ['FLAMETHROWER_NORMAL'], [FIRING, LIT]),
      endless('Stun baton', ['CATTLEPROD_POWERPACK'], [SHOT, FIRING, LIT]),
    ] },
    { title: 'Flamethrower fuel', rows: [
      { label: 'Burned while firing', at: ammo('FLAMETHROWER_NORMAL')(FIRING), min: 0, max: 150, step: 1, unit: '/s' },
      { label: 'Burned by the pilot flame', at: ammo('FLAMETHROWER_NORMAL')(LIT), min: 0, max: 20, step: 0.5, unit: '/s' },
    ] },
    { title: 'How much you can carry', rows: [
      carry('Revolver rounds', 'ammo', '9mm_pistol_ammo', 300), carry('Shotgun shells', 'ammo', 'shotgun_shells', 300), carry('Bolts', 'ammo', 'bolt', 200),
      carry('Flamethrower fuel', 'ammo', 'flamer_fuel', 2000), carry('Stun baton charges', 'ammo', 'charge', 50), carry('Flares', 'light', 'flare', 50), carry('Flashlight batteries', 'object', 'torch_battery', 50),
    ] },
  ],
}] });
