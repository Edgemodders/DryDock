---
title: Design
---
# Design and plan

## The rule: a small core

The core does only what nothing else can: draw windows, pass input, run mods, apply themes, and talk to the game. Everything a player sees is an app built on it, the launcher included. A feature goes into the core only if two apps need it.

```
 DryDock host (64-bit, Electron and Node)        Alien: Isolation (32-bit, Direct3D 11)
 +-------------------------------------+         +---------------------------------------+
 | apps: launcher, manager, editor ... |  pipe   | DryDock.asi                           |
 | core: windows, themes, mods, link   |<------->| draws the windows before each Present |
 +-------------------------------------+         | input, reading; later: game calls     |
                                                 +---------------------------------------+
```

A crash in an app or in the host cannot take the game down: it is a separate program.

The host is a tray app. In the player's download the plugin starts it with the game (`--from-game`), and then it closes when the game does. Started by hand, it stays until you quit it from its icon.

## What comes over from REDnode

Sizes are REDnode's, in lines, to show what "small" has to beat.

| Part | REDnode | In DryDock | When |
|---|---|---|---|
| Pipe format, GPU pictures | - | Same format, new code for 32-bit Direct3D 11 | Done |
| Themes | 3, fixed in the code | Files anyone can add | Done |
| UI kit | 1,845 | A small kit that grows as apps need parts | Started |
| Launcher | 1,046 | An app: a button that opens a panel with the apps and themes | Done |
| Node mods, hot reload | `mods.js`, 603 | Yes: one process for each mod | Done |
| Mod Manager and log | 1,239 | One app: installed mods, on and off, details, log | Done |
| AI assistant | REDagent, 1,900 | An app, MUTHUR: writes, runs and fixes mods with you | Done |
| Settings files, originals kept | - | In the core, on a thread of its own. The Alien, Resources, Ammo, Weapons and Challenges apps use it | Done |
| Updates | - | In the core: looks at GitHub's releases when the player asks, or once a day with auto-update on (off to begin with), and puts a new version in after the game closes | Done, not used with a real release yet |
| Mod Editor | 1,587 | An app: edit a mod's files in the game, with templates | Step 8 |
| App hotkeys, saved window places | 291 + | Yes, small | Step 2 |

**Left out unless we find we need them:** map pins, in-world surfaces, spaces and solo mode, the sound tools, the save manager. The Cyberpunk-only parts (TweakDB, ink, quests, quickhacks, RTTI) do not apply.

## Steps

| Step | Result | State |
|---|---|---|
| 1. Draw | Live pages drawn over the game | **Works in the real game** (2026-12-27, 3840 x 2160, beside MotherVR and GRAND), and in VR with SteamVR on (2026-12-28, 2688 x 1344) |
| 2. Input | F10 gives the mouse and keyboard to the windows, and the game ignores them. Windows can be moved and pinned | **Works in the real game** (same test). App hotkeys wait until an app needs one |
| 3. Mods | The launcher button. Node mods run in their own process, read the game, and show notices and HUDs | **The button works in the real game** (2026-12-27), and so do the readings in Telemetry: level, position, health, stance and light (2026-12-28, a level without the Alien). The Alien's readings and Node mods are tested outside it |
| 4. Mod Manager | Mods on and off, their errors and their log | **Works in the real game** (same test) |
| 5. MUTHUR | An assistant in the game that writes, runs and fixes mods with the player | **Works in the real game** with Claude: it wrote a first mod there (2026-12-27). OpenCode's models are tested only with stand-ins |
| 6. Settings | Apps change the game's settings files: the Alien, loot, ammo, weapons and the survivor challenges. The originals are kept | **Endless ammo and weapon damage work in the real game** (2026-12-28). The rest is tested on copies of the real files, not yet played with |
| 7. Game commands (**now**) | Mods can change something in the game. First a switch that keeps it from saving, so a test cannot harm a campaign. **Next:** settings that count at once, without a restart | **The switch works in the real game** (2026-12-28): it kept back checkpoints and progress |
| 8. Mod Editor | | |
| 9. Headset | The same windows as SteamVR panels, so they show in MotherVR | |

## Mouse and keyboard

- **F10** gives them to the windows; F10 again gives them back to the game. After that only pinned windows stay visible. Until F10 is pressed for the first time, all windows show.
- The game has no DirectInput. It uses window messages, raw input and a few Windows calls (`GetAsyncKeyState`, `GetCursorPos`, `SetCursorPos`, `ClipCursor`, `ShowCursor`), so `plugin/src/input.cpp` covers exactly those, in memory only.
- A key that was held when the windows opened is still let go in the game, so nobody keeps walking.
- Switching to another program gives the input back at once. So does losing the host, or not hearing from it for three seconds: a killed host can take ten seconds to close its end of the pipe.
- **Controllers are not blocked:** the game still reacts to one while the windows are open. The game is not paused either.

