---
title: Change the game from a mod
---
# Change the game from a mod

The game keeps its numbers in settings files (`DATA\**\*.BML`). An app or a Node mod can change them. It never writes a file: it names values, and DryDock puts the values of every active mod into the originals. When a mod is turned off or removed, its changes are gone. If two mods change the same value, the later one in the alphabet wins, and a player's own mods win over DryDock's apps.

The game reads these files when it starts, so say so to the player. While any mod changes them, challenge scores stay off the online leaderboards.

## The calls

A page has them as `drydock.files`, a Node mod as `import { files } from 'drydock'`. All of them answer with a promise.

| Call | What it does |
|---|---|
| `files.get({ file: [addresses] })` | For each address `{ original, own, mine, now }`. `mine` is your change, `now` what it comes to, `own` is false when the file takes the value from its template. `original` is `null` when there is no such value |
| `files.set({ file: { address: value } })` | Changes values. `null` takes a change back. If one of them is wrong, none is kept |
| `files.reset()` | Takes all of your changes back |
| `files.status()` | `{ found, changes, waiting, restart, problems }`. `restart`: the running game read the files before your change. A page also gets `{ event: 'files', files }` when it changes |
| `files.tree(file, address)` | `{ tree, mine }`: a part of a file as `{ name, attrs, text, kids }`, to look around in it |
| `files.loot()` | `{ items, mine }`: what the levels hide |

```js
await drydock.files.set({
  'CHR_INFO/ATTRIBUTES/ALIEN.BML': { 'Attribute/Health/Max_Health': 8000 },
  'GBL_ITEM.BML': { 'item_database/objects/ammo[name=bolt]@stack_limit': '*2w' },
  LOOT: { 'scrap.count': 1.5 },
});
```

- **A file** is named from the `DATA` folder.
- **An address** is a path of elements. `[3]` picks the fourth of a name, `[name=bolt]` one by an attribute or by the text inside it, and `@stack_limit` at the end is an attribute.
- **A value** must be of the same kind as the original. `'*2'` is twice the original, and `'*2w'` rounds it to a whole number.
- **`LOOT`** is not a file: `<item>.count` is how often levels hide it, `<item>.amount` how much one find gives, from 0 to 20.
- **`CHALLENGES`** is not a file either. `all.time` and `all.score` are multiples (`'*2'`, from 0.25 to 10), and `all.still: 'yes'` stops the countdown. `CHALLENGEMAP9.1.score` and `CHALLENGEMAP9.1.time` are the first objective's score and minutes in that map, and go before `all`. `SALVAGEMODE1.time` is a multiple.
- **In a behaviour tree** (`BINARY_BEHAVIOR/_DIRECTORY_CONTENTS.BML`), `@skip` on a step with `failure` or `success` leaves it out with that result.

Useful files: `ALIENCONFIGS` (the Alien's setups), `DIFFICULTYSETTINGS`, `CHR_INFO/ATTRIBUTES` (every kind of character), `VIEW_CONE_SETS` (what they see), `WEAPON_INFO/AMMO` and `GBL_ITEM.BML`.

## A window of settings in a few lines

Allow `drydock://ui` for scripts, as in [Make an app](apps.html), and describe your settings. This makes the same window as DryDock's own apps, with the originals marked and a way back:

```html
<script src="drydock://ui/drydock-ui.js"></script>
<script src="drydock://ui/drydock-tune.js"></script>
<body>
<script>
  DryDockTune({ title: 'Tough androids', pages: [{ name: 'Androids', groups: [{ title: 'Health', rows: [
    { label: 'Health', at: ['CHR_INFO/ATTRIBUTES/ANDROID.BML', 'Attribute/Health/Max_Health'], min: 100, max: 20000, step: 100 },
  ] }] }] });
</script>
```

| In a row | What it does |
|---|---|
| `label`, `help` | What it says |
| `at` | `[file, address]`, or a list of them that change together |
| `min`, `max`, `step`, `unit` | A number with a slider. Typing may go beyond its ends |
| `times: true` | A multiple of the originals, for a list of different numbers. `whole: true` rounds |
| `on: 'x'`, `off: 'x'` | A switch: writes `x` when it is turned on, or off |
| `choices: { value: 'Name' }` | A list to pick from |

A page can also have an `intro` and `presets`: `[{ name, help, values: { rowId: value } }]`, for rows with an `id`.
