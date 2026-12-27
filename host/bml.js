// The game's own settings files (.BML: XML packed into bytes). What is known of the format is from OpenCAGE and x1nixmzeng's AlienBML; the code is DryDock's.
//
//   16 bytes: "xml\0", where the names start, where the texts start, where the texts end
//   the elements, the children of one side by side: name, flags (8 bits: attributes; 3: kind; 21: children), the attributes, then by kind the text and spacing, and where the children are
//   names and attribute values, then texts and spacing: strings that end with a zero, each stored once
'use strict';

// An element: { name, attrs: { key: value }, text (or null), kids: [elements] }, with the spacing kept as it was.
function read(file) {
  const u32 = (at) => file.readUInt32LE(at);
  if (file.length < 24 || file.toString('latin1', 0, 4) !== 'xml\0') throw new Error('not a BML file');
  const string = (at) => { const end = file.indexOf(0, at); if (at >= file.length || end < 0) throw new Error('damaged BML file'); return file.toString('latin1', at, end); };
  let seen = 0;
  const element = (at) => {
    if (++seen > 200_000) throw new Error('damaged BML file');
    const flags = u32(at + 4), kind = (flags >> 8) & 7, count = flags >>> 11, e = { name: string(u32(at)), attrs: {}, text: null, end: null, kind, kids: [] };
    let p = at + 8;
    for (let i = flags & 255; i > 0; i--, p += 8) e.attrs[string(u32(p))] = string(u32(p + 4));
    if (kind & 1 && kind & 2) { e.text = string(u32(p)); e.end = string(u32(p + 4)); p += 8; } else if (kind) { e.end = string(u32(p)); p += 4; }
    if (count) for (let i = 0, k = u32(p); i < count; i++) { const kid = element(k); e.kids.push(kid.e); k = kid.next; }
    return { e, next: p + (count || kind < 2 ? 4 : 0) };
  };
  const top = element(16).e;
  if (top.name !== '?xml' || !top.kids.length) throw new Error('not a BML file');
  return top;
}

function write(top) {
  const all = [top], names = new Map([['', 0]]), texts = new Map(), at = new Map();
  // Kind: 1 and 2 together: a text follows. 4: another element comes after this one. 0: no spacing is kept. An element that was read keeps its own.
  const kindOf = (e, last) => { const old = e.kind ?? 2; return (e.text !== null ? 3 : (old & 3) === 3 ? 2 : old & 3) | (last || (old & 3) < 2 && e.text === null ? 0 : 4); };
  const put = (pool, s) => pool.set(s, 0), block = (e) => { all.push(...e.kids); e.kids.forEach(block); }; // the children of one element side by side, then the children of the first, and so on
  block(top);
  let size = 16;
  for (const e of all) {
    at.set(e, size);
    const n = Object.keys(e.attrs).length, spaced = kindOf(e, true) !== 0;
    size += 8 + n * 8 + (spaced ? 4 : 0) + (e.text !== null ? 4 : 0) + (e.kids.length ? 4 : 0);
    put(names, e.name); for (const [k, v] of Object.entries(e.attrs)) { put(names, k); put(names, String(v)); }
    if (spaced) put(texts, e.end ?? '\r\n'); if (e.text !== null) put(texts, String(e.text));
  }
  const pool = (map, start) => { let p = start; for (const s of [...map.keys()].sort()) { map.set(s, p); p += s.length + 1; } return p; };
  const namesAt = size + 1, textsAt = pool(names, namesAt), end = pool(texts, textsAt), out = Buffer.alloc(end + 1);
  out.write('xml\0', 0, 'latin1'); [namesAt, textsAt, end].forEach((v, i) => out.writeUInt32LE(v, 4 + i * 4));
  const last = new Set(all.map((e) => e.kids.at(-1)));
  for (const e of all) {
    let p = at.get(e); const u32 = (v) => { out.writeUInt32LE(v >>> 0, p); p += 4; }, attrs = Object.entries(e.attrs), kind = kindOf(e, last.has(e));
    u32(names.get(e.name)); u32(attrs.length | (kind << 8) | (e.kids.length << 11));
    for (const [k, v] of attrs) { u32(names.get(k)); u32(names.get(String(v))); }
    if (e.text !== null) u32(texts.get(String(e.text))); if (kind) u32(texts.get(e.end ?? '\r\n'));
    if (e.kids.length) u32(at.get(e.kids[0]));
  }
  for (const map of [names, texts]) for (const [s, p] of map) out.write(s, p, 'latin1');
  return out;
}

const xml = (e, depth = 0) => `${'  '.repeat(depth)}<${e.name}${Object.entries(e.attrs).map(([k, v]) => ` ${k}="${v}"`).join('')}${e.kids.length ? `>${e.text?.trim() ?? ''}\n${e.kids.map((k) => xml(k, depth + 1)).join('')}${'  '.repeat(depth)}</${e.name}>` : e.text ? `>${e.text}</${e.name}>` : '/>'}\n`; // for looking at

module.exports = { read, write, xml };
