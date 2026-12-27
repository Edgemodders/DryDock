'use strict';
const LIST = 'Ammo/damage_ranges/range_damage_list/range_damage';
// files: the ammo a weapon uses. ranges: how many distances its damage is given for (the nearest first).
const weapon = (name, files, ranges, more = []) => {
  const f = files.map((x) => `WEAPON_INFO/AMMO/${x}.BML`), n = Array.from({ length: ranges }, (_, i) => i);
  const each = (...attrs) => f.flatMap((file) => n.flatMap((i) => attrs.map((a) => [file, `${LIST}[${i}]@${a}`]))), one = (what) => f.map((file) => [file, `Ammo/${what}`]);
  return { name, groups: [
    { title: 'Damage', rows: [
      { label: 'To people', at: each('vs_NPC'), times: true, max: 5 },
      { label: 'To androids', at: each('vsAndroid', 'vsAndroidHeavy'), times: true, max: 5 },
      { label: 'To facehuggers', at: each('vsFHugger'), times: true, max: 5 },
      { label: 'To you', at: each('vsPlayer'), times: true, max: 5 },
      { label: 'Headshots', help: 'How many times the normal damage', at: each('headshot'), min: 1, max: 10, step: 0.5 },
    ] },
    { title: 'Against the Alien', help: 'It has 16000 health and heals 1000 a second.', rows: [
      { label: 'Damage from close by', at: f.map((file) => [file, `${LIST}[0]@vsAlien`]), min: 0, max: 20000, step: 100 },
      { label: 'Staggers it', help: 'Each hit adds this much until it flinches', at: f.map((file) => [file, `${LIST}[0]@AlienStun`]), min: 0, max: 100, step: 1 },
    ] },
    { title: 'Effect', rows: [
      { label: 'Reach', at: each('range'), times: true, max: 3 },
      { label: 'Stuns for', at: each('StunDuration'), times: true, max: 5 },
      { label: 'Blinds for', at: each('BlindDuration'), times: true, max: 5 },
      { label: 'Disables machines for', at: each('EMPDuration'), times: true, max: 5 },
      { label: 'Push', help: 'How hard it throws things and bodies', at: one('Physics_response_at_impact_point/impulse_at_centre_of_blast'), times: true, max: 5 },
      ...more.map((m) => ({ ...m, at: m.at.flatMap(one) })),
    ] },
  ] };
};
const aim = { label: 'Spread', help: 'Less is more exact', at: ['Hand_Weapon_Data/min_accuracy_radius_at_10_metres', 'Hand_Weapon_Data/max_accuracy_radius_at_10_metres'], times: true, max: 3 };
const tiers = (x) => [x, `${x}_TIER2`, `${x}_TIER3`];

DryDockTune({ title: 'Weapons', pages: [
  weapon('Revolver', ['PISTOL_NORMAL'], 3, [aim]),
  weapon('Shotgun', ['SHOTGUN_NORMAL'], 5, [aim, { label: 'Pellets', at: ['Hand_Weapon_Data/damage_rays_per_shot'], min: 1, max: 30, step: 1 }]),
  weapon('Bolt gun', ['BOLTGUN_NORMAL'], 1, [aim]),
  weapon('Flamethrower', ['FLAMETHROWER_NORMAL'], 2),
  weapon('Stun baton', ['CATTLEPROD_POWERPACK'], 1),
  weapon('Pipe bomb', tiers('GRENADE_HE'), 4),
  weapon('Molotov', tiers('GRENADE_FIRE'), 3),
  weapon('Flashbang', tiers('GRENADE_STUN'), 3),
  weapon('EMP mine', tiers('EMP_BURST_LARGE'), 2),
] });
