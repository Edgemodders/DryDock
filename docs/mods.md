---
title: Mods
---
# Make a Node mod

A page can only show things. A **Node mod** is a program: it can watch the game all the time, keep files, and use anything Node.js offers. An app can have a page, a mod, or both that talk to each other.

A mod is a folder in `%APPDATA%\drydock-host\apps`, like [an app](apps.html). This one warns you when your health is low.

`low-health/drydock-app.json`:

```json
{
  "id": "low-health",
  "name": "Low health",
  "version": "1.0.0",
  "description": "Warns you when your health drops below 30%.",
  "main": "mod.mjs"
}
```

`low-health/mod.mjs`:

```js
import { game, notify } from 'drydock';

let warned = false;
game.on('update', (g) => {
  if (!g?.player) return; // no level is running
  const share = g.player.health / g.player.healthMax;
  if (share < 0.3 && !warned) {
    warned = true;
    notify(`Health is down to ${Math.round(share * 100)}%`, { title: 'Medical', tone: 'danger' });
  }
  if (share > 0.4) warned = false;
});
```

Then open the **Mod Manager** from the DryDock button and turn the mod on. When you save a file, the mod starts again by itself.

## What a mod can use

`import { game, files, page, notify, mod } from 'drydock'`

| Call | What it does |
|---|---|
| `game.now` | The newest reading: [what the game tells](apps.html#what-the-game-tells). `null` while the game is not there |
| `game.on('update', fn)` | Calls `fn(game)` four times a second |
| `game.on('state', fn)`, `game.on('level', fn)` | Calls `fn(now, before)` when it changes |
| `notify(text, { title, tone, seconds })` | A short message at the top of the screen, seen while playing. `tone` is `ok`, `warn` or `danger` |
| `page.send(data)` | Sends something to the mod's own page, which gets `{ event: 'mod', data }` |
| `page.on(fn)` | Calls `fn(data)` with what the page sent with `drydock.send(data)`. What it sent while the mod was still starting waits for this |
| `page.open()`, `page.close()` | Opens or closes the mod's window |
| `files.get`, `files.set` ... | [Changes the game's settings](files.html), from its next start |
| `mod.id`, `mod.folder`, `mod.data` | Its id, its files, and a folder for what it saves |
| `console.log`, `console.error` | Go to the log in the Mod Manager, and to `mods.log` |

A mod reads the running game, and can change its settings files. It cannot do anything in the running game yet.

## A HUD

Give a window `"hud": true` and it shows while you play. The mouse goes through it, so it has no buttons. Leave the page's background empty and use a `dd-panel` for the parts that need one.

```json
"window": { "page": "index.html", "width": 260, "height": 80, "anchor": "bottom-right", "x": 24, "y": 24, "hud": true }
```

## What happens when a mod goes wrong

Each mod has its own process, so nothing it does can take the game, DryDock or another mod with it.

- **It crashes:** the Mod Manager shows the error and the line. If it had run for more than 30 seconds, it starts again.
- **It hangs:** after 12 seconds the Mod Manager says that it does not answer. Restart it or turn it off there.
- **It prints too much:** more than 100 lines in a second are left out.

## Trust

A Node mod can read and change anything on the PC, like any program. So a mod that did not come with DryDock stays off until you turn it on in the Mod Manager. Turn on only what you trust.