## Talking to the game

The engine (CATHODE) has no list of its own functions to call by name, as Cyberpunk has. What we know of it comes from [OpenCAGE](https://github.com/MattFiler/OpenCAGE), whose runtime tools moved into its main, MIT-licensed repo in October 2026.

- **Built: reading.** `plugin/src/game_read.hpp` reads the level, the player and the nearest Alien four times a second, on the Steam, GOG and Epic releases, and changes nothing. An `AI.exe` it does not know is left unread.
- **Built: the no-save switch.** `plugin/src/saves.cpp` puts a jump at the start of up to 15 of the game's functions, before any of the game's code runs, and passes everything on until the switch is on. If one of them does not look as expected, none is changed and the launcher says why.
- **Built: honest leaderboards.** While DryDock changes the game's files, or the switch is on, a challenge score is not sent. When Steam has found the leaderboard, we tell the game that it failed, and the game takes its own way out. The host asks for it, and the plugin keeps to it until the game closes.
- **Built: orders for the Alien.** `plugin/src/alien.cpp` can make it crawl on the floor with silent footsteps (the owner has seen that in the game), draw it on the ceiling and let it drop from there (seen too), draw it on a wall, let it stand when it attacks, jump up to the ceiling with the game's own clip, flee to a vent, make it notice the player, and keep the player unnoticed (not yet seen). That last one is also the way to the setting for its awareness while it crawls. It works on the game's own thread, just before the game's own step for each character, with the game's own functions. Steam release only. The Test Bench (`apps/bench`) has the buttons. The mod it is for: at times when the Alien senses the player, it goes down by a chance and for a time that the player sets.
- **Built, not yet seen in the real game: Crawling, a page in the Alien app** (the owner's list). On or off, how often, how long, and its awareness while it crawls, from blind to as always. The host keeps it and tells the plugin when the game starts, as with the X-ray.
  - **When:** it creeps, stalks, searches or answers a suspicion, is on foot, and moves slower than 1.2 m/s. Then the dice are thrown once, and not again for 20 seconds, or 20 seconds after it is up. Its footsteps and body are silent meanwhile.
  - **Awareness:** each of its senses fills up slower by that share. At half or less, a sound that would alert it only makes it suspicious. It always feels damage, touch and flame.
- **Built, not yet seen in the real game: the grab from the ceiling** (the owner's idea, 2026-12-31). When the player is beneath an Alien on the ceiling, it attacks as it does from a vent. For now it is a switch in the Test Bench, with a way to live through it.
  - **How:** the game's own two clips, one on the player and one on the Alien, started from one place. In a vent the Alien is out of sight for the first second. Ours is not, so it crawls over the player in that second, while the player looks up, and joins its clip at the drop.
  - **The end:** a vent has a hole that the player is pulled through; a ceiling has none. So the player dies when the eyes get there, by the game's own damage. The game's vent also fades the screen to black at that moment; ours does not yet.
  - **If the owner likes it,** it becomes a setting on the Crawling page of the Alien app.
- **Built, not yet seen in the real game: Fighting, a second page like it** (the owner's list). It holds the androids' switch below, and the shotgun.
  - **Stunned by shotgun**: as always, on or off. **Cooldown on save**: one stun, and one more for each save station used, never two; loading gives it back. Without it, every hit stuns. **Stun duration** in seconds. A hit while it is down adds nothing.
  - **How:** the rules are in `plugin/src/stun.hpp`. The plugin keeps the shotgun's own part out of the Alien's stun gauge, and fills the gauge itself when the rules say so. The game's stun is one clip of 3.2 seconds. For a longer one it is started again, and for a shorter one it is ended as the game does it.
  - **To see in the game:** how the clip looks when it starts again, and whether anything comes between two of them.
- **The Alien attacks androids** (the owner's wish, 2026-12-29). Built as a switch in the Test Bench, and seen in the real game (2026-12-30: it attacked an android, and the animation looked right): androids are the Alien's enemies, not the other way round, and its attacks on people count for them. Facts in `tools/look/README.md`. Still to see: whether they die, and what they do meanwhile. It is now also a setting in the Alien app, on the page Fighting; neither switch turns the other off. For this test, **Bring it here** puts the Alien in front of the player, and has the level spawn its own when there is none. The first works in the real game; one that was hidden went straight back out of the level, because its behaviour still had the order to stay out. That order is now ended first, as the level's scripts do it (not yet seen).
- **Built, not yet seen in the real game: the X-ray** (the owner's wish, 2026-12-29). While a button is held, the screen goes dark, and the Alien's skeleton and outline show in bright green through walls, but not while it is in a vent or out of the level. The app is `apps/xray`.
  - **The picture** (`plugin/src/xray_draw.cpp`): the Alien's body is a table of 351 round pieces between its bones (`xray_body.hpp`), measured on the game's model. They are drawn into a mask where the flesh melts together; its edge is the outline. The game's own model is not used. The exact outline from it, read from the player's files, comes only if this one is not good enough.
  - **The button**: any key or controller button, held or pressed. It begins as **D-pad up** (the owner's choice) and **X**, which the game leaves free. The right bumper stays the motion tracker.
  - **It uses up the flashlight's batteries**, and does not come on without any (the owner's rule). The charge in the torch cannot be used: the level's scripts write it anew each frame. So DryDock takes a whole battery out of the player's pockets, and counts down its own charge, 30 seconds to begin with.
  - **What the player set** is kept by the host and told to the plugin when the game starts, so it works with the window closed.
  - **It makes a small noise when it comes on** (the owner's wish, 2026-12-31): an Alien within 10 m hears the player move, as with the button **Suspicious**. The player can change how far it reaches. The sound that the player hears comes later, from a file of the owner.
  - Not in a VR headset: our picture goes onto the flat screen only. That waits for the headset panels.
  - To see: whether the skeleton sits on the Alien, whether it lags behind when the view turns, and whether it moves behind walls.
- **Later: script commands.** OpenCAGE's runtime tools can call the methods of a level's script objects while it runs (`start`, `trigger`...). Mods will need the same.

### What we took from OpenCAGE, and what we could take next

| In OpenCAGE's runtime tools | For DryDock |
|---|---|
| Where the level, player, clock and characters are, in three releases | **Built**: Telemetry, and the `game` message every app gets |
| A game-wide "do not write saves" switch | **Built**: `plugin/src/saves.cpp`, in the launcher |
| Pause, step and game speed | Good: pausing while the windows have the input is an obvious wish |
| Restart the level, load a level, jump to a checkpoint | Good, as an app for modders |
| Script objects: call, trigger, and hear what they do | The heart of step 7 |
| Free camera, inventory, cheats, AI views, renderer switches | Apps others can make once mods can do things. Not the core |
| Editing settings files and behaviour trees | **Built**, as far as five apps need it. In a level's scripts we change only how much it hides, and the scores and clock of a challenge |
| Editing levels, scripts and assets | Left to OpenCAGE itself |

## Loading beside other mods

The game loads several system DLLs by name, and each name can be used by one mod only.

| Name | Used by |
|---|---|
| `dxgi.dll` | MotherVR |
| `XINPUT1_3.dll` | GRAND |
| `d3d11.dll` | OpenCAGE's runtime tools (an ASI loader) and Alias Isolation |
| `winmm.dll` | Free: for the ASI loader that loads DryDock and any other `.asi` mod |

On disk DryDock changes only the settings files its apps are asked to change, and keeps the originals ([how](files.html)). In memory it takes over the creation of the Direct3D device, `Present`, the game's window procedure, seven input calls, and the game's functions and file calls that save, and passes all of them on to whatever was there before.

## Known risks

| Risk | What we do |
|---|---|
| With SteamVR running, MotherVR may set up the picture differently | It does: the picture is 2688 x 1344, and DryDock draws on it without trouble (2026-12-28). If a log ever stops at "waiting for the game's Direct3D device", we find the swap chain another way |
| The overlay may show only on the monitor, not in the headset | Expected. Step 9 |
| The game is 32-bit and has limited memory | The plugin is tiny; pages live in the host |
| A game update, Steam or another tool replaces a settings file we changed | We notice, take the new one as the original and put the changes into it. If something is no longer there, that change is left out and the app says so |
| The no-save switch lets something through, or upsets the game | It stops saving at four levels, is off at every start, and `SaveSwitch=0` in `drydock.ini` leaves it out. OpenCAGE stops saves at the same places. It works in the real game (2026-12-28). What the game loads after a death with it on is not known yet |
| Mods can run any code, like all Node programs | Pages are sandboxed. Node mods are not, so one stays off until the player turns it on, and the Mod Manager says why |
| One start of the game ended after four seconds (2026-12-27, 11:22), with DryDock's first picture just drawn | Not explained, and not seen again in the stand-in. The log now tells how the game ended and keeps the one before |
