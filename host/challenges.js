// The survivor challenges: what each objective is worth, and how fast that runs down. A map's scripts (WORLD\COMMANDS.PAK, see loot.js) give its
// overlay three scores and three "decays". At every tick of a timer (0.1 seconds) each open objective loses its decay, and at 0 it has failed. So an
// objective lasts score / decay * tick. Salvage challenges work the same way with ten tasks; there we only change the tick.
//
// A decay is a whole number, so for a certain time we also pick another tick from the numbers the level has. A score has a place of its own in the
// table of values, so it can become any number.
'use strict';
const { Level, id } = require('./loot');

const FILE = 'CHALLENGES', INTEGER = 3878011271, FLOAT = id('float');
const P = { delay: id('delay_between_triggers'), thinker: id('Thinker'), display: id('UpdateLeaderBoardDisplay') };
const CALLS = { setScoreValues: 'score', setDecayValues: 'decay' }, INPUTS = [0x2ab12e02, 0x8db6f2b4, 0x9bba1779]; // the first three numbers a FlashInvoke hands over
const MOST = 99999, LEAST_SCORE = 3500; // table values below this may be used by loot.js, so a score never lends its place to it (the game's lowest is 3500)
const mapOf = (level) => /^DLC\/((?:CHALLENGEMAP|SALVAGEMODE)\d+)$/i.exec(level)?.[1].toUpperCase() ?? null;

// { tick: { ref, value }, objectives: [{ score: { ref, value }, decay }] }, or null. No objectives: a Salvage challenge.
// stopped: also when the countdown stands still, as we may have left it.
function read(bytes, map, stopped = false) {
  const level = new Level(bytes), salvage = map.startsWith('SALVAGE'), ui = level.part('\\SURVIVORUILOGIC'), clock = salvage ? level.part(`\\MISSION_${map}`) : ui;
  if (!clock) return null;
  const shown = new Set(level.functions(clock).filter((f) => f.fn === P.display).map((f) => f.id)), given = level.params(clock);
  const thinker = level.functions(clock).find((f) => f.fn === P.thinker && level.links(clock).some((l) => l.from === f.id && shown.has(l.to))), delay = given.get(thinker?.id)?.find((x) => x.param === P.delay && x.type === FLOAT);
  if (!delay) return null;
  const tick = { ref: delay.ref, value: Number(bytes.readFloatLE(level.u(delay.ref) * 4 + 4).toFixed(4)) };
  if (salvage) return { level, tick, objectives: [] };
  const inputs = new Map(), links = level.links(ui), objectives = [{}, {}, {}];
  for (const [entity, params] of given) { const what = CALLS[params.find((x) => x.value in CALLS)?.value]; if (what) for (const l of links) if (l.from === entity && INPUTS.includes(l.param)) inputs.set(l.toParam, [INPUTS.indexOf(l.param), what]); }
  for (const part of level.parts) {
    const used = level.functions(part).filter((f) => f.fn === ui.id); if (!used.length) continue;
    const params = level.params(part);
    for (const f of used) for (const x of params.get(f.id) ?? []) if (x.type === INTEGER && inputs.has(x.param)) { const [n, what] = inputs.get(x.param); objectives[n][what] = { ref: x.ref, value: x.value }; }
  }
  return objectives.every((o) => o.score?.value > 0 && (o.decay?.value > 0 || (stopped && o.decay))) ? { level, tick, objectives } : null;
}

const minutes = (o, tick) => o.score.value / o.decay.value * tick.value / 60, tidy = (n) => String(Number(n.toFixed(1))), times = (v) => (v === undefined ? 1 : Number(String(v).slice(1)));
const table = (level, type, get) => { const out = new Map(); for (let i = 0; i < level.values.count; i++) { const r = level.u(level.values.at + i * 4); if (level.u(r * 4) === type) { const v = get(r * 4 + 4); if (!out.has(v)) out.set(v, r); } } return [...out].sort((a, b) => a[0] - b[0]); };
const nearest = (list, wanted) => list.reduce((best, x) => (Math.abs(x[0] - wanted) < Math.abs(best[0] - wanted) ? x : best));

