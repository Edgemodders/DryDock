# What we know of the game's files

For whoever works on DryDock next. `look.cjs` shows any of this from an installed game, and only reads:

```
node tools/look/look.cjs <game folder> settings CHR_INFO/ATTRIBUTES/ALIEN.BML health
node tools/look/look.cjs <game folder> tree alien_behave
node tools/look/look.cjs <game folder> level TECH_HUB
```

Never commit what it prints in bulk, or any file of the game.

## Settings files (`DATA\**\*.BML`, `host/bml.js`)

- Binary XML. We read and write all of them; every file of the game comes back byte for byte. (One left behind by another tool has its names in another order: same content.)
- A file can name a template in `Template_Name`, in the same folder. What it leaves out comes from there.
- The game reads `ALIENCONFIGS`, `DIFFICULTYSETTINGS` and `VIEW_CONE_SETS` once, when it starts (from OpenCAGE's `AI_CONFIGS.cpp`). For the other files we assume the same.

| File | What it holds |
|---|---|
| `ALIENCONFIGS` | 12 setups that level scripts switch between. `AreaSweep`: out in the open, and the menace gauge. `BackstageAreaSweep`: in the vents. `meance_deemed_time` is the game's spelling |
| `DIFFICULTYSETTINGS` | Added to those numbers and to the senses. NOVICE builds on EASY, EASY on MEDIUM, MEDIUM and IRON (Nightmare) on HARD. HARD is all zeros |
| `CHR_INFO/ATTRIBUTES` | One file for each kind of character, built on `DEFAULTS`. Senses have four states: set 1 normal, set 1 heightened, set 2 (it noticed something), set 3 (attacking) |
| `VIEW_CONE_SETS` | Four fields of view. The Alien's set is also used by civilians, innocents, facehuggers and others |
| `BINARY_BEHAVIOR/_DIRECTORY_CONTENTS.BML` | All 86 behaviour trees in one file, about 27 of them the Alien's |
| `WEAPON_INFO/AMMO` | Damage by distance and target, spread, and what a shot uses up. Tier 2 and 3 are the better blueprints |
| `GBL_ITEM.BML` | Items and how many you can carry. Some names differ from the screen: pipe is Sensor, gel is Compound B, adhesive is Bonding Agent, sharp_blade is SCJ Injector, explosive is Blasting Cap, high_voltage_battery is Charge Pack |

## Behaviour trees

`alien_behave` is the top. Its first selector tries each motivation from the top and takes the first that works, so a check that always fails takes that behaviour out and the next one gets its turn. That is what **Habits** and "skip this step" do. `ConditionX` nodes have a `ConditionTrue` and a `ConditionFalse` connector, `ReferencedBehavior` jumps to another tree.

## Loot (`WORLD\COMMANDS.PAK`, `host/loot.js`)

- Each mission has a script part `..._ITEMDISTRIBUTION` with counts for each item, which go through `GCIP_DIFFICULTYLEVELSETUP` into `GCIP_SETUP`, which fills a pool. Containers draw from the pool, so their number limits how much is found.
- All numbers are references into one table of values. We point a reference at another value in that table, so the file keeps its size. 0 to 60 exist in every level.
- `BSP_LV426_PT01`, `BSP_LV426_PT02` and `FRONTEND` have none of this.

## Survivor challenges (`DLC\<map>\WORLD\COMMANDS.PAK`, `host/challenges.js`)

- `CHALLENGEMAP<n>` are the ten challenges, `SALVAGEMODE1` and `2` the Salvage ones. The part `SURVIVORUILOGIC` hands three scores and three decays to the overlay (`setScoreValues`, `setDecayValues`), and the mission's part fills them in.
- A `Thinker` calls the overlay every 0.1 seconds. Each time, every open objective loses its decay, and at 0 it has failed. So the time is score / decay x 0.1 seconds, a little more if the game rounds up to whole frames.
- Each score has a place in the table that nothing else uses, so it can become any number. The clock's 0.1 is used thousands of times, so we point the clock at another number.
- Salvage has ten waves, each with its own numbers in a tangle of variables. We change only the clock.
- The score goes to Steam in the callback at `0x659C50` (Steam release), once the leaderboard is found. The function at `0x6590F0` only writes a side file to the Steam Cloud.

## The Alien's crawl (read on 2026-12-29; the owner has seen it crawl on the floor in the game)

Can the Alien crawl on the floor outside a vent? **By the files, yes, from the plugin.** The addresses are for the Steam release, counted from the start of `AI.exe`.

- **The crawl is a stance.** `DATA/GLOBAL/ANIMATION.PAK` has a second set of the Alien's movement clips for the context `CROUCHED`: idle, start, walk, turn, sidestep, stop and four kills. They are the clips of the vents (`ALIEN\LOCOMOTION\VENT`), and they are always loaded. With the context on, the normal movement uses them by itself.
- **The game has a function for it.** `0x3CAE20` crouches a character and `0x3CAE90` lets it stand (`this` in `ecx`, no arguments). The game calls them when a character enters or leaves a vent. The stance is held until something ends it. The code that sets it again every frame is the player's. `+0x2AF` says whether the character crouches, `+0x2B4` whether it is in a vent.
- **The game does it outside vents too.** The Alien's climbs and jumps (`REQUIRED_ASSETS\TRAVERSAL\ALIEN\MANTLE_UP_1M`, `LEAP_1M` and others, in every level) have a `CHR_LocomotionModifier` with `Must_Crouch` on.
- **Behaviour trees cannot start it.** No node sets the stance, and `ActionPlayTree` knows only the stun. A level script could, but every level would need new script parts.
- **Footsteps:** all of the Alien's go through `0x3918E0`, called from one place (`0x39FAC5`), when a foot of the clip touches the ground. The crawl clips have those moments, so the crawl is not silent by itself. A hook there can drop them. The rustle of the body (`play_alien_foley_walk`) is a separate sound inside the clips.
- **Speed of the clips:** crawl 1.06 m/s slow and 2.56 normal; walk 0.74 slow, 1.44 medium, 2.47 fast.
- **When:** `+0x318` is the Alien's awareness (unaware, creep, stalk, charge), and the behaviour tree's current branch is at `+0x34D8`, then `+0x54` (11 is the suspect response). Both are from OpenCAGE.

Guesses until someone sees it in the game: how it looks on stairs, and whether it changes smoothly between walk and crawl. Left alone, it attacks from the crawl and stays low, so its crawl now ends when it attacks. The suspect response has no crawling clip, so the Alien would stand up for it. The collision shape gets lower with the stance, so it must stand up again only where it has room. Whether the motion tracker still shows it was not looked at.

**Built:** `plugin/src/alien.cpp`. It hooks `0x3D2AD0`, the step that runs for each character in each frame and carries a change of stance out (`this` = the character `+ 0x3E2C`, one argument: the character), and calls crouch or stand just before it. Each crouch tells the animations twice, and so does each stand, so they stay in balance. The Alien goes down only while it moves, turns, waits or searches (the action's number is the byte at `+0x36C`, then `+0x1A`), and only when `+0x3E2E` says that it can. While it crawls, `drydock.log` names each kind of sound the Alien makes, once.

## On the ceiling and the walls (read on 2026-12-29; the owner has seen the ceiling and the way down in the game, not yet a wall)

The game has no clips for it, and its paths are on the floor. But where a character is **drawn** is apart from where it **is**.

- **The last step of a character's animation in a frame** is `0x2A5040` (`this` = the character `+ 0x3F0`, its animation part). It runs on worker threads, one character each, and the game waits for them. In it: the ragdoll and the tail go into the pose (`0x29CAC0`), then `0x292210` makes the world matrix, then the bones the game asks for, and then the model is placed with that matrix.
- **The matrix comes from a place and a turn:** `+0x270` (place), `+0x280` (turn: x, y, z, w) and `+0x290` (size) in the animation part. The matrix is at `+0x10` there, so `+0x400` in the character. The next frame makes them again from the character's own movement at `+0x70`.
- **So we change one call.** `0x2A5099` calls `0x292210`; now it calls us. We put another place and turn in, and put the game's own back when `0x2A5040` ends. The tail was worked out before that, so it should turn with the body. Its shadow and head should follow too.
- **The game's rays** find the surface: ask at `0x3F9AD0`, state `0x3EB960`, answer `0x3EBA70`, end `0x3F2510`, all from OpenCAGE's `INSPECT.cpp`. An answer comes a frame later. We use layer `0x16`, that of the rays for the floor under feet.

Guesses: how it looks, lamps and pipes it goes through, and whether its hit boxes stay on the floor (they are likely to, as does what the player bumps into).

**Coming down with the vent clips** (the owner's idea): `ALIEN\EXIT_CEILING_VENT_3M`, `_6M`, `_6M_FAST` and `_9M` end on the floor. The game plays them in two ways only, as far as we found: action 36, through the vents' own network (animation tree `AT_ENTER_EXIT_VENT`, which picks the clip by `CEILING_HEIGHT`; set in `0x269880`), and a level script's `CMD_PlayAnimation` (`0x130E60`). Not known: how to start either one away from a vent. Until then it turns over as it falls.

**The same for the way up** (the owner's idea): `ALIEN\ENTER_CEILING_VENT_3M_2`, `_6M` and `_9M` jump from the floor up to a vent. One thing to try for both: the stun is a clip that the game plays anywhere, through the action "play tree" (`ActionPlayTreeAndFaceTarget`). If that action takes another tree's name, it could play the vent's.

**To send it away** (asked for by the owner, not built): the flamethrower's own way is the flag "should break out". `Alien_HitAndRun` and `alien_flamed_unaware` set it, and `Alien_Breakout` then runs `ActionBreakout`. The flags are bytes from `+0x423C` in the character, this one is number 9, and the game's function to set one is `0x385B10` (`this` = the character; the number, then yes or no). All from OpenCAGE. Before it runs, the tree looks whether it can attack the player at once. The calmer way is the level scripts' withdrawal, `0x2D0620`. A guess until tried: that `ActionBreakout` is the run to the nearest vent.

## Checked, and not

Checked on copies of the real files: every address the apps use exists, the right bytes change, and all originals come back.

The owner has played with endless flamethrower fuel and more flamethrower damage to androids, and both work (2026-12-28). **Nobody has played with the rest yet.** These are guesses until someone does:

- The countdown of a challenge: whether the minutes are right, and whether *No countdown* upsets anything.
- Every switch in **Habits**. "Strikes" off should leave a chase that ends in nothing; traps in vents are run by the game's own code and still kill.
- "Does nothing at all" sets the default of a leftover test switch (`Disable All Aliens`). We think a release build uses those defaults, because "Allow Hit And Run" is one that is on.
- Speed may be ruled by the animations and not by `linearVelocity`.
- The words for the menace numbers are our reading of their names and of OpenCAGE's labels.
- Loot: how much more than ×3 finds room, and whether a level that was already started keeps its items.

## Where the next steps start

All in `Source/OpenCAGE.RuntimeUtils` of [OpenCAGE](https://github.com/MattFiler/OpenCAGE) (we read commit `b8c8ea9`, 2026-10-29). Take the facts, write our own code, and mind the files `CLAUDE.md` says not to copy from.

1. **Do not write saves:** built (`plugin/src/saves.cpp`), from what `GAME_SAVES.h` and `.cpp` explain. Not known yet: what the game loads after a death when its last checkpoint was kept back.
2. **Alien settings without a restart:** `AI_CONFIGS.cpp` reads the three folders above again in the running game, and says what each Alien then has to work out anew. `AI_TUNING.cpp` and `AI_ALIEN.cpp` change single numbers. This needs our first calls into the game, on its own thread and at a safe moment. `QueueStep` in `saves.cpp` runs there every frame.
3. **What it is thinking:** `BT_DEBUG.cpp` follows the running behaviour tree. It could light up the current step on the Alien app's tree page.

The addresses there are for the Steam release; `plugin/src/game_read.hpp` shows how we handle Steam, GOG and Epic.
