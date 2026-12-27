// How much each level hides in its containers. A level's scripts (WORLD\COMMANDS.PAK) hold, for every mission, how many of each item go into a pool
// at each difficulty; the containers are then filled from it. The numbers are references to a shared table of values, so changing one means pointing
// it at another value of that table: the file keeps its size. The format is known from OpenCAGE's CathodeLib (MIT).
'use strict';
const { createHash } = require('node:crypto');

const sha = (b) => createHash('sha1').update(b).digest();
function id(name) { // the engine's short id of a name
  const h = sha(name), turned = Buffer.alloc(16);
  for (let i = 0; i < 4; i++) turned.writeUInt32LE(h.readUInt32BE(i * 4), i * 4);
  return sha(turned.toString('hex').toUpperCase()).readUInt32LE(0);
}
const INTEGER = 3878011271, STRING = 952963460, ITEM = 4160929463; // kinds of value, and the script function InventoryItem
const P = { item: id('item'), quantity: id('quantity'), left: id('LHS'), right: id('RHS'), count: 0x747ad330 };

class Level {
  constructor(b) {
    this.b = b; const u = this.u = (p) => b.readUInt32LE(p);
    this.values = { at: u(12) * 4, count: u(16) };
    this.parts = [];
    for (let i = 0, list = u(20) * 4; i < u(24); i++) {
      const p = u(list + i * 4) * 4, name = (u(p + 4) & 0xffffff) * 4 + 4;
      this.parts.push({ id: u(p + 16), name: b.toString('latin1', name, b.indexOf(0, name)), block: (n) => [u(p + 8 + n * 8 + (n ? 4 : 0)) * 4, u(p + 12 + n * 8 + (n ? 4 : 0))] });
    }
  }
  part(end) { return this.parts.find((c) => c.name.toUpperCase().endsWith(end)); }
  *each(part, block, size) { const [at, n] = part.block(block); for (let i = 0; i < n; i++) yield at + i * size; }
  functions(part) { return [...this.each(part, 7, 8)].map((p) => ({ id: this.u(p), fn: this.u(p + 4) })); }
  links(part) { const out = []; for (const p of this.each(part, 1, 12)) for (let i = 0, at = this.u(p + 4) * 4; i < this.u(p + 8); i++, at += 16) out.push({ from: this.u(p), param: this.u(at + 4), toParam: this.u(at + 8), to: this.u(at + 12) }); return out; }
  // entity -> [{ param, ref (where the reference is), type, value }]
  params(part) {
    const out = new Map();
    for (const p of this.each(part, 2, 12)) out.set(this.u(p), Array.from({ length: this.u(p + 8) }, (_, i) => {
      const ref = this.u(p + 4) * 4 + i * 8 + 4, at = this.u(ref) * 4, type = this.u(at);
      return { param: this.u(ref - 4), ref, type, value: type === INTEGER ? this.b.readInt32LE(at + 4) : type === STRING ? this.b.toString('latin1', at + 12, this.b.indexOf(0, at + 12)) : null };
    }));
    return out;
  }
  integers() { // value -> its reference
    const out = new Map();
    for (let i = 0; i < this.values.count; i++) { const r = this.u(this.values.at + i * 4); if (this.u(r * 4) === INTEGER && !out.has(this.b.readInt32LE(r * 4 + 4))) out.set(this.b.readInt32LE(r * 4 + 4), r); }
    return out;
  }
}

// { counts: [{ item, mission, ref, value }], amounts: [{ item, ref, value }] }
function read(level) {
  const setup = level.part('\\GCIP_SETUP'), difficulty = level.part('\\GCIP_DIFFICULTYLEVELSETUP');
  if (!setup || !difficulty) return { counts: [], amounts: [] };
  const amounts = [], itemOf = new Map(), given = level.params(setup), items = new Map(level.functions(setup).filter((f) => f.fn === ITEM).map((f) => [f.id, given.get(f.id) ?? []]));
  for (const params of items.values()) { const q = params.find((x) => x.param === P.quantity && x.type === INTEGER), item = params.find((x) => x.param === P.item)?.value; if (item && q) amounts.push({ item, ref: q.ref, value: q.value }); }
  for (const l of level.links(setup)) if (l.param === P.count && items.has(l.from)) itemOf.set(l.toParam, items.get(l.from).find((x) => x.param === P.item)?.value); // the setup's input -> item
  // Inside the difficulty setup, each of its inputs is added (right) to a running number (left), which goes into an input of the setup.
  const links = level.links(difficulty), inner = level.functions(difficulty).find((f) => f.fn === setup.id)?.id, number = new Map(), inputs = new Map();
  for (const l of links) if (l.from === inner && itemOf.has(l.param)) number.set(l.to, itemOf.get(l.param));
  for (const l of links) if (l.param === P.left && number.has(l.to)) { const r = links.find((x) => x.from === l.from && x.param === P.right); if (r) inputs.set(r.toParam, number.get(l.to)); }
  const counts = [];
  for (const part of level.parts) {
    if (!/ITEMDISTRIBUTION$/i.test(part.name)) continue;
    const used = level.functions(part).filter((f) => f.fn === difficulty.id); if (!used.length) continue;
    const params = level.params(part), mission = part.name.split('\\').pop().replace(/_ITEMDISTRIBUTION$/i, '');
    for (const f of used) for (const x of params.get(f.id) ?? []) if (x.type === INTEGER && inputs.has(x.param)) counts.push({ item: inputs.get(x.param), mission, ref: x.ref, value: x.value });
  }
  return { counts, amounts };
}

// What the whole game hides: { item: { hidden, missions } }. A mission can be in more than one level, so it counts once.
function survey(levels) {
  const out = {}, seen = new Set();
  for (const l of levels) {
    const { counts, amounts } = read(new Level(l.read())), here = new Set(counts.map((c) => c.mission).filter((m) => !seen.has(m)));
    for (const a of amounts) out[a.item] ??= { hidden: 0, missions: [] };
    for (const c of counts) { if (!here.has(c.mission)) continue; const i = out[c.item]; i.hidden += c.value; if (c.value && !i.missions.includes(c.mission)) i.missions.push(c.mission); }
    for (const m of here) seen.add(m);
  }
  return out;
}

// factors: { 'scrap.count': 2, 'scrap.amount': 0.5 }. Answers [[place, original, new]].
function patches(bytes, factors) {
  const level = new Level(bytes), { counts, amounts } = read(level), out = [], left = new Map();
  if (!counts.length) return out;
  const have = level.integers(), known = [...have.keys()].filter((v) => v >= 0).sort((a, b) => a - b);
  const put = (x, value) => { const v = known.findLast((k) => k <= value) ?? x.value; if (v !== x.value) out.push([x.ref, level.u(x.ref), have.get(v)]); };
  for (const c of counts) {
    const f = factors[`${c.item}.count`]; if (f === undefined) continue;
    const key = `${c.mission} ${c.item}`, exact = c.value * f + (left.get(key) ?? 0), value = Math.max(0, Math.round(exact)); // what rounding takes goes to the next one
    left.set(key, exact - value); put(c, Math.min(200, value));
  }
  for (const a of amounts) { const f = factors[`${a.item}.amount`]; if (f !== undefined) put(a, Math.max(1, Math.round(a.value * f))); }
  return out;
}

module.exports = { Level, read, survey, patches, id };
