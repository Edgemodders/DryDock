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
| [Challenges](#challenges) | More time, or more points, in the survivor challenges |
| [X-ray](#xray) | Hold a button and see the Alien's bones through walls, for a flashlight battery |

**To try things out**

| App | What it does |
|---|---|
| [Test Bench](#bench) | Buttons that make the Alien crawl, on the floor, the ceiling or a wall, jump up, grab you from above, come to you, go away, notice you or attack androids |

**Mods to add yourself**

| Mod | What it does |
|---|---|
| [Low health](#low-health) | Warns you when your health is low |

Every window works the same way: drag it by its title bar, double-click the bar to roll it up, and press the pin to keep it visible while you play.

## Launcher {#launcher}

The button at the bottom left, and the panel above it. Everything else starts here.

1. Press **F10**, then the **DryDock** button. Press the button again to close the panel.
2. **Open** and **Close** beside an app do just that. A mod that is off is not in the list; turn it on in the [Mod Manager](#manager).
3. Under **Theme**, pick how all windows look. The MUTHUR theme also has a switch for its blinking lamps.
4. Under **Saving**, **Stop saving** keeps the game from writing saves, so you can try something out. [Read this first](tuning.html#try-it-without-risking-your-campaign).
5. Under **Updates**, **Look now** asks whether a new version of DryDock is out, and **Auto-update** keeps DryDock up to date by itself. It is off until you turn it on. [How updating works](install.html#new-versions).

Drag the button by its striped grip if it is in the way.

{% include shot.html id="launcher" name="The launcher" %}

## Mod Manager {#manager}

All your mods and apps in one list, with a lamp that is green when one runs and red when something is wrong.

1. Pick a mod on the left. **Yours** are the ones you added; **With DryDock** came with it.
2. Turn it on or off, open its window, or restart it. A mod that you added also has **Folder** and **Remove**, which puts it into the Recycle Bin.
3. If something went wrong, the error is there with the file and line. The log below shows what mods say; **Problems only** leaves out the rest.
4. **Put originals back** takes a mod's changes out of the game's files.

**Open mods folder** is where new mods go. See [Mods](mods.html).

{% include shot.html id="manager" name="The Mod Manager" %}

## Ship status {#status}

A small window that says whether all is well.

- **Game** says LINKED when DryDock is in touch with the game.
- **Game frame rate** and **Time per frame** show how the game runs, and how long DryDock takes for each picture. Under 1 ms is good.
- **Pictures** says *shared on GPU* when windows take the fast way, and *plain copy* when they cannot.
- The bar at the bottom moves as long as windows are being drawn.

It is open the first time. Close it if you do not need it.

{% include shot.html id="status" name="Ship status" %}

## MUTHUR {#muthur}

Tell it what you would like to see while you play. It writes the mod, turns it on, looks at the result and fixes what is wrong.

{% include shot.html id="muthur" name="MUTHUR" %}

1. Press **Model** and choose who answers: Claude with your own API key, which costs money, or one of OpenCode's free models.
2. Type what you want, such as *Warn me when the Alien is close*, and press **Enter**.
3. MUTHUR shows each file before it writes it. Press **Allow** or **Deny**. Every change has an **Undo**.
4. Turn on **Original Effect** to have answers typed out as on the ship's own terminal.

[More about MUTHUR](muthur.html): keys, costs, what it may do, and what is sent.

## Telemetry {#telemetry}

What the game knows about you and the Alien, four times a second. **It gives things away:** it shows how far off the Alien is.

1. Open it and load a level. In the main menu most lines stay empty.
2. Press its pin to keep it visible while you play.

- **Crew member** has your health, whether you stand, crouch or hide, and how much light falls on you.
- **Contact** has the distance to the Alien and whether it is in the vents. **Menace** fills up while it is close to you. Each time it is full counts once, and after enough of them it goes back into the vents for a while. **Others alive** counts everyone else.

{% include shot.html id="telemetry" name="Telemetry" %}

## Alien {#alien}

How the Alien behaves, from a ready-made style down to single steps of its behaviour.

1. On **The hunt**, pick a style: *Breathing room*, *Shadow*, *On your heels* or *Relentless*. *Original* is how the game came.
2. Change what you like with the sliders. The small line on each one marks the original, and the arrow beside a row puts it back.
3. For more, go through the other pages: **Habits** turns whole parts of its behaviour off, **Senses**, **Eyes** and **Body** are its numbers, and **Behaviour trees** shows how it decides.
4. **Restart the game.** It reads its settings when it starts.

**Crawling** is a page of its own, and works at once, without a restart. When the Alien has noticed something and slows down, it may go down on all fours and creep on without a sound.

- **How often** is the chance each time. **How long** is the time until it stands up. It gets up at once to attack.
- **Awareness while crawling** goes from *Blind and deaf* to *As always*. It always feels a hit, fire, and you bumping into it.
- It is off until you turn it on, works in the Steam release only, and goes on with the window closed. Once the Alien has gone down by itself, challenge scores stay off the online leaderboards until you close the game.

> The crawl itself works in the real game. That it goes down by itself, and notices less, is new and not yet seen there.

**Fighting** works at once too, in the same way.

- **Attacks androids**: it goes for Working Joes it notices, as it does for people.
- **Stunned by shotgun**: *As always* is how the game has it, where only a full hit from near by stuns the Alien. With *On* every hit does, and with *Off* none does.
- **Cooldown on save**, with *On*: you have one stun, and get one more each time you use a save station. There is never more than one to come. Loading a game gives it back.
- **Stun duration**: how long it stays down, from 1 to 30 seconds. It may get up half a second sooner. More hits while it is down add nothing.
- It cannot be stunned in a vent or in a scene of the story, and such a hit uses nothing up. Once it attacks androids by this setting, or a shotgun hits it with *On* or *Off*, challenge scores stay off the online leaderboards until you close the game.

> The attack on an android works in the real game. The shotgun's settings are new and not yet seen there.

{% include shot.html id="alien" name="The Alien app" %}

[More about the Alien's pages](tuning.html#the-alien).

## Resources {#resources}

How much there is to find on Sevastopol.

1. On **How often**, pick a start: *Plenty*, *Scarce*, *Survivor* or *Tinkerer*. Or set each item by itself, from none to five times as many.
2. **How much** is what one find gives. **Carry limits** is how much fits into your pockets.
3. **Restart the game.** Missions you already started keep what is in them.

{% include shot.html id="resources" name="The Resources app" %}

## Ammo {#ammo}

For when you would rather not count bullets.

1. Under **Endless ammo**, turn on the weapons you want. They still need at least one round, or a little fuel.
2. **Flamethrower fuel** is how fast it burns while firing, and with only the pilot flame on.
3. **How much you can carry** has the limits for each kind of ammo, flares and batteries.
4. **Restart the game.**

{% include shot.html id="ammo" name="The Ammo app" %}

## Weapons {#weapons}

What each weapon and thrown device does, and to whom.

1. Pick a weapon on the left, from the revolver to the EMP mine.
2. **Damage** has people, androids, facehuggers and you. **Against the Alien** is apart, because it has 16000 health and heals 1000 a second.
3. **Effect** is its reach, how long it stuns, blinds or disables, and how hard it pushes.
4. **Restart the game.**

> Endless ammo and weapon damage work in the real game. The rest of Alien, Resources, Ammo and Weapons is checked against the real files, but not yet played with. DryDock keeps the originals, and **Put originals back** undoes everything. See [Change the game](tuning.html).

{% include shot.html id="weapons" name="The Weapons app" %}

## Challenges {#challenges}

For the survivor challenges, where each objective's score runs down while you play and is lost at zero.

1. On **All challenges**, pick a start: *More time* is twice as long, *Much more time* five times, and *No countdown* stops the scores from running down. Or set the **Time** and the **Score** yourself.
2. On **One challenge**, pick a map and set each objective by itself: its score at the start, and after how many minutes it is zero. This goes before what you set for all.
3. The two **Salvage challenges** have ten tasks one after another. There you can only make the countdown slower or faster.
4. **Restart the game.**

The minutes are close, not exact. If you change only a score, the time stays the same. **Your scores stay off the online leaderboards** while DryDock changes the game's files: [why and how](tuning.html#scores-and-leaderboards).

> Checked against the files of all twelve challenges, but not yet played with.

{% include shot.html id="challenges" name="The Challenges app" %}

<p class="shot"><a href="{{ '/assets/challenges-one.png' | relative_url }}"><img src="{{ '/assets/challenges-one.png' | relative_url }}" alt="Picking one challenge from the list" loading="lazy"></a></p>

## X-ray {#xray}

Hold a button, and everything goes dark except the Alien: its outline and its bones show in bright green, through any wall. It costs flashlight batteries, so you have to choose when to look. It works in the Steam release only, so far.

1. Open the X-ray from the launcher and press **On**. You can close the window again; DryDock remembers it.
2. In the game, hold **X** on the keyboard, or **up on the D-pad**. Let go to stop.
3. The sign at the bottom of the screen shows what is left in the battery, with a small bar for each spare one. An empty battery is replaced by the next from your pockets. Without any, the sign turns red and nothing shows.
4. To change the button, press the one behind **Keyboard** or **Controller**, then the key or button you want. **On and off** means that you press it once to begin and once to end.
5. **One lasts** says how long a battery holds. What is left in it stays when you let go. With **Nothing**, it needs no batteries.
6. **It makes a small noise when it comes on.** An Alien within 10 m gets suspicious and may come to look. **Reaches** changes how far that is, or makes it silent. You do not hear the noise yourself yet.
7. **Look for 5 seconds** shows it once, without the button, a battery or the noise.

The Alien does not show while it is in a vent, or out of the level: then you see only the dark. After you load a save, the battery in use is gone, but your pockets are as they were in that save.

While you use it, challenge scores stay off the online leaderboards until you close the game. In VR it shows on the monitor, not in the headset.

> New, and not yet seen in the real game. It draws the Alien from its bones, so the outline follows its body closely, but not to the last detail.

{% include shot.html id="xray" name="The X-ray" %}

## Test Bench {#bench}

Buttons to try things out on the Alien while you play. It is for people who test and build mods, not for a fair game. It works in the Steam release only, so far.

1. In the launcher, press **Stop saving** first, so your campaign stays as it is.
2. Load a level where the Alien is about, and open the Test Bench. **The Alien** at the top shows where it is and what it does.
3. To watch in peace, set **Notices you** to **Never**. Then nothing sees, hears or feels you: not the Alien, and no androids or people. The Alien also forgets where you were. With **By sound**, they hear you but do not see you. It may still come near by chance, or because the level sends it.
4. **It cannot grab you** is for when it should hunt you, but not end your game. It can still hurt you in other ways.
5. Under **Crawl**, pick how long it goes down on the floor. It waits for its chance: not in a vent, an attack or a leap. **Stay** lasts until you press **Stand up**.
6. **Where** says what it crawls on. For **Ceiling** it needs one 1.5 to 9 m above it; for **Wall**, one within 3 m to its left or right. Where the ceiling or the wall ends, it comes down.
7. **Jump to the ceiling** lets it leap up from the floor and crawl there for 10 seconds. It needs a ceiling 2.2 to 5.2 m above it. If it finds none within ten seconds, it goes up as it does with **Ceiling**.
8. **Footsteps** and **Its body** say what you still hear of it. **Silent crawl** keeps it quiet only while it crawls because of you. Its body is the rustle and the tail; its voice stays.
9. **In an attack** says whether it gets up when it goes for you. While it only suspects you, it stays low.
10. **Beneath it** set to **It grabs you** makes an Alien on the ceiling grab you when you are within 1.6 m of the spot below it, as it does from a vent: you look up, it drops, and it pulls you up. **That grab** says how it ends: **Kills** is the real thing, **Spares** is for watching it again and again. **Grab me** does it at once, from up to 4 m away, when the Alien is on a ceiling 2.4 to 5.2 m high. By itself it rests 15 seconds between two. There are two such attacks, and they take turns.
11. **Suspicious** and **Alerted** make it notice you where you stand, even when nothing else does.
12. **Bring it here** puts it in front of you, up to 6 m away on clear floor, also when it is hidden out of the level. If the level has no Alien yet, DryDock asks it for the one in its scripts, which can take some seconds. In some parts of a mission there is none to ask for; **What happened** says so. Set **Notices you** to **Never** first, or it is on you at once.
13. **Send away** makes it flee as it does from fire, to a vent. If it can reach you at once, it may attack first. It comes back when it wants to.
14. **Androids** set to **Attacks them** makes the Alien go for androids as it does for people. How the androids see the Alien stays the same. Try it near androids: **Notices you** on **Never**, then **Bring it here**.

All of it ends when you close the game or DryDock. After the first order, challenge scores stay off the online leaderboards until you close the game.

> The crawl on the floor and on the ceiling, the way down from it, **Bring it here** and the attack on **Androids** work in the real game. Getting up in an attack, the walls, the jump up, the grab from the ceiling, **Send away** and **Notices you** are new, and not yet confirmed there. Nobody has told us yet whether an android dies when the Alien grabs it. An Alien that you bring in early may upset the mission's own events, so do not save. On the ceiling or a wall only the picture of the Alien moves: for the game it still crawls on the floor below. So you may bump into it there, and shots at the ceiling may miss.

{% include shot.html id="bench" name="The Test Bench" %}

## Low health {#low-health}

A short message at the top of the screen when your health falls below 30%. It is also the example to start your own mod from.

{% include shot.html id="low-health" name="The Low health warning" %}

1. Get the folder [`examples/low-health`](https://github.com/Edgemodders/DryDock/tree/main/examples/low-health). It does not come with the download.
2. In the [Mod Manager](#manager), press **Open mods folder** and put the folder there.
3. Pick **Low health** in the list and turn it on. It has no window; it shows itself when you need it.

[How it works, line by line](mods.html).
