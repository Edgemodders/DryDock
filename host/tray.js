// The icon beside the Windows clock: DryDock's only face outside the game.
'use strict';

// The menu, as plain data. s: { version, connected, apps: [{ id, name, open }], themes: [{ id, name, blinks }], theme, blink }
function trayMenu(s, act) {
  return [
    { label: `DryDock ${s.version}`, enabled: false },
    { label: s.connected ? 'Connected to the game' : 'Waiting for the game', enabled: false },
    { type: 'separator' },
    { label: 'Apps', submenu: s.apps.map((a) => ({ label: a.name, type: 'checkbox', checked: a.open, click: () => act.setOpen(a.id, !a.open) })) },
    { label: 'Theme', submenu: s.themes.map((t) => ({ label: t.name, type: 'radio', checked: t.id === s.theme, click: () => act.setTheme(t.id) })) },
    ...(s.themes.find((t) => t.id === s.theme)?.blinks ? [{ label: 'Blinking lamps', type: 'checkbox', checked: s.blink, click: () => act.setBlink(!s.blink) }] : []),
    { type: 'separator' },
    { label: 'Open my apps and themes folder', click: act.openFolder },
    { label: 'Open the log', click: act.openLog },
    { label: 'DryDock website', click: act.openSite },
    { type: 'separator' },
    { label: 'Quit DryDock', click: act.quit },
  ];
}
const tooltip = (s) => `DryDock: ${s.connected ? 'connected to the game' : 'waiting for the game'}`;

class TrayIcon {
  constructor({ Tray, Menu }, icon, read, act) {
    this.Menu = Menu; this.read = read; this.act = act;
    this.tray = new Tray(icon);
    this.tray.on('click', () => this.tray.popUpContextMenu()); // the left button opens the menu too
    this.refresh();
  }
  refresh() {
    const s = this.read();
    this.tray.setToolTip(tooltip(s));
    this.tray.setContextMenu(this.Menu.buildFromTemplate(trayMenu(s, this.act)));
  }
  say(title, content) { this.tray.displayBalloon({ title, content, iconType: 'none' }); }
}

module.exports = { TrayIcon, trayMenu, tooltip };
