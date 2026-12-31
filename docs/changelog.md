---
title: Changelog
---
# Changelog

Newest first. What waits for the next release is under Unreleased.

## Unreleased

<!-- nexus
New: live windows over the game, on F10. Drag them, pin them, or double-click the title bar to roll them up
New: Telemetry shows your level, health, stance and light, and how close the Alien is
New: Alien changes how it hunts, hears and sees, with ready-made styles to start from
New: Resources, Ammo and Weapons change loot, endless ammo, and what each weapon does
New: Challenges gives you more time or points in the survivor challenges
New: X-ray shows the Alien's bones through walls while you hold a button, for a flashlight battery
New: MUTHUR, an assistant in the game that writes, runs and fixes mods with you
New: the Mod Manager turns mods on and off and shows what went wrong
New: a switch that keeps the game from saving while you try something out
New: four themes, and your own as single files
Other: this is a preview, so things can still change between versions
Needs: 64-bit Windows 10 or 11. Before removing DryDock, press Put originals back in the apps you used
-->

The first version, and a preview: things can still change between versions. The [Library](library.html) shows every app, and how to use it.

**Windows over the game**

- F10 gives the mouse and keyboard to the windows, and F10 again gives them back. The windows are ordinary web pages, drawn on the game's own picture and shared on the graphics card.
- Drag a window by its title bar, pin it to keep it visible while you play, or double-click the bar to roll it up. DryDock remembers which ones are rolled up.
- The DryDock button at the bottom left opens and closes the launcher. Drag it by its grip.
- Four themes, and your own as single files. The MUTHUR theme has warm white panels, rows of small lamps that can blink, and a green screen set into them. Any theme can have a frame and lamps.
- DryDock is a tray app: its icon beside the clock opens apps, picks the theme and quits. It starts and closes with the game.
- DryDock can update itself. **Look now** in the launcher asks whether a new version is out, and **Auto-update** does it for you. It is off until you turn it on, and until then DryDock does not look by itself. A new version goes in after you close the game, and your settings and apps stay.
- It works beside MotherVR, also in VR. Windows inside the headset come later.

**Apps**

- **Telemetry**: level, health, stance, light, and how close the Alien is. **Ship status**: whether DryDock is linked to the game, and what it costs.
- **Alien**, for how it behaves: how close it stays, how long it hunts, its senses, eyes, body and habits, what each difficulty adds, and its behaviour trees step by step. With styles to start from, such as Breathing room and Relentless. Its new page **Crawling** lets the Alien go down on all fours at times and creep on without a sound. You set how often, how long, and how much it notices meanwhile. **Fighting** lets it attack androids, and sets whether a shotgun stuns it, for how long, and whether you need a save station for each stun. Both work at once, in the Steam release only.
- **Resources**, **Ammo** and **Weapons**: how much the station hides and you can carry, endless ammo for the weapons you pick, and what each weapon does.
- **Challenges**, for the survivor challenges: set each objective's score and how long until it has run down, give all of them more time, or stop the countdown.
- **X-ray**: hold a button, and the Alien's outline and bones show in green through walls, while it is out of the vents. It runs on your flashlight's batteries. It makes a small noise when it comes on, which an Alien nearby can hear. You choose the key, the controller button, how long a battery lasts and how far the noise reaches. Steam release only.
- Alien, Resources, Ammo, Weapons and Challenges change the game's files, from the next start. DryDock keeps the originals, and **Put originals back** undoes everything.
- **MUTHUR**, an assistant in the game: it writes, runs and fixes mods with you. It works with Claude and your own key, or with OpenCode's free models. You allow each change, and can undo it. Original Effect types its answers out letter by letter, as on the ship's own terminal.
- **Test Bench**, for people who test and build mods: buttons that make the Alien crawl with silent footsteps, stand up, or notice you. It crawls on the floor, and as a first try on the ceiling or a wall. It can also jump up to the ceiling, be brought to you, or be sent away. From the ceiling it can grab you as it does from a vent, and you choose whether that kills you. You can go unnoticed, or only be heard. It can be made to attack androids, too. It gets up by itself when it attacks. It changes no files, and works in the Steam release only.
- The **Mod Manager** turns mods on and off, opens their windows, shows what went wrong and where, reads their log, and removes them.
- A switch in the launcher keeps the game from saving, so you can try something out without touching your campaign. Loading still works. It is off again the next time the game starts.
- Challenge scores stay off the online leaderboards while DryDock changes the game's files, and a message says so.

**For modders**

- An app is a folder with two files. It is told what the game is doing, on the Steam, GOG and Epic releases. The addresses are from OpenCAGE.
- Node mods: programs that watch the game while you play, each in its own process. They restart when you save a file, and one that crashes or hangs takes nothing with it.
- `dd-select`, a drop-down menu for apps, whose list also shows in the game.
- Mods can show short messages at the top of the screen, and HUDs that stay while you play.
- Mods can change the game's settings files too. A mod that is turned off leaves nothing behind.
- The log says how the game ended, and `drydock-previous.log` keeps the one of the start before.
