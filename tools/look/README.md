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

## Checked, and not

Checked on copies of the real files: every address the apps use exists, the right bytes change, and all originals come back.

**Nobody has played with the changes yet.** These are guesses until someone does:

- Endless ammo: a shot that uses 0 units. The weapon may still want to reload, or behave oddly at 0.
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
