'use strict';
const SETUPS = { DEFAULT: 'Default (the others build on it)', MILD: 'Mild', MODERATE: 'Moderate', MODERATELY_INTENSE: 'Moderately intense', INTENSE: 'Intense', BACKSTAGEALERT: 'In the vents, alert', BACKSTAGEHOLD: 'In the vents', BACKSTAGEHOLD_MILD: 'In the vents, mild', BACSTAGEHOLD_CLOSE: 'In the vents, close', BACKSTAGEHOLD_VCLOSE: 'In the vents, very close', CANTEEN: 'The canteen', CREWEXPENDABLE_VENT: 'Crew Expendable: vents' };
const LEVELS = { NOVICE: 'Novice', EASY: 'Easy', MEDIUM: 'Medium', HARD: 'Hard', IRON: 'Nightmare' };
const ALIEN = 'CHR_INFO/ATTRIBUTES/ALIEN.BML', EYES = 'VIEW_CONE_SETS/VIEWCONESET_STANDARD.BML';

// ---------- the hunt: numbers of the 12 setups the levels switch between
const FRONT = 'AlienConfig/AreaSweep', BACK = 'AlienConfig/BackstageAreaSweep';
const near = ['first_stalk_min', 'first_stalk_max', 'subsequent_stalk_min', 'subsequent_stalk_max'];
const HUNT = [
  { title: 'Out in the open', rows: [
    { id: 'near', label: 'Distance it keeps from you', help: 'While it prowls around you. Less is closer', what: near.map((x) => `${FRONT}/near_target_exclusion_radius_${x}`), unit: 'm', max: 60 },
    { id: 'goal', label: 'Distance it keeps from your goal', help: 'Less is more often in your way', what: near.map((x) => `${FRONT}/near_objective_exclusion_radius_${x}`), unit: 'm', max: 60 },
    { id: 'area', label: 'Size of the area it prowls', what: [`${FRONT}/sweep_box_half_width`, `${FRONT}/sweep_box_min_half_length`], unit: 'm', max: 60 },
    { id: 'widen', label: 'Time until it looks further away', what: [`${FRONT}/increase_sweep_duration`], unit: 's', max: 300 },
    { id: 'narrow', label: 'Time until it comes closer again', what: [`${FRONT}/decrease_sweep_duration`], unit: 's', max: 300 },
    { id: 'vent', label: 'Time until it comes for you in a vent', what: [`${FRONT}/Vent_Attract_Time_Min`, `${FRONT}/Vent_Attract_Time_Max`], unit: 's', max: 300 },
  ] },
  { title: 'Menace', help: 'Being close to you counts as a menace. After enough of them it goes back into the vents and gives you a rest.', rows: [
    { id: 'menaces', label: 'Menaces before it leaves', what: [`${FRONT}/max_menaces`], whole: true, max: 30 },
    { id: 'fill', label: 'Time close to you that makes one', what: [`${FRONT}/menace_gauge_seconds_to_fill`], unit: 's', max: 60 },
    { id: 'drain', label: 'Time until one is forgotten', what: [`${FRONT}/menace_gauge_decrease_time`], unit: 's', max: 120 },
    { id: 'cool', label: 'Pause between two', what: [`${FRONT}/menace_cool_down_time`], unit: 's', max: 120 },
    { id: 'deemed', label: 'A long one counts again after', what: [`${FRONT}/meance_deemed_time`], unit: 's', max: 300 }, // the game's own spelling
  ] },
  { title: 'In the vents', rows: [
    { id: 'rest', label: 'Time it stays in the vents', help: 'Your rest between two hunts', what: [`${BACK}/role_timeout_min`, `${BACK}/role_timeout_max`], unit: 's', max: 600 },
    { id: 'far', label: 'Distance from you', what: [`${BACK}/min_distance`, `${BACK}/max_distance`], unit: 'm', max: 150 },
    { id: 'idle', label: 'Pauses on its way', what: [`${BACK}/min_idle_time`, `${BACK}/max_idle_time`], unit: 's', max: 60 },
    { id: 'trap', label: 'Time until it sets a trap', help: 'Waiting above a vent opening for you to walk under it', what: [`${BACK}/killtrap_time`], unit: 's', max: 300 },
    { id: 'ambush', label: 'Time it waits in ambush', what: [`${BACK}/ambush_timeout`], unit: 's', max: 300 },
  ] },
];
const hunt = HUNT.map((g) => ({ ...g, rows: g.rows.map(({ what, unit, max, ...r }) => ({ ...r, at: Object.keys(SETUPS).flatMap((s) => what.map((w) => [`ALIENCONFIGS/${s}.BML`, w])), times: true, max: 4 })) }));
const LAST = { min: 'at least', max: 'at most', Min: 'at least', Max: 'at most', first_stalk_min: 'first time, at least', first_stalk_max: 'first time, at most', subsequent_stalk_min: 'later, at least', subsequent_stalk_max: 'later, at most', min_distance: 'at least', max_distance: 'at most', min_idle_time: 'at least', max_idle_time: 'at most', width: 'half its width', length: 'half its length' };
const part = (w) => { const k = Object.keys(LAST).filter((x) => w.endsWith(x)).sort((a, b) => b.length - a.length)[0]; return k ? `: ${LAST[k]}` : ''; };
const setup = (s) => HUNT.map((g) => ({ title: g.title, rows: g.rows.flatMap((r) => r.what.map((w) => ({ label: `${r.label}${r.what.length > 1 ? part(w) : ''}`, at: [`ALIENCONFIGS/${s}.BML`, w], min: 0, max: r.max, step: r.whole ? 1 : 0.5, unit: r.unit }))) }));

