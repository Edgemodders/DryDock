---
title: Change the game
---
# Change the game

Five apps change how the game plays. Open them from the DryDock button. **The game reads its settings when it starts**, so a change counts from the next start.

| App | What it changes |
|---|---|
| **Alien** | How close it stays, how long it hunts and rests, what it hears and sees, its health and speed, what each difficulty adds, its habits, and its behaviour trees step by step |
| **Resources** | How often levels hide ammo, fuel and parts, how much one find gives, and how much you can carry |
| **Ammo** | Endless ammo for the weapons you pick, how fast fuel burns, and how much ammo you can carry |
| **Weapons** | Damage to people, androids and the Alien, reach, spread, and how long things stun or blind |
| **Challenges** | The survivor challenges: what each objective is worth, and how long until its score has run down |

A small line on each slider marks how the game came. The arrow beside a row puts that one value back, and **Put originals back** all of the app's.

## The Alien

- **The hunt** is the place to start. Pick a style, such as *Breathing room* or *Relentless*, and change it from there.
- **Habits** turns whole parts of its behaviour off: searching, checking lockers, traps in vents, respect for your flamethrower.
- **Crawling** lets it go down on all fours at times and creep on without a sound. This page changes no files: it works at once, while DryDock runs. [How to use it](library.html#alien).
- **Fighting** lets it attack androids, and says whether a shotgun stuns it, how often and for how long. It changes no files either.
- **Senses**, **Eyes** and **Body** are its numbers. **By difficulty** is what the game adds to them at each difficulty.
- **Each setup** has the numbers of the first page for one of the twelve setups that the levels switch between.
- **Behaviour trees** shows how it decides, in plain words. Pick a step to change its numbers, or to skip it.

## Your files are safe

- DryDock keeps the original of every file it changes, in `%APPDATA%\drydock-host\game-files`.
- Turn an app off in the Mod Manager and its changes leave the game's files. Turn it on and they are back.
- If another tool or Steam changes a file, DryDock takes that version as the new original and puts your changes into it.
- **Before you remove DryDock**, use **Put originals back** in each app. If you forgot, let Steam verify the game's files.

These apps do not touch your saves. Things already hidden in a level you started stay as they are.

## Scores and leaderboards

Challenge scores go to online leaderboards that everyone shares. A score made with changed rules does not belong there, so DryDock keeps yours off them while any app or mod changes the game's files. This is for all of them, not only the Challenges app: endless ammo helps in a challenge too.

- A short message tells you when a score was not sent. You can still look at the leaderboards.
- To compete again, use **Put originals back** in every app you used, or turn those apps off, and restart the game.
- While **Stop saving** is on, no score is sent either, and none after an order from the Test Bench until you close the game.

> Tested on the Steam release's own code, but not yet in play. The Epic release should work the same way, and GOG has no such leaderboards. It needs DryDock to be running: if you quit it from the tray before you start a challenge, nothing holds the score back.

## Try it without risking your campaign

The game saves at the save stations, and also by itself: a checkpoint when the story moves on, and your progress and settings. To prevent that while you try something out, open the DryDock button in the main menu and press **Stop saving** before you load your game.

- The game goes on as if it had saved, but nothing is written: nothing from a save station, no checkpoints, no progress, no settings, and nothing in the Steam Cloud. Loading still works.
- The button says **NO SAVE** meanwhile, and a short message tells you when a save was kept back.
- It lasts until you close the game. The next time, the game saves as usual.
- **Before you press Save again, load your last real save.** Otherwise the next save keeps what you did meanwhile.
- The game's own list may show saves that were never written, until you start it again.

> The switch works in the real game: in a level it kept back checkpoints and progress. What the game loads after you die with it on is not known yet, so back up your saves if you care about them.

> Endless ammo and weapon damage work in the real game. The rest of these apps is checked against the real files, but not yet played with. Tell us what feels wrong.

Making a mod that does this? See [Change the game from a mod](files.html). The formats of these files are known from [OpenCAGE](https://github.com/MattFiler/OpenCAGE), which can change far more than this.
