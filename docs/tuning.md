---
title: Change the game
---
# Change the game

Four apps change how the game plays. Open them from the DryDock button. **The game reads its settings when it starts**, so a change counts from the next start.

| App | What it changes |
|---|---|
| **Alien** | How close it stays, how long it hunts and rests, what it hears and sees, its health and speed, what each difficulty adds, its habits, and its behaviour trees step by step |
| **Resources** | How often levels hide ammo, fuel and parts, how much one find gives, and how much you can carry |
| **Ammo** | Endless ammo for the weapons you pick, how fast fuel burns, and how much ammo you can carry |
| **Weapons** | Damage to people, androids and the Alien, reach, spread, and how long things stun or blind |

A small line on each slider marks how the game came. The arrow beside a row puts that one value back, and **Put originals back** all of the app's.

## The Alien

- **The hunt** is the place to start. Pick a style, such as *Breathing room* or *Relentless*, and change it from there.
- **Habits** turns whole parts of its behaviour off: searching, checking lockers, traps in vents, respect for your flamethrower.
- **Senses**, **Eyes** and **Body** are its numbers. **By difficulty** is what the game adds to them at each difficulty.
- **Each setup** has the numbers of the first page for one of the twelve setups that the levels switch between.
- **Behaviour trees** shows how it decides, in plain words. Pick a step to change its numbers, or to skip it.

## Your files are safe

- DryDock keeps the original of every file it changes, in `%APPDATA%\drydock-host\game-files`.
- Turn an app off in the Mod Manager and its changes leave the game's files. Turn it on and they are back.
- If another tool or Steam changes a file, DryDock takes that version as the new original and puts your changes into it.
- **Before you remove DryDock**, use **Put originals back** in each app. If you forgot, let Steam verify the game's files.

These apps do not touch your saves. Things already hidden in a level you started stay as they are.

## Try it without risking your campaign

The game saves by itself at checkpoints, also while you try something out. To prevent that, open the DryDock button in the main menu and press **Stop saving** before you load your game.

- The game goes on as if it had saved, but nothing is written: no checkpoints, no progress, no settings, and nothing in the Steam Cloud. Loading still works.
- The button says **NO SAVE** meanwhile, and a short message tells you when a save was kept back.
- It lasts until you close the game. The next time, the game saves as usual.
- **Before you press Save again, load your last real save.** Otherwise the next checkpoint keeps what you did meanwhile.
- The game's own list may show saves that were never written, until you start it again.

> Checked against the game's own code, but not yet in play. Until someone has seen it hold in a real level, back up your saves first.

> These apps are checked against the real files, but not yet played with. Tell us what feels wrong.

Making a mod that does this? See [Change the game from a mod](files.html). The formats of these files are known from [OpenCAGE](https://github.com/MattFiler/OpenCAGE), which can change far more than this.
