---
title: Library
---
<!-- Every app and mod of ours has a place here: a row in a list, and a section with its id as {#id}. host/test/core.test.js checks it.
     Its picture is docs/assets/library/<id>.png (or .jpg, .webp, .gif), and shows as soon as that file is there. -->
# Library

Every app and mod that DryDock has, what it does, and how to use it. Press **F10** for the mouse, press the **DryDock** button at the bottom left, and then **Open** beside an app.

**To find your way**

| App | What it does |
|---|---|
| [Launcher](#launcher) | The DryDock button: opens apps, picks the theme, and can stop the game from saving |
| [Mod Manager](#manager) | Turns mods on and off, and shows what went wrong |
| [Ship status](#status) | Shows whether DryDock is linked to the game, and what it costs |

**While you play**

| App | What it does |
|---|---|
| [MUTHUR](#muthur) | An assistant that writes, runs and fixes mods with you |
| [Telemetry](#telemetry) | Where you are, how you are, and how close the Alien is |

**To change the game**

| App | What it does |
|---|---|
| [Alien](#alien) | How it hunts, what it hears and sees, and how it decides |
| [Resources](#resources) | How much the station hides, and how much of it you can carry |
| [Ammo](#ammo) | Endless ammo for the weapons you pick, and how fast fuel burns |
| [Weapons](#weapons) | What each weapon does to people, androids and the Alien |

**Mods to add yourself**

| Mod | What it does |
|---|---|
| [Low health](#low-health) | Warns you when your health is low |

Every window works the same way: drag it by its title bar, double-click the bar to roll it up, and press the pin to keep it visible while you play.

## Launcher {#launcher}

The button at the bottom left, and the panel above it. Everything else starts here.

{% include shot.html id="launcher" name="The launcher" %}

1. Press **F10**, then the **DryDock** button. Press the button again to close the panel.
2. **Open** and **Close** beside an app do just that. A mod that is off is not in the list; turn it on in the [Mod Manager](#manager).
3. Under **Theme**, pick how all windows look. The MUTHUR theme also has a switch for its blinking lamps.
4. Under **Saving**, **Stop saving** keeps the game from writing saves, so you can try something out. [Read this first](tuning.html#try-it-without-risking-your-campaign).

Drag the button by its striped grip if it is in the way.
![alt text](image-3.png)

## Mod Manager {#manager}

All your mods and apps in one list, with a lamp that is green when one runs and red when something is wrong.

{% include shot.html id="manager" name="The Mod Manager" %}

1. Pick a mod on the left. **Yours** are the ones you added; **With DryDock** came with it.
2. Turn it on or off, open its window, or restart it. A mod that you added also has **Folder** and **Remove**, which puts it into the Recycle Bin.
3. If something went wrong, the error is there with the file and line. The log below shows what mods say; **Problems only** leaves out the rest.
4. **Put originals back** takes a mod's changes out of the game's files.

**Open mods folder** is where new mods go. See [Mods](mods.html).
![alt text](image-5.png)
## Ship status {#status}

A small window that says whether all is well.

{% include shot.html id="status" name="Ship status" %}

- **Game** says LINKED when DryDock is in touch with the game.
- **Game frame rate** and **Time per frame** show how the game runs, and how long DryDock takes for each picture. Under 1 ms is good.
- **Pictures** says *shared on GPU* when windows take the fast way, and *plain copy* when they cannot.
- The bar at the bottom moves as long as windows are being drawn.

It is open the first time. Close it if you do not need it.
![alt text](image-4.png)
## MUTHUR {#muthur}

Tell it what you would like to see while you play. It writes the mod, turns it on, looks at the result and fixes what is wrong.

{% include shot.html id="muthur" name="MUTHUR" %}

1. Press **Model** and choose who answers: Claude with your own API key, which costs money, or one of OpenCode's free models.
2. Type what you want, such as *Warn me when the Alien is close*, and press **Enter**.
3. MUTHUR shows each file before it writes it. Press **Allow** or **Deny**. Every change has an **Undo**.
4. Turn on **Original Effect** to have answers typed out as on the ship's own terminal.

![alt text](f0fb2444-f9db-496e-a5d0-2111951cb69c.gif)
[More about MUTHUR](muthur.html): keys, costs, what it may do, and what is sent.

## Telemetry {#telemetry}

What the game knows about you and the Alien, four times a second. **It gives things away:** it shows how far off the Alien is.

{% include shot.html id="telemetry" name="Telemetry" %}

1. Open it and load a level. In the main menu most lines stay empty.
2. Press its pin to keep it visible while you play.

- **Crew member** has your health, whether you stand, crouch or hide, and how much light falls on you.
- **Contact** has the distance to the Alien and whether it is in the vents. **Menace** fills up while it is close to you. Each time it is full counts once, and after enough of them it goes back into the vents for a while. **Others alive** counts everyone else.

![alt text](image-6.png)
## Alien {#alien}

How the Alien behaves, from a ready-made style down to single steps of its behaviour.

{% include shot.html id="alien" name="The Alien app" %}

1. On **The hunt**, pick a style: *Breathing room*, *Shadow*, *On your heels* or *Relentless*. *Original* is how the game came.
2. Change what you like with the sliders. The small line on each one marks the original, and the arrow beside a row puts it back.
3. For more, go through the other pages: **Habits** turns whole parts of its behaviour off, **Senses**, **Eyes** and **Body** are its numbers, and **Behaviour trees** shows how it decides.
4. **Restart the game.** It reads its settings when it starts.

![alt text](image-7.png)
[More about the Alien's pages](tuning.html#the-alien).

## Resources {#resources}

How much there is to find on Sevastopol.

{% include shot.html id="resources" name="The Resources app" %}

1. On **How often**, pick a start: *Plenty*, *Scarce*, *Survivor* or *Tinkerer*. Or set each item by itself, from none to five times as many.
2. **How much** is what one find gives. **Carry limits** is how much fits into your pockets.
3. **Restart the game.** Missions you already started keep what is in them.

![alt text](image-8.png)
## Ammo {#ammo}

For when you would rather not count bullets.

{% include shot.html id="ammo" name="The Ammo app" %}

1. Under **Endless ammo**, turn on the weapons you want. They still need at least one round, or a little fuel.
2. **Flamethrower fuel** is how fast it burns while firing, and with only the pilot flame on.
3. **How much you can carry** has the limits for each kind of ammo, flares and batteries.
4. **Restart the game.**

![alt text](image-9.png)
## Weapons {#weapons}

What each weapon and thrown device does, and to whom.

{% include shot.html id="weapons" name="The Weapons app" %}

1. Pick a weapon on the left, from the revolver to the EMP mine.
2. **Damage** has people, androids, facehuggers and you. **Against the Alien** is apart, because it has 16000 health and heals 1000 a second.
3. **Effect** is its reach, how long it stuns, blinds or disables, and how hard it pushes.
4. **Restart the game.**

> Alien, Resources, Ammo and Weapons are checked against the real files, but not yet played with. DryDock keeps the originals, and **Put originals back** undoes everything. See [Change the game](tuning.html).

![alt text](image-10.png)
## Low health {#low-health}

A short message at the top of the screen when your health falls below 30%. It is also the example to start your own mod from.

{% include shot.html id="low-health" name="The Low health warning" %}

1. Get the folder [`examples/low-health`](https://github.com/Edgemodders/DryDock/tree/main/examples/low-health). It does not come with the download.
2. In the [Mod Manager](#manager), press **Open mods folder** and put the folder there.
3. Pick **Low health** in the list and turn it on. It has no window; it shows itself when you need it.

[How it works, line by line](mods.html).