// What the values of the mods make of a map: { tick: [value, ref], objectives: [{ score, decay: [value, ref] }] }. null: as it is.
function plan(map, { level, tick, objectives }, values) {
  const time = times(values['all.time']), floats = () => table(level, FLOAT, (p) => level.b.readFloatLE(p));
  if (!objectives.length) { const f = times(values[`${map}.time`] ?? values['all.time']); return f === 1 ? null : { tick: nearest(floats(), tick.value * f), objectives: [] }; }
  const still = values['all.still'] === 'yes', wanted = objectives.map((o, i) => {
    const own = (what) => values[`${map}.${i + 1}.${what}`], score = Math.min(MOST, Math.max(1, Math.round(Number(own('score') ?? o.score.value * times(values['all.score'])))));
    return { score, rate: score / ((own('time') !== undefined ? Number(own('time')) : minutes(o, tick) * time) * 60) }; // points a second
  });
  if (!still && wanted.every((w, i) => w.score === objectives[i].score.value && Math.abs(w.rate * tick.value / objectives[i].decay.value - 1) < 1e-6)) return null;
  const ints = table(level, INTEGER, (p) => level.b.readInt32LE(p)).filter(([v]) => v >= 0 && v < LEAST_SCORE);
  if (still) return { tick: [tick.value, level.u(tick.ref)], objectives: wanted.map((w) => ({ score: w.score, decay: nearest(ints, 0) })) };
  let best = null;
  for (const t of [[tick.value, level.u(tick.ref)], ...floats().filter(([v]) => v > tick.value && v <= 1)]) {
    const decays = wanted.map((w) => nearest(ints, Math.max(1, w.rate * t[0]))), off = Math.max(...decays.map((d, i) => Math.abs(d[0] / (wanted[i].rate * t[0]) - 1)));
    if (!best || off < best.off - 1e-9) best = { off, tick: t, objectives: wanted.map((w, i) => ({ score: w.score, decay: decays[i] })) };
    if (off < 0.015) break; // the shortest tick that is close enough
  }
  return best;
}

// Answers { address: { original, now } } for a map.
function describe(map, found, values) {
  if (!found.objectives.length) { const v = values[`${map}.time`] ?? values['all.time']; return { [`${map}.time`]: { original: '1', now: v?.slice(1) ?? '1' } }; }
  const p = plan(map, found, values), out = {};
  found.objectives.forEach((o, i) => {
    const mine = p?.objectives[i], at = `${map}.${i + 1}`;
    out[`${at}.score`] = { original: String(o.score.value), now: String(mine?.score ?? o.score.value) };
    const was = minutes(o, found.tick), real = mine?.decay[0] ? mine.score / mine.decay[0] * p.tick[0] / 60 : was, asked = Number(values[`${at}.time`] ?? was * times(values['all.time']));
    out[`${at}.time`] = { original: tidy(was), now: tidy(Math.abs(real / asked - 1) < 0.03 ? asked : real) }; // the game's own numbers are no more exact than that
  });
  return out;
}
const GENERAL = { 'all.time': '1', 'all.score': '1', 'all.still': 'no' };

// Is this a value we can use? Answers how it is kept.
function check(address, value) {
  const v = String(value), n = Number(v.replace(/^\*/, '')), no = () => { throw new Error(`"${address}" cannot be ${v}`); };
  if (address === 'all.still') return v === 'yes' ? v : no();
  if (/^(all\.(time|score)|SALVAGEMODE\d+\.time)$/.test(address)) return n >= 0.25 && n <= 10 ? `*${n}` : no();
  if (/^CHALLENGEMAP\d+\.[123]\.score$/.test(address)) return n >= 1 && n <= MOST ? String(Math.round(n)) : no();
  if (/^CHALLENGEMAP\d+\.[123]\.time$/.test(address)) return n >= 0.1 && n <= 600 ? String(n) : no();
  throw new Error(`there is no "${address}" in the challenges`);
}

// Answers [[place, original, new]], like loot.js.
function patches(bytes, map, values) {
  const found = read(bytes, map), p = found && plan(map, found, values), out = [];
  if (!p) return out;
  const { level, tick, objectives } = found, point = (ref, to) => { if (level.u(ref) !== to) out.push([ref, level.u(ref), to]); };
  point(tick.ref, p.tick[1]);
  const scores = p.objectives.map((o, i) => [objectives[i].score, o.score]).filter(([s, v]) => s.value !== v);
  if (scores.length) {
    const uses = new Map(scores.map(([s]) => [level.u(s.ref), 0]));
    for (let at = 0; at + 4 <= bytes.length; at += 4) { const v = bytes.readUInt32LE(at); if (uses.has(v)) uses.set(v, uses.get(v) + 1); }
    for (const [s, v] of scores) {
      const r = level.u(s.ref);
      if (s.value >= LEAST_SCORE && uses.get(r) <= 2) out.push([r * 4 + 4, s.value, v]); // named by its own reference and by the list of values: nothing else uses it
      else point(s.ref, nearest(table(level, INTEGER, (q) => bytes.readInt32LE(q)).filter(([x]) => x > 0), v)[1]);
    }
  }
  p.objectives.forEach((o, i) => { if (level.u(objectives[i].decay.ref) !== o.decay[1] && objectives[i].decay.value !== o.decay[0]) point(objectives[i].decay.ref, o.decay[1]); });
  return out;
}

module.exports = { FILE, GENERAL, mapOf, read, describe, check, patches };
