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

**The vent clips, and how the game plays any clip.** An earlier note here was wrong: the Alien has no animation tree for vents. `AT_ENTER_EXIT_VENT` is a leftover name, and `CEILING_HEIGHT` belongs to ducking. The vents play plain clips by name:

- **Action 18 plays any clip:** `0x2579F0` (`this` = the character's action at `+0x36C`; the order, then 0). The order is 0x58 bytes, the settings of the scripts' `CMD_PlayAnimation` (filled in at `0x12FA10`): the set's name at `+0x24` (`ALIEN`), the clip's at `+0x28`, first and last frame `+0x2C` and `+0x30`, times `+0x34`, speed `+0x38`, blend `+0x40`, and flags from `+0x54`: 8 gravity, 0x10 collision, 0x20 may be interrupted, 0x40 **stays on the spot**; from `+0x55`: 8 no IK, 0x10 no foot IK. A name is its FNV-1a number, in the case the file has. When the clip is not loaded, the action ends at once and nothing breaks.
- **Loading one:** the set `0x637360`, is it loaded `0x7E40`, is the clip known `0x636360`, is it loaded `0x636970`, load it `0x639060`, let it go `0x636BB0`. This is what the scripts' own loader does (`0x1793F0`).
- **The way it goes** is in the clip's file, one place for each frame, 30 in a second (`hkaDefaultAnimatedReferenceFrame`, in `DATA/ANIM_SYS/STREAMED` of `ANIMATION.PAK`). `enter_ceiling_vent_3m` leaves the floor at frame 25, is 3 m up at 41, and goes sideways into the vent after 48. `exit_ceiling_vent_3m` and `_6m_fast` are the way down.

**Built: the jump up** (`Jump` in `plugin/src/alien.cpp`, the sums in `cling.hpp`). The clip plays on the spot, so for the game the Alien stays on the floor. We draw it along the clip's way, stretched to the height of the ceiling, and turn it over at the end. The way down could use an `exit` clip in the same manner.

**How the vent's grab works** (read on 2026-12-31). The game calls it a kill trap.

- **What springs it:** `0xBB40`, when the player is within 1.1 m of the vent's middle, and not in a vent, in a scene or in a hiding place (`0x38B330` on `+0x280` of the player). It then calls `0xB8F0`, which sends an order of type 0x22 to both. That ends in `0xA820`, which only starts a clip on each, with `0x2579F0`.
- **The two clips** are in the vent's script part (`VENTTRAVERSALMARKER`, also `6M` and `9M`): `kill_fp_vent_kill_trap_001` from the set `ALIEN`, and the same name from `1ST_PERSON`. Both are put at the same marker on the floor, and neither moves its character. There is a `_002` too, which no vent in Tech Hub uses. When the player's clip ends, the script turns the screen black and kills the player (`CMD_Die`).
- **What happens in them** (94 frames; `_002` has 110 and does the same 20 frames later): the Alien's hips are 5 m up until frame 28, 3 m at 32, 1.8 m at 40. The player looks up from frame 6, is thrown down at 40 to 50, and is then pulled up: eyes at 1.5 m at 56, 2.4 m at 64, 4.3 m at the end. Its body is upside down when it drops.
- **To read a clip:** the file is a Havok packfile with one `hkaSplineCompressedAnimation`, one track for each bone.
- **More settings of the order for a clip:** `+0x3C` seconds to get to the marker, `+0x4C` seconds to leave it; from `+0x54`: 0x80 to the marker's place; from `+0x55`: 1 to its turn, 2 full cinematic, 4 ragdoll, 0x20 no layers, 0x40 **the clip leads the player's view**, 0x80 in step with the gait; from `+0x56`: 0x10 use the exit, 0x40 it begins out of the level, 0x80 a crawling clip.
- **Damage:** `0x3CC900` (`this` = the character; amount, attacker, 0, 0, 1 for "may kill", 0, the kind, 0, 0). From OpenCAGE's `AI_COMBAT.cpp`. Health is two bytes at `+0x33C`.

**Built: the grab from the ceiling** (`Grab` in `plugin/src/alien.cpp`, the sums in `cling.hpp`). Not known yet: whether the player's body is seen, and how the death looks without the black screen.

**Built: the player goes unnoticed.** All that a character senses of another one goes through `0x329120` (`this` = one of its senses for that one, so eight for each; nine values, the fourth is the sense: 0 sight, 1 weapon sound, 2 movement sound, 3 damage, 4 touch, 5 flame, 6 torch light, 7 all together). It answers yes or no. The one sensed: byte `+0x72` not 0, then the object at `+0x68`, its third function, `+0x42C`; the one who senses is at `+8` of that object. From OpenCAGE. We answer no for the player. The game's own way is the byte "invisible", `+0x2D9` in the character, which the same function looks at; its setter `0x38B100` (script `NPC_SetInvisible`) also calls into the model and `+0x1100`, so we leave it alone. Forgetting is `0x32F900` (`this` = the character `+0x33E0`), as in the script `NPC_ResetSensesAndMemory`. 

**Built: it notices less while it crawls.** The same function, asked for the Alien that crawls. A sense is full at 1, and its level is at `+0x5C`. The third value is how much it fills up now, the fifth is how: 0 by that much; 1 not at all, it is after this one already; 2 and 3 at least as far as the sixth value says (the thresholds 0 to 3; 1 makes it suspicious, 2 alerts it), and then by that much; 4 all the way. We make the third value smaller, and a 2 in the sixth value a 1. Sense 7 gets the same calls with the number of the sense they came from.

**Built: send it away.** The flag "should break out", which fire sets too. The flags are bytes from `+0x423C` in the character, this one is number 9, and the game's function to set one is `0x385B10` (`this` = the character; the number, then yes or no), from OpenCAGE. `Alien_Breakout` then runs `ActionBreakout`. Before that, the tree looks whether it can attack the player at once. The calmer way is the level scripts' withdrawal, `0x2D0620`.

Guesses until seen in the game: how the jump looks, whether the action lets it finish, and that `ActionBreakout` is the run to the nearest vent.

## The Alien against androids, and seeing it through walls (read on 2026-12-29 and 30; both are built)

**Who is whose enemy** is a table: the game's globals (`0x12F0C88`), then `+0x34`: one number for each of nine groups, with a bit for each group that is its enemy. 0 neutral, 1 player, 2 the player's allies, 3 Alien, 4 androids, 5 civilians, 6 security, 7 dead, 8 as good as dead. A character's group is at `+0x2E4`.

- **It begins as** the list at `0x123EA50` (nine by nine; 1 neutral, 2 enemies), put in by `0x371FD0`. Only its upper half is filled in; when the game starts, `0x371F80` copies that to the lower half. The Alien has 2 for everybody but androids: for those it has 1. That one number is why it leaves them alone.
- **To change it:** `0x372090` (`this` = the table; group, group, 2 for enemies) sets both directions; the script `ALLIANCE_SetDisposition` does that. Setting only the androids' bit in the Alien's number makes it one-sided. Level scripts can set and reset the table, so it has to be put back each frame. `Enemies` in `plugin/src/alien.cpp` does.
- **The attack is there:** `ALIEN_ATTACK_DATA.TXT` has two attacks on `npc_humanoid`, and the Alien has nine clips `KILL_NPC_...`. The victim's half is in the tree `HUMANOID` (`ACT_MELEE_GRAB_MATCHED_PAIR_WITH_ALIEN_VS_NPC`), which all humanoids share, and its three clips are in the set of the androids too (`1874269580_ANIM_CLIP_DB.BIN`).
- **A rule in the code:** `0x37A800` always says yes when an android (class 2, or 7 the heavy one) asks about an Alien or a facehugger (class 1, 5). It is used where characters sense each other.
- **The table alone is not enough:** the Alien would hunt androids and never strike. To pick an attack, `0x2E3960` says what the target is: 1 the player, 4 an android, 5 other people, 8 an Alien. `0x2D5DC0` then takes only attacks for just that number (`+0x0C` in each attack of 0x84 bytes), and the Alien has them for 1 and 5. So with the switch on, we tell `0x2D5DC0` 5 instead of 4, when it is the Alien that asks (attack search `+4`, then `+0x128`: the character).
- **The tree does not mind:** `alien_target_is_npc` goes to any enemy that is not the player and attacks when an attack fits. The victim's action (`0x275F10`) takes the clip above for everybody but the player.
- **Seen in the real game** (2026-12-30): it goes for androids and attacks them, and the animation looks right.
- Not known: whether an android dies of the attack, and what it does meanwhile. `0x2D47D0`, called from three places in the attack code, only takes targets of class 3, 4, 6 and 9, so no androids; we do not know what for. Androids that a level marks as showroom dummies (flag `0x17`) never die.

**The shotgun's stun** (read on 2026-12-31; built in `plugin/src/stun.hpp` and `Stun` in `alien.cpp`; not yet seen in the game):

- **The gauge:** the character has a pointer to it at `+0x4238` (the one at `+0x4234` is for the retreat). In it: six steps from `+0x04` (none to full), what it holds `+0x68`, what is added next `+0x6C`, how much it loses a second `+0x70`, the step it is at `+0x74`, and whether it stands still `+0x79`. `0x2D98E0` adds what waits.
- **A hit:** `0x3CDCF0` (`this + 0x24` is who was hit) gets one message for each shot. In it: the ammo at `+0x18` (its ID in `WEAPON_INFO/AMMO/AMMOTYPES.BML`; 4, 5 and 9 are the shotgun's, 11 is the one of other people), the row for the distance `+0x1A`, and how many pellets hit `+0x24`. It adds pellets times `AlienStun` to the gauge, but only when the ammo does the Alien no damage. For shells that is 7 times 16 from near by and 7 times 8 further off, so only the first is enough. `0x3CE020` is the same for blasts.
- **The stun:** a full gauge starts branch 44: action 89, with the clip `impact_stun_001` (97 frames, 3.2 seconds). Its sequence has no memory, so the gauge is set to none in each step while the clip plays. A gauge that is full when the clip ends starts it again. To end it, the game sets bits 2 and 4 at `+8` in the action (`0x24B9A0`).
- **A save station:** in the 17 levels that have them, the checkpoint of each is of type 1 (`MANUAL`), and none of the other 169 is. When a save is written, `0x1A2B40` asks for the type at `0x1A2CF5`. We listen to the answer there.

**Bringing the Alien somewhere** (`Bring`, `OurSettle` and `WakeOne` in `plugin/src/alien.cpp`; seen in the real game for an Alien that was in the level):

- **Out of hiding:** `0x38B140` (character; 0 or 1) says whether it is out of the level (`+0x2DA`), and `0x37A310` that it is not on its way there. When a save is loaded in which it is there, the game then calls `0x3C0220` on what its eighth virtual function answers. We do the same.
- **To a place** (from OpenCAGE's `PLAYER_CHEATS.cpp`): `0x3ECCA0` with one of the 18 bodies at `0x1307A48` (0xB0 bytes each: the character, and `+0xA8` ready; the character has its number at `+0x60`), then `0x25BDD0` on its action. At the end of the pass over the bodies, `0x4031B0`, where the game does it itself.
- **One that was hidden went back:** in the game it was 6 m away for ten milliseconds, and then out of the level again (branch 9, with action 76). The reason is in its tree: `alien_backstage_stalk` runs as long as its **withdraw state** is 1 (has to) or 2 (does), and only a timer sets it to 0. The state is the first value of a part: character `+0x34F0`, then `+0x18`. `0x3349D0` on that part ends it, with the scripts' lock (flag 19); the level scripts' own order to come back calls it, and `0x32FC20` sets any state. We now call the first. Not yet seen in the game.
- **A new one** (from `AI_STATE.cpp` and `SCRIPT_DEBUG.cpp`): the scripts' manager (`0x134EF40`) has a list of parts, each with the places it is used in, each with its things. In every `XENOMORPH_NPC` there is a character thing; calling "spawn" on it (`0x5425A0`, with the scripts' lock) makes the Alien, if the thing is awake (bit 0 at `+4`). `+0xF0` says how far it is.
- **Who is where:** every campaign level with androids also has an Alien in its scripts. Most androids are in the Android Lab (41), the reactor (41), Comms (26) and the shopping centre (15).
- The Alien in `BACKSTAGEPLAYERDETECTION`, which nearly every level has, belongs to the level's roaming script (`AMB_01_SCRIPT`), which also places the roaming androids. So it is most likely the one that hunts you between the missions' own scenes. Not known: at which moments of a mission it is awake, and whether it can be spawned early.

**The Alien's bones** (from OpenCAGE's `ANIM_DEBUG.cpp`): the last of eight poses at `+0x620` in the character; in it the rig (`+0`), and the bones relative to the character (`+0x10`, 48 bytes each: place, turn, size; `+0x28` says that they are up to date). The rig has each bone's parent (`+0x0C`, two bytes each) and their number (`+0x1C`). `+0x400` in the character puts them into the world; the last animation step makes it from the place we may have changed, so the bones follow the Alien onto a ceiling. When `+0x28` is 0, the bones from their parents (`+0x04`, good when `+0x29` is set) have to be put together. The Alien has 127 bones. Their names and rest are in `ANIMATION.PAK` (`SKELE\SK\4020659628`), and their parents are in `plugin/src/xray_body.hpp`.

**The camera** (from `DEBUG_MARKER.cpp`): `0x13583A0 + 0xE660`, then `+8`: view and projection, sixteen numbers each.

**Behind a wall it may stand still:** `0x292600` says for each layer of a character's animation whether it runs. For one out of sight (byte `+0x1B4` of the character is 0) it says no, and then the bones are not made anew. So while the X-ray is on, it has to say yes for the Alien: `OurRuns` in `plugin/src/xray.cpp` (`this` = the character `+0x3F0`; layer, where to put the weight; 0 means that it runs).

**The flashlight's batteries:** the globals have every kind of thing at `+0x40` and what the player has at `+0x44`. `0x3A19C0` (on the first; `torch_battery`, 0) finds the kind, `0x37F360` (on the second; the kind) counts, and `0x38DEA0` (the kind, 1) takes one, as the level's scripts do in `0x1975A0`. The charge in the torch itself (`+0x3D20` in what the player has) is written anew by the scripts each frame (`0x197490`), so changing it does nothing.

**A battery that is taken:** `0x38DEA0` answers yes only when it was the last one, so we count again instead.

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
