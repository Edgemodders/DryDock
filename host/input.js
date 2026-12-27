// Turns what the plugin reports about the mouse and keyboard into events for a page, and works out where windows go.
'use strict';

const BUTTONS = ['left', 'middle', 'right'];
const NAMED = {
  8: 'Backspace', 9: 'Tab', 13: 'Enter', 16: 'Shift', 17: 'Control', 18: 'Alt', 19: 'Pause', 20: 'CapsLock', 27: 'Escape', 32: ' ', 33: 'PageUp', 34: 'PageDown', 35: 'End', 36: 'Home',
  37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown', 45: 'Insert', 46: 'Delete', 91: 'Meta', 92: 'Meta', 93: 'ContextMenu', 144: 'NumLock', 145: 'ScrollLock',
  106: '*', 107: '+', 109: '-', 110: '.', 111: '/', 186: ';', 187: '=', 188: ',', 189: '-', 190: '.', 191: '/', 192: '`', 219: '[', 220: '\\', 221: ']', 222: "'",
};
const CODES = {
  8: 'Backspace', 9: 'Tab', 13: 'Enter', 16: 'ShiftLeft', 17: 'ControlLeft', 18: 'AltLeft', 27: 'Escape', 32: 'Space', 33: 'PageUp', 34: 'PageDown', 35: 'End', 36: 'Home', 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown',
  45: 'Insert', 46: 'Delete', 186: 'Semicolon', 187: 'Equal', 188: 'Comma', 189: 'Minus', 190: 'Period', 191: 'Slash', 192: 'Backquote', 219: 'BracketLeft', 220: 'Backslash', 221: 'BracketRight', 222: 'Quote',
};

function keyName(vk, shift) {
  if (NAMED[vk]) return NAMED[vk];
  if (vk >= 65 && vk <= 90) { const c = String.fromCharCode(vk); return shift ? c : c.toLowerCase(); }
  if (vk >= 48 && vk <= 57) return String.fromCharCode(vk);
  if (vk >= 96 && vk <= 105) return String(vk - 96);
  if (vk >= 112 && vk <= 135) return `F${vk - 111}`;
  return 'Unidentified';
}
function keyCode(vk) {
  if (CODES[vk]) return CODES[vk];
  if (vk >= 65 && vk <= 90) return `Key${String.fromCharCode(vk)}`;
  if (vk >= 48 && vk <= 57) return `Digit${vk - 48}`;
  if (vk >= 96 && vk <= 105) return `Numpad${vk - 96}`;
  if (vk >= 112 && vk <= 135) return `F${vk - 111}`;
  return '';
}

// The plugin counts Shift 1, Ctrl 2, Alt 4. The browser's debugging protocol counts Alt 1, Ctrl 2, Shift 8.
const protocolMods = (mods) => (mods & 4 ? 1 : 0) | (mods & 2 ? 2 : 0) | (mods & 1 ? 8 : 0);

// One key message as parameters for Input.dispatchKeyEvent, or null if the page has no use for it.
// `held` keeps the first half of a character that needs two messages (emoji).
function keyEvent(m, held = {}) {
  if (m.kind === 'down' || m.kind === 'up') {
    return { type: m.kind === 'up' ? 'keyUp' : 'rawKeyDown', windowsVirtualKeyCode: m.code, key: keyName(m.code, m.mods & 1), code: keyCode(m.code), modifiers: protocolMods(m.mods), autoRepeat: m.repeat && m.kind === 'down' };
  }
  if (m.kind !== 'char') return null;
  if (m.code >= 0xd800 && m.code < 0xdc00) { held.high = m.code; return null; }
  let text = String.fromCharCode(m.code);
  if (m.code >= 0xdc00 && m.code < 0xe000) { if (!held.high) return null; text = String.fromCharCode(held.high, m.code); }
  held.high = 0;
  if ((m.code < 32 && m.code !== 13) || m.code === 127) return null; // Ctrl+A and the like: the key itself is enough
  // AltGr arrives as Ctrl+Alt. It has already made its character, so it is not a shortcut.
  return { type: 'char', text, unmodifiedText: text, key: text === '\r' ? 'Enter' : text, modifiers: protocolMods(m.mods & 1) };
}

// One mouse message as events for webContents.sendInputEvent.
function mouseEvents(m, scale) {
  const modifiers = [];
  if (m.mods & 1) modifiers.push('shift');
  if (m.mods & 2) modifiers.push('control');
  if (m.mods & 4) modifiers.push('alt');
  const at = { x: Math.round(m.x * scale), y: Math.round(m.y * scale), modifiers };
  const button = BUTTONS[m.button];
  switch (m.kind) {
    case 'move': return [{ type: 'mouseMove', ...at, ...(button && { button, modifiers: [...modifiers, `${button}ButtonDown`] }) }];
    case 'leave': return [{ type: 'mouseLeave', ...at }];
    case 'down': return button ? [{ type: 'mouseDown', ...at, button, clickCount: m.value }] : [];
    case 'up': return button ? [{ type: 'mouseUp', ...at, button, clickCount: m.value }] : [];
    case 'wheel': return [{ type: 'mouseWheel', ...at, deltaX: 0, deltaY: m.value, canScroll: true }];
    case 'wheel-x': return [{ type: 'mouseWheel', ...at, deltaX: -m.value, deltaY: 0, canScroll: true }];
    default: return [];
  }
}

// Moves a window by dx, dy and keeps all of it on the screen. A window keeps its anchor, so one at the right stays at the right on a wider screen.
function moved(win, dx, dy, screen) {
  const axis = (anchorEnd, center, offset, size, total, delta) => {
    let start = anchorEnd ? total - size - offset : center ? (total - size) / 2 + offset : offset;
    start = Math.max(0, Math.min(total - size, start + delta));
    return Math.round(anchorEnd ? total - size - start : center ? start - (total - size) / 2 : start);
  };
  const middle = (...anchors) => anchors.includes(win.anchor);
  return {
    x: axis(win.anchor.includes('right'), middle('top', 'center', 'bottom'), win.x, win.width, screen.width, dx),
    y: axis(win.anchor.includes('bottom'), middle('left', 'center', 'right'), win.y, win.height, screen.height, dy),
  };
}

// A window's place counts from its anchor, so another height would move its title bar. This gives the place that keeps the top edge where it is.
function sameTop(anchor, y, from, to) {
  if (anchor.includes('bottom')) return y + from - to;
  return ['left', 'center', 'right'].includes(anchor) ? y - (from - to) / 2 : y;
}

module.exports = { keyEvent, mouseEvents, moved, sameTop };
