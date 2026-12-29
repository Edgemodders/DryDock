---
title: Install
---
# Install

> There is no release yet. When there is, it will be on the [releases page](https://github.com/Edgemodders/DryDock/releases). Until then, [build it](https://github.com/Edgemodders/DryDock#build-and-test).

You need the PC version of *Alien: Isolation* and 64-bit Windows 10 or 11.

1. Close the game.
2. Open the folder of the copy you play. In Steam: right-click the game, **Manage**, **Browse local files**. It is the folder with `AI.exe`.
3. Extract the whole zip there. If Windows asks to replace `winmm.dll`, stop and read [Other mods](#other-mods).
4. Start the game. DryDock starts with it, and its icon appears beside the Windows clock.

**F10** gives the mouse and keyboard to the windows, and F10 again gives them back. The game is not paused meanwhile, and it still reacts to a controller.

Drag a window by its title bar. A double-click on the bar rolls the window up to it, and another one down again.

## The icon beside the clock

Click it to open and close apps, pick a theme, open the log or your own apps folder, or quit. Windows may hide it behind the small arrow; drag it out to keep it in view.

## Other mods

The game loads a few Windows files by name, and each name can belong to one mod only. DryDock's loader uses `winmm.dll`, which was free when we looked.

| File | Used by |
|---|---|
| `dxgi.dll` | MotherVR |
| `XINPUT1_3.dll` | GRAND |
| `d3d11.dll` | OpenCAGE's runtime tools, Alias Isolation |
| `winmm.dll` | DryDock |

**If you already have a `winmm.dll` that is an ASI loader**, keep it and copy only the `scripts` folder.

**If you have `.asi` mods beside `AI.exe`**, such as OpenCAGE's runtime tools, delete `scripts\global.ini`. It tells the loader to use the `scripts` folder only, so those mods would stay off. Without it, every `.asi` file beside `AI.exe` starts, so look at which ones are there first. DryDock together with OpenCAGE's runtime tools is not tested yet.

## Settings

Make a file `scripts\DryDock\drydock.ini` to change these:

```ini
[Overlay]
ToggleKey=121    ; the key, as a Windows virtual-key number. 121 is F10
Placeholder=1    ; 0: no steel plate while DryDock.exe is not running

[Game]
Read=1           ; 0: read nothing from the game. Telemetry stays empty
SaveSwitch=1     ; 0: leave out the switch that keeps the game from saving, and what keeps scores of a changed game off the leaderboards
AlienOrders=1    ; 0: leave out what the Test Bench needs to give the Alien orders

[Host]
Start=1          ; 0: do not start DryDock.exe with the game
```

## Nothing shows

1. Press F10. After its first use, only pinned windows show until you press it.
2. Is the icon beside the clock? If not, look at `scripts\DryDock\drydock.log` in the game's folder. If that file does not exist, the game did not load DryDock: check that `winmm.dll` is next to the `AI.exe` that really runs. With two copies of the game, it is easy to pick the wrong one.
3. If the log stops at "waiting for the game's Direct3D device", please [open an issue](https://github.com/Edgemodders/DryDock/issues) with the log.

## The game stopped or crashed

Before you start it again twice, keep `scripts\DryDock\drydock.log`. Each start moves the log to `drydock-previous.log`, so the one from before that is gone. A log that does not end with "the game closed" means that the game crashed or was ended.

## Take it out

First use **Put originals back** in the apps that [change the game](tuning.html). Then close the game, and delete `winmm.dll` and the `scripts` folder. If other mods have files in `scripts`, delete only `DryDock.asi`, `global.ini` and the `DryDock` folder there. Your settings and your own apps are in `%APPDATA%\drydock-host`.
