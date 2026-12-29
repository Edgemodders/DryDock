'use strict';
const at = (address) => ['CHALLENGES', address];
const MAPS = { // in the order of the game's packs; the objectives as the game shows them
  CHALLENGEMAP16: ['The Basement', 'Collect 2 crew cards', 'Delete the system data', 'Lock down the stairwell'],
  CHALLENGEMAP4: ['Severance', 'Delete the server records', 'Disable the camera system', 'Seal the window shutters'],
  CHALLENGEMAP5: ['Scorched Earth', 'Save the civilian', 'Collect Lingard’s research files', 'Hack the exit to Lab B'],
  CHALLENGEMAP11: ['Loose Ends', 'Collect Nostromo log data', 'Lock down the security junction', 'Disrupt communications'],
  CHALLENGEMAP7: ['Reoperation', 'Collect medical supplies', 'Lock down the area', 'Hack the door to the MRI room'],
  CHALLENGEMAP9: ['Crawl Space', 'Find the engineer’s report', 'Collect medical supplies', 'Vent the gas'],
  CHALLENGEMAP3: ['Overrun', 'Collect ID tags', 'Find the camp manifest', 'Secure the camp'],
  CHALLENGEMAP12: ['Damage Control', 'Collect prisoner tags', 'Secure the armory', 'Collect the visitor registry data'],
  CHALLENGEMAP14: ['The Package', 'Disable the surveillance cameras', 'Collect Taylor’s message', 'Set off the alarm to lure the Alien'],
  CHALLENGEMAP1: ['Blast Seat', 'Update Waits on your progress', 'Set off the evacuation alarm', 'Collect the survivor’s report'],
};
const objective = (map) => (title, i) => ({ title, rows: [
  { label: 'Score at the start', at: at(`${map}.${i + 1}.score`), min: 500, max: 50000, step: 50 },
  { label: 'Zero after about', at: at(`${map}.${i + 1}.time`), min: 1, max: 60, step: 0.1, unit: 'min' },
] });
const times = (label, address, help) => ({ label, help, at: at(address), times: true, min: 0.5, max: 10, step: 0.5 });

DryDockTune({ title: 'Challenges', pages: [{
  name: 'All challenges',
  intro: 'In a survivor challenge, each objective’s score runs down from the start. At zero you have lost it. A change counts from the next start of the game. While DryDock changes the game’s files, your scores are not sent to the online leaderboards.',
  presets: [
    { name: 'Original', values: {} },
    { name: 'More time', help: 'Twice the time, the same scores', values: { time: '2' } },
    { name: 'Much more time', help: 'Five times the time, the same scores', values: { time: '5' } },
    { name: 'No countdown', help: 'The scores stay as they are at the start', values: { still: 'yes' } },
  ],
  groups: [
    { title: 'The ten challenges', help: 'What you set for one challenge on the other page goes before the time and the score here.', rows: [
      { ...times('Time', 'all.time', 'How long until a score is zero. Salvage challenges follow it too.'), id: 'time' },
      { ...times('Score', 'all.score', 'More points at the start. The time stays the same.'), id: 'score' },
      { label: 'No countdown', help: 'The scores never run down, whatever the times say. Not for Salvage challenges.', at: at('all.still'), on: 'yes', id: 'still' },
    ] },
    { title: 'Salvage challenges', help: 'These have ten tasks one after another. Here only the pace of the countdown can change.', rows: [
      times('Safe Haven: time', 'SALVAGEMODE1.time'), times('Lost Contact: time', 'SALVAGEMODE2.time'),
    ] },
  ],
}, {
  name: 'One challenge',
  pick: { label: 'Challenge', options: Object.fromEntries(Object.entries(MAPS).map(([map, [name]]) => [map, name])), groups: (map) => MAPS[map].slice(1).map(objective(map)) },
}] });
