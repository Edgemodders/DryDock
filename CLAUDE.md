# DryDock: notes for Claude sessions

A windowed overlay host for *Alien: Isolation* (PC). Read `README.md` first (every build and test command is there), then `docs/design.md` (the plan and its state), then `tools/look/README.md` (what we know of the game's files, what is only a guess, and where the next steps start).

- **Small core.** A feature goes into the core only if two apps need it; everything else is an app.
- **House style:** commit to `main`, plain short sentences, never commit game files. Commits use the owner's GitHub no-reply address, set for this repo only.
- **It stands alone.** DryDock is for another game than the EDGE tools for Cyberpunk 2077. What is useful from them is copied here, never loaded from their repos.
- **The changelog:** with each change a player or modder would notice, add a line under Unreleased in `docs/changelog.md`, in the same commit.
- **Be honest about tests.** Say "works in the real game" only for what the owner has seen there. The stand-in and the made-up `AI.exe` prove our code, not the game.
- **The game folder** holds the owner's other mods. After a change that passes its tests, install DryDock's own files there and push, without asking (the owner's standing rule). Ask before touching anything else in it, before a release, and before anything on Nexus.
- **Apps that change the game** (`apps/alien`, `ammo`, `weapons`, `resources`, `challenges`): they only name values, in the shared window `ui/drydock-tune.js`. `host/gamefiles.js` writes the files, on its own thread, and keeps the originals. The Alien app is the one the owner cares about most. After changing an app, run `tests/apps.mjs`: it fails when an address does not exist in the real files.
- **The X-ray** (`apps/xray`, `plugin/src/xray*.cpp`): `xray_test.exe <folder>` draws it without the game; look at those pictures after changing it. Its settings live in the host, because it works with its window closed.
- **The updater** (`host/update.js` looks and fetches, `host/install.js` swaps the files): a release reaches every player through it, so run `tests/update.mjs` after changing either, or what the download holds. `install.js` runs from the new version's files, with the options the old version gives it: keep those options working. Updates come only from GitHub's releases, from within DryDock, and auto-update is off until the player turns it on: until then nothing here goes online by itself.
- **DryDock is a platform**, not a mod: call it that in texts.
- **A new built-in app** also goes into the list in `host/test/core.test.js` and the count in `tests/packaged.mjs`.
- **The library** (`docs/library.md`) has every app and mod: a row, what it does, how to use it, and a picture in `docs/assets/library/<id>.png`, which the owner makes. Add a new one in the same commit, ask for its picture, and keep its text right when the app changes. A test fails when one is missing.
- **The host's main process must not block:** it tells the plugin every half second that it is alive, and after three silent seconds the game gets its input back. Heavy work goes to a worker or another process.
- **Look at pictures** of a window before calling it done: the tests save them, `tools/look/sheet.py` makes a PNG. Try at least the `drydock` and `muthur` themes.
- **Running tests:** give each an empty folder outside the repo. At most two at once, and `run.mjs` and `packaged.mjs` alone. Build the plugin from PowerShell or Command Prompt, not Git Bash.
- **To install:** package, check that neither `AI.exe` nor `DryDock.exe` runs, copy `build/release/game/.` over the game's folder, and compare every file.
- **MUTHUR** (`apps/muthur`): Claude's history is only ever added to, and a chat keeps the system text and tools it began with; changing either makes the API refuse the chat. `tests/muthur.mjs` checks this. Real calls cost the owner money: ask first.
- **OpenCAGE's code:** the main repo (MattFiler/OpenCAGE) is MIT. Its RuntimeUtils began as a fork of RyanJGray's DevTools, which has no licence, so do not copy from the files both have: `DevTools`, `GAME_LEVEL_MANAGER`, `GameFlow`, `Menu`. The OpenCAGE organization's CinematicTools and old RuntimeUtils repos have no licence either. Name what you use in `THIRD-PARTY-NOTICES.md`.
- A host the owner started may be running: stop only the ones you started.
