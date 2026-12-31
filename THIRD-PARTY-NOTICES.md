# Third-party notices

DryDock is MIT licensed (LICENSE). It uses the work of others:

| What | Where | Licence |
|---|---|---|
| [OpenCAGE](https://github.com/MattFiler/OpenCAGE) RuntimeUtils, Copyright (c) 2020 Matt Filer | `plugin/src/game_read.hpp`: where the game keeps its level, player and characters in memory. The facts are from OpenCAGE; the code is DryDock's | MIT |
| The same | `plugin/src/saves.cpp`: how the game saves, and where it can be stopped. The facts are from OpenCAGE; the code is DryDock's | MIT |
| The same | `plugin/src/alien.cpp`: where the Alien's senses, memory, attacks and sounds are, where a character is drawn, how to ask for one of the game's rays, the flag that sends the Alien away, the table of who is whose enemy, how a character is put somewhere, how one is hurt, where its gauges are, and how a level's scripts are asked for one. The facts are from OpenCAGE; the code is DryDock's | MIT |
| The same | `plugin/src/xray.cpp`: where a character's bones and the camera are. The facts are from OpenCAGE; the code is DryDock's | MIT |
| [OpenCAGE](https://github.com/MattFiler/OpenCAGE) and [CathodeLib](https://github.com/OpenCAGE/CathodeLib), Copyright (c) Matt Filer | `host/bml.js`, `host/loot.js`, `apps/alien`: the formats of the game's settings files and level scripts, and what some of the Alien's numbers mean. The facts are from there; the code is DryDock's | MIT |
| [Ultimate ASI Loader](https://github.com/ThirteenAG/Ultimate-ASI-Loader) 10.1.4, Copyright (c) 2023 ThirteenAG | `winmm.dll` in the download, not changed | MIT |
| [Electron](https://github.com/electron/electron), with Chromium and Node.js | `scripts/DryDock/host` in the download | MIT and others: `LICENSE` and `LICENSES.chromium.html` in that folder |
| [Anthropic's SDK](https://github.com/anthropics/anthropic-sdk-typescript) 1.25.0, Copyright Anthropic, PBC, with [OpenTelemetry API](https://github.com/open-telemetry/opentelemetry-js), Copyright The OpenTelemetry Authors | `apps/muthur/vendor` in the download, bundled into one file | Apache-2.0: `LICENSE.txt` in that folder |
| In that same file: [standardwebhooks](https://github.com/standard-webhooks/standard-webhooks), Copyright (c) 2023 Svix; [@stablelib/base64](https://github.com/StableLib/stablelib), Copyright (C) 2016 Dmitry Chestnykh; fast-sha256 by Dmitry Chestnykh | | MIT, MIT, Unlicense |

MUTHUR's Original Effect follows the look and timing of Tyler Keen's pen [Alien MU-TH-UR 6000 Computer UI](https://codepen.io/tkmoney/pen/qBoVGWy). The code is DryDock's.

MUTHUR can download [OpenCode](https://github.com/sst/opencode) (MIT) from npm when the player asks for it. DryDock's own download does not contain it.

The site and the brand pictures use the fonts Saira Stencil One, Barlow Semi Condensed and JetBrains Mono (SIL Open Font License), from Google Fonts.

## The MIT License, for the MIT parts above

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
