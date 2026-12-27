// Themes are files: themes/<id>.json. A theme only has to list what it changes; the rest comes from the default.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT = 'drydock';
const TOKENS = ['bg', 'panel', 'line', 'edge', 'fg', 'dim', 'accent', 'accent-2', 'on-accent', 'ok', 'warn', 'danger',
  'display', 'body', 'mono', 'cut', 'glow', 'title-case', 'title-bg', 'title-fg', 'title-glow', 'stripe', 'scan',
  'frame', 'frame-bg', 'frame-edge', 'screen', 'lamp', 'lamp-panel', 'lamp-blink'];

// Values go into a style sheet, so nothing in them may end the declaration or load something.
const safe = (v) => typeof v === 'string' && v.length > 0 && v.length <= 400 && !/[;{}<>@\\]|\/\*|url\s*\(|expression\s*\(/i.test(v);

function parseTheme(id, data) {
  if (!/^[a-z0-9-]{1,40}$/.test(id)) throw new Error('the file name may only use a-z, 0-9 and -');
  if (typeof data?.name !== 'string' || !data.name.trim()) throw new Error('"name" is missing');
  const tokens = {};
  for (const [key, value] of Object.entries(data.tokens ?? {})) {
    if (!TOKENS.includes(key)) throw new Error(`unknown token "${key}"`);
    if (!safe(value)) throw new Error(`the value of "${key}" is not allowed`);
    tokens[key] = value;
  }
  return { id, name: data.name.trim().slice(0, 40), description: String(data.description ?? '').slice(0, 200), tokens };
}

class Themes {
  // Later folders win, so a player's theme can replace a built-in one.
  constructor(folders, onProblem = () => {}) { this.folders = folders; this.onProblem = onProblem; this.load(); }
  load() {
    const found = new Map();
    for (const folder of this.folders) {
      let files = [];
      try { files = fs.readdirSync(folder).filter((f) => f.endsWith('.json')).sort(); } catch { continue; }
      for (const f of files) {
        try {
          const t = parseTheme(path.basename(f, '.json'), JSON.parse(fs.readFileSync(path.join(folder, f), 'utf8')));
          found.set(t.id, t);
        } catch (e) { this.onProblem(`theme ${f}: ${e.message}`); }
      }
    }
    if (found.has(DEFAULT)) this.all = found; // a half-saved default keeps the last good set
    else if (!this.all) throw new Error('the default theme is missing');
  }
  tokens(id) { return { ...this.all.get(DEFAULT).tokens, ...this.all.get(id)?.tokens }; }
  // blinks: the theme has lamps that blink, unless the player wants them steady
  list() { return [...this.all.values()].map(({ id, name, description }) => ({ id, name, description, blinks: parseFloat(this.tokens(id)['lamp-blink']) > 0 })); }
  has(id) { return this.all.has(id); }
  css(id, blink = true) {
    const tokens = this.tokens(id);
    if (!blink) tokens['lamp-blink'] = '0s';
    return `:root {\n${Object.entries(tokens).map(([k, v]) => `  --dd-${k}: ${v};`).join('\n')}\n}\n`;
  }
}

module.exports = { Themes, parseTheme, TOKENS, DEFAULT };