// ---------- its senses, in its four states
const STATES = [['Sensing_Set_1_Normal', 'set_1_normal', 'Calm'], ['Sensing_Set_1_Heightened', 'set_1_heightened', 'Alert'], ['Sensing_Set_2', 'set_2', 'It noticed something'], ['Sensing_Set_3', 'set_3', 'Attacking']];
const SENSES = [['Visual_Sense', 'visual', 'Sight'], ['Movement_Sound_Sense', 'movement_sound', 'Hearing: movement'], ['Weapon_Sound_Sense', 'weapon_sound', 'Hearing: weapons'], ['See_Flash_light_Sense', 'see_flash_light', 'Noticing your flashlight']];
const sense = ([set, end], [group, name]) => ['activation_scalar', 'combined_sense_activation_scalar'].map((x) => [ALIEN, `Attribute/Senses/${set}/${group}/${name}_${x}_${end}`]);
const hearing = ([set, end]) => [ALIEN, `Attribute/Senses/${set}/max_hearing_distance_${end}`];
const senses = [
  { title: 'How sharp', help: 'How fast each sense fills up when there is something to notice.', rows: [
    ...SENSES.map((x) => ({ id: x[1], label: x[2], at: STATES.flatMap((s) => sense(s, x)), times: true, create: true, max: 4 })),
    { id: 'hearing', label: 'How far it hears', at: STATES.map(hearing), times: true, create: true, max: 3 },
  ] },
  { title: 'Hiding places', rows: [
    { label: 'Searches for them within', at: [ALIEN, 'Attribute/Hiding/hiding_search_radius'], min: 0, max: 40, step: 0.5, unit: 'm' },
    { label: 'Hears you in one within', at: [ALIEN, 'Attribute/Hiding/hiding_hearing_range'], min: 0, max: 40, step: 0.5, unit: 'm' },
    { label: 'Ignores those it searched, within', at: [ALIEN, 'Attribute/Hiding/hiding_post_search_exclusion_radius'], min: 0, max: 40, step: 0.5, unit: 'm' },
  ] },
  ...STATES.map((s) => ({ title: s[2], rows: [
    ...SENSES.map((x) => ({ label: x[2], at: sense(s, x)[0], min: 0, max: 10, step: 0.05 })),
    { label: 'Hears as far as', at: hearing(s), min: 0, max: 200, step: 1, unit: 'm' },
    { label: 'Eyes', at: [ALIEN, `Attribute/Senses/${s[0]}/viewcone_set_${s[1]}`], choices: { VIEWCONESET_STANDARD: 'Its own', VIEWCONESET_HUMAN: "A person's", VIEWCONESET_SLEEPING: 'Asleep', VIEWCONESET_NONE: 'Blind' } },
  ] })),
];
const cone = (type, title, help) => ({ title, help, rows: [['Length', 'Sees as far as', 100, 'm'], ['HorizontalAngle', 'Width', 180, '°'], ['VerticalAngle', 'Height', 180, '°'], ['StanceEffectLower', 'When you crouch', 1, '', 'How much of you it still notices. 1 is all'], ['ExposureEffectLower', 'When you are mostly covered', 1, '', 'How much of you it still notices. 1 is all'], ['SmokeLengthModifier', 'Through smoke', 1, '', 'What is left of the distance']]
  .map(([w, label, max, unit, help]) => ({ label, help, unit, at: [EYES, `ViewconeSet/ViewconeSettings/ViewconeSetting[ViewconeSettings_type=${type}]/${w}`], min: 0, max, step: max > 1 ? 1 : 0.01 })) });

