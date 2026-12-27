# DryDock: notes for Claude sessions

A windowed overlay host for *Alien: Isolation* (PC). Read `README.md` first, then `docs/design.md` (the plan and its state).

- **Small core.** A feature goes into the core only if two apps need it; everything else is an app.
- **House style:** commit to `main`, plain short sentences, never commit game files. Commits use the owner's GitHub no-reply address, set for this repo only.
- **It stands alone.** DryDock is for another game than the EDGE tools for Cyberpunk 2077. What is useful from them is copied here, never loaded from their repos.
- **The changelog:** with each change a player or modder would notice, add a line under Unreleased in `docs/changelog.md`, in the same commit.
- **Be honest about tests.** Say "works in the real game" only for what the owner has seen there. The stand-in and the made-up `AI.exe` prove our code, not the game.
- **The game folder** holds the owner's other mods. After a change that passes its tests, install DryDock's own files there and push, without asking (the owner's standing rule). Ask before touching anything else in it, before a release, and before anything on Nexus.
- **MUTHUR** (`apps/muthur`): Claude's history is only ever added to, and a chat keeps the system text and tools it began with; changing either makes the API refuse the chat. `tests/muthur.mjs` checks this. Real calls cost the owner money: ask first.
- **OpenCAGE's code:** the main repo (MattFiler/OpenCAGE) is MIT. Its RuntimeUtils began as a fork of RyanJGray's DevTools, which has no licence, so do not copy from the files both have: `DevTools`, `GAME_LEVEL_MANAGER`, `GameFlow`, `Menu`. The OpenCAGE organization's CinematicTools and old RuntimeUtils repos have no licence either. Name what you use in `THIRD-PARTY-NOTICES.md`.
- A host the owner started may be running: stop only the ones you started.
