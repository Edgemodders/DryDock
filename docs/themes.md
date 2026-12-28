---
title: Themes
---
# Themes

DryDock Theme
![The DryDock theme over the game](image-11.png)

MUTHUR Theme
![The MUTHUR theme over the game](image-12.png)

Loader Theme
![The Loader theme over the game](image-13.png)

Terminal Theme
![The Terminal theme over the game](image-14.png)

A theme is one file, `<id>.json`, in `themes/` or in the player's own folder, `%APPDATA%\drydock-host\themes`. A player's file with the same name replaces a built-in theme. Saving a file changes every open window at once. (If the player's folder is new, restart the host once.)

```json
{
  "name": "Cold storage",
  "description": "Shown when you point at the button.",
  "tokens": { "accent": "#9fd3e6", "title-bg": "#3c4a52" }
}
```

List only what you change. Everything else comes from the default theme, `drydock.json`.

| Token | What it colours or sets |
|---|---|
| `bg`, `panel` | Window and panel backgrounds. Partly see-through colours show the game behind |
| `line`, `edge` | Thin lines inside a window; the window's own outline |
| `fg`, `dim` | Main text; quieter text |
| `accent`, `accent-2`, `on-accent` | Buttons and meters; panel edges; text on an accent colour |
| `ok`, `warn`, `danger` | Good, careful, bad |
| `display`, `body`, `mono` | Fonts for titles, text and numbers. Use fonts Windows has |
| `cut` | Size of the cut corners, such as `14px`. `0px` = square |
| `glow` | A text shadow, or `none` |
| `title-case` | `uppercase` or `none` |
| `title-bg`, `title-fg` | The title bar |
| `stripe` | The strip under the title bar. The default is a hazard stripe |
| `scan` | Scan lines, from `0` (off) to `1` |

These are optional, and off in the default theme. `muthur.json` uses all of them:

| Token | What it colours or sets |
|---|---|
| `frame` | Width of a frame around the content, such as `10px`. The content becomes a screen set into it. `0px` = no frame |
| `frame-bg`, `frame-edge` | The frame, which the title bar is part of when `title-bg` is `none`; the window's outline |
| `screen` | What lies behind the content inside the frame |
| `title-glow` | A text shadow for the title bar only |
| `lamp` | The colour of small lamps in the title bar and the frame's lower edge. `transparent` = none |
| `lamp-panel` | What the lamps are set into |
| `lamp-blink` | How long one round of blinking takes, such as `5s`. `0s` = steady |

When a theme's lamps can blink, the launcher and the icon beside the clock have a **Blinking lamps** switch. Until the player uses it, it follows **Animation effects** in Windows' settings.

For safety, values cannot load files (`url(...)`) or contain `;`, `{`, `}`, `<`, `>`, `@` or `\`. The host's log says why a theme was refused.

Apps get all of this by using the UI kit, or by using the same values in their own CSS: `color: var(--dd-accent)`.