// ---------- difficulty: added to the numbers above
const level = (d) => {
  const at = (w) => [`DIFFICULTYSETTINGS/${d}.BML`, `DifficultySetting/${w}`], c = (w) => at(`Alien/AlienConfig/${w}`), s = (w) => at(`NPC_Generic/ALIEN/Senses/${w}`), n = (label, a, max, unit, more) => ({ label, at: a, min: -max, max, step: max > 20 ? 1 : max > 5 ? 0.5 : 0.05, unit, ...more });
  return [
    { title: 'Added to the hunt', rows: [
      n('Distance it keeps from you: first time', c('near_target_exclusion_radius_first_stalk_max_modifier'), 40, 'm'), n('Distance it keeps from you: later', c('near_target_exclusion_radius_subsequent_stalk_max_modifier'), 40, 'm'),
      n('Distance it keeps from your goal', c('near_objective_exclusion_radius_first_stalk_max_modifier'), 40, 'm'), { ...n('Menaces before it leaves', c('max_menaces_modifier'), 10), step: 1 },
      n('Pause between two menaces', c('menace_cool_down_time_modifier'), 60, 's'), n('Time it stays in the vents', c('backstage_area_sweep_role_timeout_modifier'), 180, 's'), n('Time until it sets a trap', c('backstage_area_sweep_killtrap_time_modifier'), 60, 's'),
    ] },
    { title: 'Added to its senses', rows: [
      n('Sight', s('visual_sense_activation_modifier'), 2), n('Hearing: movement', s('movement_sound_sense_activation_modifier'), 2), n('Hearing: weapons', s('weapon_sound_sense_activation_modifier'), 2), n('Noticing your flashlight', s('flash_light_sense_activation_modifier'), 2), n('How far it hears', s('max_hearing_distance_modifier'), 50, 'm'),
    ] },
    { title: 'Damage', rows: ['dealt', 'received'].map((x) => ({ label: x === 'dealt' ? 'Damage it does' : 'Damage it takes', help: '1 is normal', at: at(`NPC_Generic/ALIEN/General/damage_${x}_scalar`), min: 0, max: 5, step: 0.05 })) },
  ];
};

// ---------- its habits: whole parts of its behaviour, on or off
function habits() {
  const want = (m) => Trees.at(Trees.find('ConditionHasMotivation', { MotivationType: m }, 'alien_behave')), may = (...a) => Trees.at(a.flatMap((AlienAction) => Trees.find('ConditionAlienIsAllowed', { AlienAction }))), goes = (f, file) => Trees.at(Trees.find('ReferencedBehavior', { ReferenceFilename: f }, file));
  const off = (label, help, at) => ({ label, help, at, off: 'failure' }), numbers = (list, attr) => Trees.at(list.filter((s) => Number(s.node.attrs[attr]) > 0), attr);
  const timer = (t) => numbers(['DecoratorTimer', 'ActionStartTimer'].flatMap((c) => Trees.find(c, { TimerType: t })), 'Time');
  return [
    { title: 'What it does', rows: [
      off('Prowls around you', 'Off: it no longer roams your part of the level by itself', want('STALK_MOTIVATION')),
      off('Notices sights and sounds', 'Off: it does not turn to what it half saw or heard', want('SUSPECT_TARGET_RESPONSE')),
      off('Investigates suspicious things', 'Noisemakers, open doors, bodies', want('SUSPICIOUS_ITEM')),
      off('Searches when it lost you', 'Off: once out of its sight, you are forgotten', want('SEARCH_SYSTEMATIC')),
      off('Checks hiding places', 'Lockers, and under tables and beds', want('PLAYER_HIDE')),
    ] },
    { title: 'How it fights', rows: [
      off('Strikes', 'Off: it hunts and chases you, but its claws do nothing. Traps still kill', Trees.at(Trees.find('ActionMeleeAttack').filter((s) => s.file !== 'alien_target_is_npc'))),
      off('Respects weapons', 'Off: it charges at you even when you aim a flamethrower', goes('alien_threat_aware', 'alien_behave')),
      off('Flees when it is hurt', 'Off: fire and bombs no longer drive it into the vents', want('SHOT_MOTIVATION').concat(goes('Alien_HitAndRun'))),
      off('Goes around you through vents', 'Off: it comes straight at you', may('WILL_FLANK')),
      off('Sets traps in vents', 'Off: no more death from above', may('WILL_KILLTRAP')),
      off('Waits in ambush after fleeing', '', may('WILL_AMBUSH')),
    ] },
    { title: 'How it reacts', rows: [
      { label: 'Stays alert for', help: 'After an attack or a search', at: timer('HEIGHTENED_SENSES'), times: true, max: 5 },
      { label: 'Threatens before it attacks', help: 'The longest standoff with a weapon it fears', at: timer('THREAT_AWARE_TIMEOUT'), times: true, max: 3 },
      { label: 'Keeps chasing for', at: timer('ATTACK_KEEP_CHASING'), times: true, max: 5 },
    ] },
    { title: 'For looking around', rows: [{ label: 'Does nothing at all', help: 'It stands where it is. Uses a test switch the makers left in', on: 'True', at: Trees.at(Trees.find('ConditionDebugMenuLinkTest', { In_Game_Menu_Text: 'Disable All Aliens' }, 'alien_behave'), 'DefaultBehaviour') }] },
  ];
}

