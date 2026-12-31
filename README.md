<p align="center">
  <img src="docs/assets/brand/banner.png" alt="DryDock: A new modding platform and windowing system on top of the game. Build AI assisted apps, widgets and mods easily!" width="100%">
</p>

<p align="center">
  <a href="https://aliendrydock.ai/"><img src="docs/assets/brand/badges/docs.svg" alt="docs: read the docs"></a>
  <img src="docs/assets/brand/badges/status.svg" alt="status: 0.1.0 in development">
  <img src="docs/assets/brand/badges/game.svg" alt="game: Alien: Isolation">
  <img src="docs/assets/brand/badges/windows.svg" alt="Windows: 10 / 11">
  <a href="LICENSE"><img src="docs/assets/brand/badges/license.svg" alt="license: MIT"></a>
</p>

A windowed overlay for *Alien: Isolation* (PC) that runs its own apps on top of the game. It is to this game what [REDnode](https://github.com/Edgemodders/REDnode) is to Cyberpunk 2077.

**[Read the docs](https://aliendrydock.ai/)** &middot; [Library: every app](https://aliendrydock.ai/library.html) &middot; [Change the game](https://aliendrydock.ai/tuning.html) &middot; [Make an app](https://aliendrydock.ai/apps.html) &middot; [Make a theme](https://aliendrydock.ai/themes.html) &middot; [MUTHUR](https://aliendrydock.ai/muthur.html) &middot; [Design and plan](https://aliendrydock.ai/design.html)

> [!NOTE]
> **Status: 0.1.0 in development, not released yet.** Drawing, mouse, keyboard and themes work in the real game, also in VR with MotherVR; windows inside the headset are a later step. So do the tray app, the launcher button and the Mod Manager. Telemetry shows the real level, health, stance and light, and MUTHUR has written a first mod there with Claude. The readings of the Alien, Node mods, and the apps that change the Alien, loot and the challenges pass their tests outside the game. Endless ammo, weapon damage and the switch that keeps the game from saving work in it. Not tested in the real game yet: playing with the other changes, keeping scores off the leaderboards, and MUTHUR with OpenCode's models.

**F10** gives the mouse and keyboard to the windows, and F10 again gives them back to the game. Drag a window by its title bar, and double-click the bar to roll the window up. The pin keeps a window visible while you play.

| Folder | What it is |
|---|---|
| `plugin/` | The small part inside the game (32-bit C++, `DryDock.asi`): draws the windows, passes them the mouse and keyboard, reads what the game is doing, and can keep it from saving |
| `host/` | The tray app beside the game (Electron and Node): runs the apps, the Node mods and the themes |
| `ui/` | The UI kit: web components that follow the theme |
| `themes/`, `apps/` | The built-in themes and apps |
| `examples/` | A small Node mod to start from |
| `tests/` | A stand-in for the game, so all of this can be tested without it |
| `docs/` | The docs site |
| `tools/` | The download, the release scripts and the brand pictures |
| `tools/look/` | Looks into the game's files, and what we know of them |
| `nexus/` | The Nexus Mods page |

## Try it without the game

```bat
cd host
npm install
npm run window
```

The apps open as ordinary windows on the desktop. Saving a file in `themes/` changes every open window at once. `npm install` may leave out the Electron program itself; if `npm run window` complains, run `node node_modules/electron/install.js` once.

To use this copy with the game, start `Start DryDock.cmd`. Its icon appears beside the Windows clock. The game needs the plugin and its loader: see [Install](docs/install.md).

## Build and test

Needs Visual Studio Build Tools 2022 with C++, and Node 22 or newer. Run `build.bat` from Command Prompt or PowerShell, not Git Bash.

| Command | What it does |
|---|---|
| `plugin\build.bat` | Builds `plugin\build\DryDock.asi` and the test programs |
| `plugin\build\game_test.exe` | Checks the game reader against a made-up `AI.exe` |
| `plugin\build\saves_test.exe [<AI.exe>]` | Checks the switch that keeps the game from saving, and that scores stay off the leaderboards, with a made-up `AI.exe`. With the real one it also runs the game's own save queue, in the test's memory only |
| `plugin\build\alien_test.exe [<AI.exe>]` | Checks the orders for the Alien (Test Bench) with a made-up `AI.exe`. With the real one it also runs the game's own crouch, stand and attack code, in the test's memory only |
| `plugin\build\xray_test.exe [<empty folder>] [<AI.exe>]` | The X-ray: when it shows and what it costs, and the picture, drawn without a graphics card and saved in the folder. With the real `AI.exe` it also runs the game's own code for the batteries, in the test's memory only |
| `cd host` and `npm test` | The host's own tests |
| `node tests\run.mjs <empty folder>` | The stand-in game, the plugin and the host together; saves pictures. Add `input` for mouse and keyboard (only messages to its own hidden window), and `srgb`, `msaa`, `plain`, `4k`, `theme=terminal` or `loader=<dll>` for those cases |
| `node tests\mods.mjs <empty folder>` | Node mods, notices, hot reload and the Mod Manager, with a made-up game. Needs no graphics card |
| `node tests\bench.mjs <empty folder>` | The Test Bench: what each button asks for, and what the window shows, with a made-up game. Needs no graphics card |
| `node tests\xray.mjs <empty folder>` | The same for the X-ray's window, and that the game is told what the player set. Needs no graphics card |
| `node tests\update.mjs build\release\game <empty folder>` | The download updates itself: from the message to the new version running, with a stand-in for GitHub and a made-up game. Needs the download (below), but no graphics card or internet |
| `node tests\apps.mjs <the game's folder> <empty folder>` | The Alien, Resources, Ammo, Weapons and Challenges apps on a copy of the real settings files: every value they use, and all originals back byte for byte. It only reads in the game's folder |
| `cd tools`, `npm ci`, `node release\claude-sdk.mjs` | Puts Anthropic's SDK into MUTHUR. Without it, MUTHUR cannot use Claude in this copy; the download always has it |
| `node tests\muthur.mjs <empty folder>` | MUTHUR from the first key to a running mod, with stand-ins for Claude, OpenCode and the game. Needs the SDK, but no graphics card, key or internet |
| `node tools\nexus\check.mjs` | Tests the Nexus upload against a stand-in for Nexus |
| `cd tools`, `npm ci`, `node release\package.mjs` | Builds the download, `build\release\DryDock-<version>.zip`, and the same without the updater for Nexus Mods, `-nexus.zip` |
| `node tests\packaged.mjs build\release\game <empty folder>` | Checks that download: the plugin starts `DryDock.exe`, which closes after the game |
| `host\node_modules\electron\dist\electron.exe tools\brand\render.cjs` | Draws the brand pictures and icons again |

`run.mjs` and `packaged.mjs` need a real graphics card and `apps.mjs` needs the game, so GitHub does not run them.

## Release

1. The version is in `host/package.json`, `plugin/src/drydock.hpp` and `ui/drydock-ui.js`; a test checks that they agree.
2. In `docs/changelog.md`, rename **Unreleased** to `## <version> (<date>)` and add a short `<!-- nexus ... -->` summary (`tools/release/notes.mjs` says how).
3. Name the version in the status line above and in `tools/brand/badges.json`, and draw the pictures again.
4. Run every test above, and test in the real game. Then run the **Release** workflow with **Make a release** ticked. From then on every DryDock out there offers the new version, within a day. For Nexus, see [nexus/README.md](nexus/README.md).

## Licence

MIT. What DryDock uses from others: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). DryDock is a fan project, not made or supported by Creative Assembly, SEGA or 20th Century Studios.
