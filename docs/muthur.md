---
title: MUTHUR
---
# MUTHUR

MUTHUR is an assistant in a window over the game. Tell it what you would like to see while you play, and it writes the mod, turns it on, looks at the result and fixes what is wrong. It can also explain the mods you have, or find out why one does not work.
![MUTHUR answers in the game, typed out letter by letter](f0fb2444-f9db-496e-a5d0-2111951cb69c.gif)
Open it from the DryDock button. **Enter** sends, **Shift+Enter** starts a new line.

> **New.** MUTHUR has written a first mod with Claude in the real game. OpenCode's models are so far tested only with stand-ins.

## Original Effect

Turn on **Original Effect** above the buttons, and answers are typed out as on the ship's own terminal: a light runs along each new line, then the letters appear one by one, glowing. A long answer is typed faster. Click the chat to see the rest at once. When MUTHUR has a question for you, it hurries, so **Allow** and **Deny** are there within a moment. DryDock remembers the switch; it is off to begin with.

The look follows Tyler Keen's [Alien MU-TH-UR 6000 Computer UI](https://codepen.io/tkmoney/pen/qBoVGWy).

## Choose who answers

Press **Model**. You can switch at any time. Claude and OpenCode do not share chats, so switching between those two starts a new one.

**Claude** (by Anthropic) makes the better mods, and costs money.

1. Make an API key at [platform.claude.com](https://platform.claude.com), under **API keys**, and copy it. The account needs some credit.
2. In MUTHUR, press **Model**, then **Paste my key**.

DryDock takes the key from the clipboard and saves it encrypted for your Windows user. No page, log or chat contains it. **Forget my key** removes it from this PC; to stop it from working anywhere, delete it at platform.claude.com. The chat shows what it has cost, worked out from Anthropic's price list; your bill at Anthropic is what counts.

**OpenCode** offers free models, with no key and no account. They are slower and make more mistakes. Press **Get OpenCode** once: DryDock downloads the unchanged [OpenCode](https://opencode.ai) program from npm (80 MB, 213 MB unpacked) and checks that it is the file we expect. MUTHUR's OpenCode has its own settings and chats, apart from an OpenCode you may already use.

**If it cannot connect,** a firewall may be blocking it. Claude needs `DryDock.exe`, in `scripts\DryDock\host` in the game's folder. OpenCode needs that one for the download, and then `opencode.exe`, in `%APPDATA%\drydock-host\data\muthur\opencode`.

## What it can do, and what asks you first

| | |
|---|---|
| Read and search the files in your mods folder | Free |
| Read the mods' log, look at a mod's window, read what the game says | Free |
| Turn a mod off, restart it, open or close its window | Free |
| Create or change a file in your mods folder | You see the change and press **Allow** or **Deny**. **Allow all in this chat** stops the questions about files for that chat |
| Turn a mod on | Always asks. A Node mod can do anything on your PC that you can do yourself |

It cannot reach other files on your PC, run commands, or browse the web. Every change has an **Undo** in the chat.

A Node mod that is on runs its new code as soon as a file changes. With **Allow all**, you do not see that code first.

Its mods can read the running game and [change the game's settings](files.html) from the next start. They cannot do anything in the running game yet. That comes with a [later step](design.html).

## What is sent, and to whom

Your messages, the mod files it reads, the log, pictures of the windows it looks at, and what the game says go to the service you chose, and nowhere else.

- **Claude:** Anthropic, under the terms of your own account there. Claude Opus 5.6 needs Anthropic to keep chats for 30 days. If a safety check stops the chosen model, Anthropic may let another Claude model finish the answer; the cost shown takes that into account.
- **OpenCode:** its free models are run by several companies, and some may use what you send to train their models. [OpenCode's page](https://opencode.ai/docs/zen) says which. Tell them nothing private.

Your chats are saved in `%APPDATA%\drydock-host\data\muthur\chats`, and you can delete them under **Chats**.
