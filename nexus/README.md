# DryDock on Nexus Mods

The page's text lives here, so an update is an edit in the repo. The release workflow uploads the zip and pushes the text with `tools/nexus/nexus.mjs`.

| File | What it is |
|---|---|
| `description.bbcode` | The page's description. Check it with `node tools/release/check-bbcode.mjs nexus/description.bbcode` |
| `nexus.json` | The page, and how a release uploads |

## The page

https://www.nexusmods.com/alienisolation/mods/209, not published yet. Its number and ids are in `nexus.json`.

After an edit made on Nexus itself, run `node tools/nexus/nexus.mjs pull --ids-only` and commit, or the next release stops. It needs the Nexus key; the top of `tools/nexus/api.mjs` says where it goes.

Before publishing: Nexus's [file rules](https://help.nexusmods.com/article/28-file-submission-guidelines) say something about files that go online and update themselves, and DryDock can. Ask their support first.

## The form

| Field | Value |
|---|---|
| Game | Alien: Isolation |
| Mod name | DryDock |
| Brief overview | Live windows, apps and themes over Alien: Isolation, built from ordinary web pages. F10 opens them. Comes with a launcher and Telemetry: your level, health and stance, and how close the Alien is. Other apps change how the Alien hunts, loot, ammo, weapons and challenges, and keep the original files. |
| Author | Edgemodders |
| Main picture | `docs/assets/brand/nexus.png` |
| Permissions | MIT |

`"modManager": false` turns off the Mod Manager Download button, because installing it with Vortex is not tested yet.
