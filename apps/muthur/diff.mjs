// Which lines a change removes and adds, with a few lines around each place.
const CONTEXT = 3, MOST = 400, CELLS = 4_000_000; // lines around a change; lines shown; how much is worth comparing
const linesOf = (text) => (text === '' ? [] : text.replace(/\n$/, '').split('\n'));

export function diff(before, after) {
  const a = linesOf(before), b = linesOf(after);
  let top = 0, endA = a.length, endB = b.length;
  while (top < endA && top < endB && a[top] === b[top]) top++;
  while (endA > top && endB > top && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const x = a.slice(top, endA), y = b.slice(top, endB), middle = [];
  if (x.length * y.length > CELLS) middle.push(...x.map((t) => ['-', t]), ...y.map((t) => ['+', t]));
  else {
    // The longest run of lines both have in common, from the end; then walk it from the start.
    const w = y.length + 1, best = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) best[i * w + j] = x[i] === y[j] ? best[(i + 1) * w + j + 1] + 1 : Math.max(best[(i + 1) * w + j], best[i * w + j + 1]);
    for (let i = 0, j = 0; i < x.length || j < y.length;) {
      if (i < x.length && j < y.length && x[i] === y[j]) { middle.push([' ', x[i]]); i++; j++; }
      else if (i < x.length && (j >= y.length || best[(i + 1) * w + j] >= best[i * w + j + 1])) middle.push(['-', x[i++]]);
      else middle.push(['+', y[j++]]);
    }
  }
  const all = [...a.slice(0, top).map((t) => [' ', t]), ...middle, ...a.slice(endA).map((t) => [' ', t])];
  const near = new Uint8Array(all.length);
  all.forEach(([t], k) => { if (t !== ' ') near.fill(1, Math.max(0, k - CONTEXT), k + CONTEXT + 1); });
  const lines = [];
  all.forEach((l, k) => { if (near[k]) lines.push(l); else if (!k || near[k - 1]) lines.push(['@', '...']); });
  return { lines: lines.slice(0, MOST), more: Math.max(0, lines.length - MOST), added: middle.filter(([t]) => t === '+').length, removed: middle.filter(([t]) => t === '-').length };
}
