---
title: Apps
---
# Make an app

An app is a folder with two files. Put it in `%APPDATA%\drydock-host\apps` (the Mod Manager has a button that opens it). DryDock notices it at once, and loads the page again when you save a file. For code that runs all the time, add a [Node mod](mods.html).

`apps/hello/drydock-app.json`:

```json
{
  "id": "hello",
  "name": "Hello",
  "description": "Says where you are.",
  "window": { "page": "index.html", "width": 360, "height": 160, "anchor": "top-left", "x": 40, "y": 40 }
}
```

`apps/hello/index.html`:

```html
<!doctype html>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' drydock://ui; style-src 'unsafe-inline' drydock://theme">
<script src="drydock://ui/drydock-ui.js"></script>
<dd-window title="Hello">
  <dd-panel label="Location"><dd-readout id="level" label="Level"></dd-readout></dd-panel>
</dd-window>
<script>
  drydock.on((m) => {
    if (m.event === 'game') document.getElementById('level').setAttribute('value', m.game?.level || '-');
  });
</script>
```

The `Content-Security-Policy` line keeps the page from loading anything from the internet. Add what your app needs to it.

Sizes and places count on a screen 1080 high, whatever the real one is. `anchor` is `top-left`, `top`, `top-right`, `left`, `center`, `right`, `bottom-left`, `bottom` or `bottom-right`. `"open": true` opens the app the first time. `"hud": true` makes the window [a HUD](mods.html#a-hud).

## The UI kit

These follow the player's theme: `dd-window`, `dd-panel` (`label`), `dd-readout` (`label`, `value`, `tone`), `dd-meter` (`value` from 0 to 100, `tone`), `dd-button` (`active`, `disabled`) and `dd-select`. `tone` is `ok`, `warn` or `danger`. For your own CSS, use the [theme's values](themes.html), such as `var(--dd-accent)`.

For a drop-down menu, use `dd-select` and not a page's own `<select>`, whose list does not show in the game. It works the same way: `<dd-select><option value="near" selected>Near</option><option value="far">Far</option></dd-select>`, with `value`, `options` and the `change` event.

## What a page can use

| Call | What it does |
|---|---|
| `drydock.on(fn)` | Calls `fn` with every message below. The newest `state`, `window`, `game`, `saves`, `alien` and `xray` come at once |
| `drydock.state()` | The same as the `state` message, when you ask |
| `drydock.send(data)` | Sends something to this app's own Node mod |
| `drydock.close()` | Closes the window |
| `drydock.resize(400, 300)` | Changes the window's size |
| `drydock.roll(true)` | Rolls the window up to its title bar. A `dd-window` does this itself on a double-click |
| `drydock.pin(true)` | Keeps the window visible while the player plays |
| `drydock.files` | [Changes the game's settings](files.html) |

| Message | What it holds |
|---|---|
| `{ event: 'state', state }` | `connected`, `screen`, `stats` (frame rate, and what the overlay costs), `theme`, `blink`, `version` |
| `{ event: 'game', game }` | What the game is doing (below), four times a second. `null` when the game is gone |
| `{ event: 'shown', input, all }` | `input`: the windows have the mouse and keyboard. `all`: not only the pinned ones show |
| `{ event: 'mod', data }` | What this app's Node mod sent |
| `{ event: 'window', pinned, rolled }` | This window was pinned or let go, rolled up or down |
| `{ event: 'saves', saves }` | The switch that keeps the game from saving: `held` (nothing is written now), `wanted`, `kept` (how many saves were kept back), `last` and `problem` (why there is no switch, or empty). `null` without the game |
| `{ event: 'alien', alien }` | The orders of the Test Bench: `on`, `left` (seconds), `feet`, `rustle`, `safe`, `rise`, `notice` (what others notice of the player: 0 all, 1 only what they hear or feel, 2 nothing), `androids` (whether it attacks them), `where` (0 floor, 1 ceiling, 2 wall), `high` (how far it is on its way there, 0 to 1), `jump` (1 waits to jump up, 2 in the air), `bring` (it is being brought to the player) and `said` (what came of it), `problem`, and `here` with what the Alien does now. `null` without the game |
| `{ event: 'xray', set, xray }` | For built-in apps. `set`: what the player chose for the X-ray: `enabled`, `key` (a Windows key code, 0 none), `pad` (XInput's buttons, 0 none), `hold`, `seconds` (one battery) and `free`. `xray`: `on`, `none` (pressed without a battery), `charge` (0 to 1), `batteries` (-1: not known), `aliens`, `listens` (`key`, `pad` or nothing), `heardKey`, `heardPad` and `problem`; null without a game |
| `{ event: 'theme', id, css }` | Another theme. The UI kit uses it for you |

## What the game tells

Reading only: nothing in the game changes.

```json
{
  "release": "Steam", "state": "playing", "level": "PRODUCTION/BSP_TORRENS", "time": 812.4, "speed": 1,
  "player": { "x": 12.31, "y": -3.02, "z": 48.77, "health": 62, "healthMax": 100, "light": 1,
              "crouched": true, "hiding": false, "inVent": false, "torch": true },
  "others": 3,
  "alien": { "distance": 11.8, "inVents": true, "menace": 0.42 }
}
```

- `state` is `starting`, `menu`, `loading`, `playing`, `game over`, `restarting`, `leaving` or `unknown`.
- `player` and `others` are only there while a level runs, and `alien` only while there is one. Always check.
- `light` is 0 (dark), 1 (partly lit) or 2 (fully lit), and -1 without a light meter. `menace` runs from 0 to 1, and is -1 when not known. `y` is up.
- The Steam, GOG and Epic releases are known. With any other `AI.exe`, no `game` messages come.

The addresses behind this come from [OpenCAGE](https://github.com/MattFiler/OpenCAGE) (MIT), whose author found them. **They are checked against the game's file and in tests, but not yet in a running level.**

## Rules

A page cannot open other pages or read files outside its folder, and it runs in Chromium's sandbox. Only the built-in apps can open other apps, change the theme or keep the game from saving.
