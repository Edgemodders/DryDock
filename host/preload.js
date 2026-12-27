// What a page can use: window.drydock. The host checks every call again.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const listeners = new Set();
const last = {}; // the newest of these, for pages that start listening late
ipcRenderer.on('drydock', (event, message) => {
  if (['state', 'window', 'game'].includes(message.event)) last[message.event] = message;
  for (const fn of listeners) fn(message);
});

contextBridge.exposeInMainWorld('drydock', {
  // Calls fn with { event: 'state', state }, { event: 'theme', css }, { event: 'window', pinned }, { event: 'shown', input, all }
  // and, four times a second in the game, { event: 'game', game } (null when the game is gone; docs/apps.md).
  on: (fn) => { listeners.add(fn); for (const m of Object.values(last)) fn(m); },
  state: () => ipcRenderer.invoke('drydock:state'),
  close: () => ipcRenderer.invoke('drydock:close'),
  drag: () => ipcRenderer.invoke('drydock:drag'), // while the mouse button is down: the window follows the mouse
  pin: (pinned) => ipcRenderer.invoke('drydock:pin', pinned), // a pinned window stays visible while you play
  // Only built-in apps may use these.
  apps: {
    list: () => ipcRenderer.invoke('drydock:apps:list'),
    setOpen: (id, open) => ipcRenderer.invoke('drydock:apps:open', id, open),
    themes: () => ipcRenderer.invoke('drydock:apps:themes'),
    setTheme: (id) => ipcRenderer.invoke('drydock:apps:theme', id),
    setBlink: (on) => ipcRenderer.invoke('drydock:apps:blink', on), // whether the theme's lamps may blink
  },
});
