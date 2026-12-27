// What a built-in Node mod may ask of DryDock with `ask` from 'drydock'. MUTHUR uses it to look after the player's mods.
'use strict';
const fs = require('node:fs');

// The text a player can read in a page, the UI kit's parts included.
const READ = `(() => {
  const out = [];
  const walk = (n) => {
    if (n.nodeType === 3) { const t = n.data.trim(); if (t) out.push(t); return; }
    if (n.nodeType !== 1 || ['script', 'style', 'svg'].includes(n.localName)) return;
    const s = getComputedStyle(n); if (s.display === 'none' || s.visibility === 'hidden') return;
    if (n.localName === 'input' || n.localName === 'textarea') { out.push('[' + (n.value || n.placeholder || 'empty field') + ']'); return; }
    const given = n.localName === 'slot' ? n.assignedNodes() : [];
    (given.length ? given : (n.shadowRoot ?? n).childNodes).forEach(walk);
  };
  walk(document.body);
  return out.join('\\n').slice(0, 6000);
})()`;

module.exports = ({ mine, docs, data, keysFile, list, broken, lines, setOn, setOpen, restart, windowOf, isRolled, roll, seen, clipboard, safeStorage }) => {
  const readKeys = () => { try { return JSON.parse(fs.readFileSync(keysFile, 'utf8')); } catch { return {}; } };
  const known = (id) => { const a = list().find((x) => x.id === id); if (!a) throw new Error(`there is no app or mod called "${id}"`); return a; };
  return {
    folders: () => ({ mine, docs, data }),
    list: () => ({ apps: list(), broken: broken().map(({ name, message }) => ({ folder: name, problem: message })) }),
    log: () => lines(),
    seen: () => seen(), // whether the player can see the mod's window now
    on: (id) => { known(id); return setOn(id, true); },
    off: (id) => { known(id); return setOn(id, false); },
    restart: (id) => { known(id); return restart(id); },
    open: (id) => { known(id); return setOpen(id, true); },
    close: (id) => { known(id); return setOpen(id, false); },
    async look(id) {
      const a = known(id), w = windowOf(id);
      if (!w) throw new Error(a.window ? `${a.name}'s window is not open` : `${a.name} has no window`);
      const page = w.win.webContents;
      if (isRolled(w)) { roll(w, false); await new Promise((r) => setTimeout(r, 300)); } // only its title bar shows: the player asked for a look
      const text = await page.executeJavaScript(READ);
      let picture = null;
      try { picture = (await page.debugger.sendCommand('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: w.size.width, height: w.size.height, scale: 1 } })).data; } catch { /* the text is enough */ }
      return { text, picture };
    },
    // The player's own key for Claude. Windows encrypts it for this Windows user. It is read from the clipboard here, so no page ever holds it.
    key: () => { const k = readKeys().anthropic; try { return k ? safeStorage.decryptString(Buffer.from(k, 'base64')) : null; } catch { return null; } },
    pasteKey: async () => {
      const key = (await clipboard()).trim();
      if (!/^sk-ant-[\w-]{20,}$/.test(key)) throw new Error('What you copied is not an Anthropic API key. They start with sk-ant-.');
      if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows cannot encrypt the key right now, so it was not saved.');
      fs.writeFileSync(keysFile, JSON.stringify({ ...readKeys(), anthropic: safeStorage.encryptString(key).toString('base64') }));
    },
    forgetKey: () => { const { anthropic, ...rest } = readKeys(); fs.writeFileSync(keysFile, JSON.stringify(rest)); },
  };
};
