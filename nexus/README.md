# DryDock on Nexus Mods

The page's text lives here, so an update is an edit in the repo. The release workflow uploads the zip and pushes the text with `tools/nexus/nexus.mjs`.

| File | What it is |
|---|---|
| `description.bbcode` | The page's description. Check it with `node tools/release/check-bbcode.mjs nexus/description.bbcode` |
| `nexus.json` | The page, and how a release uploads |

## Before the first release there

1. Make the page by hand (below), and put the number from its URL in `nexus.json` as `"page"`. Until then a release with Nexus ticked stops before it builds.
2. Run `node tools/nexus/nexus.mjs pull --ids-only` and commit. It needs the Nexus key; the top of `tools/nexus/api.mjs` says where it goes.

## The form

| Field | Value |
|---|---|
| Game | Alien: Isolation |
| Mod name | DryDock |
| Brief overview | Live windows, apps and themes over Alien: Isolation, built from ordinary web pages. F10 opens them. Comes with a launcher and Telemetry: your level, health and stance, and how close the Alien is. No game file is changed. |
| Author | Edgemodders |
| Main picture | `docs/assets/brand/nexus.png` |
| Permissions | MIT |

`"modManager": false` turns off the Mod Manager Download button, because installing it with Vortex is not tested yet.