(async () => {
  await Trees.load().catch(() => {}); // DryDockTune says what is wrong
  const speed = (list, label, help) => ({ label, help, at: [0, 1, 2, 3].map((i) => [ALIEN, `Attribute/Locomotion/SteeringControls/${list}/steeringBoundary[${i}]@linearVelocity`]), times: true, max: 2.5 });
  DryDockTune({ title: 'Alien', pages: [
    { name: 'The hunt', intro: 'The levels switch between twelve setups for the Alien. These change all of them together: ×1 is how the game came.',
      presets: [
        { name: 'Original', values: {} },
        { name: 'Breathing room', help: 'It keeps its distance, leaves sooner and rests longer', values: { near: 1.6, goal: 1.5, menaces: 0.5, rest: 2, trap: 1.5, vent: 1.5 } },
        { name: 'Shadow', help: 'Mostly in the vents, but always near you, with many traps', values: { rest: 2.5, far: 0.4, trap: 0.3, ambush: 2, menaces: 0.7 } },
        { name: 'On your heels', help: 'Close to you and to where you have to go', values: { near: 0.5, goal: 0.5, area: 0.7, menaces: 1.75, rest: 0.6, vent: 0.6 } },
        { name: 'Relentless', help: 'It hardly ever leaves', values: { near: 0.3, goal: 0.3, area: 0.7, menaces: 4, cool: 0.5, rest: 0.25, trap: 0.5, vent: 0.4 } },
      ], groups: hunt },
    { name: 'Habits', intro: 'Whole parts of its behaviour. Each one is a change to its behaviour trees, which you can see on that page.', groups: habits() },
    { name: 'Crawling', draw: Crawling.draw },
    { name: 'Fighting', draw: Fighting.draw },
    { name: 'Senses', groups: senses },
    { name: 'Eyes', intro: 'It has four fields of view. It shares these eyes with the people who have none of their own.', groups: [cone('Focused', 'Straight ahead', 'What it looks at.'), cone('Normal', 'In front'), cone('Peripheral', 'From the corner of its eye'), cone('Close', 'Right beside it')] },
    { name: 'Body', groups: [
      { title: 'Health', rows: [{ label: 'Health', at: [ALIEN, 'Attribute/Health/Max_Health'], min: 100, max: 50000, step: 100 }, { label: 'Heals each second', at: [ALIEN, 'Attribute/Health/Health_Regeneration_Rate'], min: 0, max: 5000, step: 10 }] },
      { title: 'Strength', rows: [{ label: 'Damage of a blow', at: [ALIEN, 'Attribute/Attack/Melee_Damage/Damage_From_Hit'], min: 0, max: 1000, step: 5 }] },
      { title: 'Speed', help: 'Its movements are animations, so large changes may look odd.', rows: [speed('steeringBoundaryData', 'Upright'), speed('crouchedSteeringBoundaryData', 'Low, in tight places')] },
    ] },
    { name: 'By difficulty', intro: 'The game adds these to the numbers of the other pages. Hard is the base, so there they are 0.', pick: { label: 'Difficulty', options: LEVELS, groups: level } },
    { name: 'Each setup', intro: 'The same numbers as on the first page, for one setup at a time. What a setup leaves open comes from the one it builds on.', pick: { label: 'Setup', options: SETUPS, groups: setup } },
    { name: 'Behaviour trees', draw: async (box, tools) => { try { const { mine } = await drydock.files.tree(Trees.FILE, 'DIR'); Trees.reset(mine); Trees.draw(box, tools); } catch (e) { tools.fail(e); } } },
  ] });
})();
