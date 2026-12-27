'use strict';
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const button = (text, fn, active) => { const b = el('dd-button', text); b.toggleAttribute('active', !!active); b.onclick = fn; return b; };
const say = (t, more) => drydock.send({ t, ...more });
let state = null, events = [], rows = [], view = 'log';

// ---------- Markdown: only what an answer needs, built as elements, so nothing in a text can become a tag ----------
function inline(to, text) {
  for (const [, code, bold, rest] of text.matchAll(/`([^`]+)`|\*\*([^*]+)\*\*|([^`*]+|[`*])/g)) to.append(code !== undefined ? el('code', code) : bold !== undefined ? el('b', bold) : rest);
  return to;
}
function markdown(text) {
  const out = [], lines = text.split('\n');
  let list = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) { const code = []; while (++i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i]); out.push(el('pre', code.join('\n'))); list = null; continue; }
    const item = /^\s*(?:([-*])|\d+[.)]) (.*)$/.exec(line);
    if (item) { const kind = item[1] ? 'ul' : 'ol'; if (list?.localName !== kind) out.push(list = el(kind)); list.append(inline(el('li'), item[2])); continue; }
    if (!line.trim()) { if (!/^\s*(?:[-*]|\d+[.)]) /.test(lines[i + 1] ?? '')) list = null; continue; }
    list = null;
    const head = /^#{1,6} (.*)$/.exec(line);
    out.push(head ? inline(el('h4'), head[1]) : /^\|.*\|\s*$/.test(line) ? el('code', line) : inline(el('p'), line));
  }
  return out;
}

// ---------- the chat ----------
function draw(e, n) {
  if (e.type === 'user') return el('div', e.text, 'user');
  if (e.type === 'text') { const d = el('div', undefined, 'text'); d.append(...markdown(e.text)); return d; }
  if (e.type === 'note') return el('div', e.text, 'note');
  if (e.type === 'tool') { const d = el('div', e.text, 'tool'); if (e.error) d.append(el('span', e.error, 'bad')); return d; }
  if (e.type === 'changed') {
    const d = el('div', undefined, 'row small'), what = el('span', e.created ? 'Created ' : 'Changed ', 'grow dim');
    what.append(el('code', e.file)); d.append(what, e.undone ? el('span', 'Undone', 'dim') : button('Undo', () => say('undo', { n })));
    return d;
  }
  if (e.type === 'end') return e.problem ? el('div', e.problem, 'problem') : el('div', e.stopped ? 'Stopped' : e.cost ? `$${e.cost.toFixed(3)}` : '', 'end');
  if (e.type !== 'ask') return el('div');
  const card = el('div', undefined, `card${e.answer ? ' done' : ''}`), title = el('div');
  if (e.kind === 'on') {
    title.append('MUTHUR wants to turn on ', el('b', e.name), '.');
    card.append(title, ...(e.node ? [el('div', 'A Node mod can read and change anything on this PC. This one runs the code in its folder, and runs it again whenever that code changes.', 'dim small')] : []));
  } else {
    title.append(`MUTHUR wants to ${e.created ? 'create' : 'change'} `, el('code', e.file), ...(e.added ? [' ', el('span', `+${e.added}`, 'add')] : []), ...(e.removed ? [' ', el('span', `-${e.removed}`, 'del')] : []));
    const diff = el('pre', undefined, 'diff'); diff.tabIndex = 0;
    diff.append(...e.lines.map(([t, text]) => el('div', t === '@' ? text : `${t} ${text}`, { '+': 'add', '-': 'del', '@': 'dim' }[t])), ...(e.more ? [el('div', `... and ${e.more} more lines`, 'dim')] : []));
    card.append(title, diff);
  }
  if (e.answer) card.append(el('div', e.answer, 'dim small'));
  else {
    const row = el('div', undefined, 'row'), give = (answer) => () => say('answer', { answer });
    row.append(button('Allow', give('yes'), true), ...(e.kind === 'on' ? [] : [button('Allow all in this chat', give('all'))]), button('Deny', give('no')));
    card.append(row);
  }
  return card;
}
function follow(fn) { const l = $('log'), atEnd = l.scrollHeight - l.scrollTop - l.clientHeight < 60; fn(); if (atEnd) l.scrollTop = l.scrollHeight; }
function drawAll() {
  rows = events.map(draw);
  $('log').replaceChildren(...(rows.length ? rows : [el('p', 'I can write DryDock mods for you, run them, and find out what is wrong with one. Tell me what you would like to see while you play.', 'dim'),
    ...['Make a HUD with my health and how lit I am.', 'Warn me when the Alien is close.', 'What do my mods do, and is anything wrong with them?'].map((t) => button(t, () => { $('prompt').value = t; $('prompt').focus(); }))]));
  $('log').scrollTop = $('log').scrollHeight;
}
let late = new Set(); // texts that grew since the last picture
function redraw(n) { const next = draw(events[n], n); rows[n]?.replaceWith(next); rows[n] = next; }

// ---------- models and chats ----------
const item = (name, about, now, ...buttons) => { const d = el('div', undefined, `item${now ? ' now' : ''}`), t = el('div', undefined, 'grow'); t.append(el('b', name), el('span', about, 'dim small')); d.append(t, ...buttons); return d; };
function drawModels() {
  if (!state) { $('panel').replaceChildren(el('p', 'Starting...', 'dim')); return; } // drawn again when its Node part answers
  const pick = (m) => item(m.name, m.about, m.id === state.model, m.id === state.model ? el('span', 'In use', 'dim small') : button('Use', () => { say('model', { model: m.id }); show('log'); }));
  const o = state.opencode, f = o.fetching, out = [el('h2', 'Claude'), el('p', 'By Anthropic, with your own API key. You pay Anthropic for what you use: often a few cents for a question, more for a whole mod. The chat shows what it has cost. Anthropic keeps chats with Opus 5.6 for 30 days, for safety checks.', 'dim small')];
  if (state.hasKey) out.push(...state.claude.map(pick));
  const keys = el('div', undefined, 'row');
  keys.append(button(state.hasKey ? 'Paste another key' : 'Paste my key', () => say('paste key'), !state.hasKey), ...(state.hasKey ? [button('Forget my key', () => say('forget key'))] : []));
  if (state.badKey) out.push(el('div', 'Anthropic does not accept the saved key.', 'problem'));
  out.push(el('p', state.hasKey ? 'Your key is saved, encrypted for your Windows user.' : 'Make a key at platform.claude.com, under API keys, and copy it. Then press the button: DryDock takes it from the clipboard and saves it encrypted for your Windows user.', 'dim small'), keys);
  out.push(el('h2', 'OpenCode'), el('p', 'Free models, with no key and no account. They are slower and make more mistakes. The makers of some of them may use your chats to train their models, so tell them nothing private.', 'dim small'));
  if (o.problem) out.push(el('div', o.problem, 'problem'));
  if (f) out.push(el('p', f.checking ? 'Asking OpenCode for its models. The first time takes up to a minute.' : `Downloading: ${(f.got / 1e6).toFixed(0)} of ${((f.total || 80e6) / 1e6).toFixed(0)} MB`));
  else if (!o.there) out.push(el('p', 'This needs the OpenCode program (MIT licence): 80 MB from npm, 213 MB on your drive.', 'dim small'), Object.assign(el('div', undefined, 'row')));
  if (!f && !o.there) out.at(-1).append(button('Get OpenCode', () => say('get opencode')));
  out.push(...o.models.map(pick));
  $('panel').replaceChildren(...out);
}
function drawChats({ now, chats }) {
  $('panel').replaceChildren(el('h2', 'Chats'), ...(chats.length ? chats.map((c) => item(c.title || 'Untitled', `${new Date(c.updated).toLocaleString()}${c.free ? ', free' : `, $${c.cost.toFixed(2)}`}`, c.id === now,
    ...(c.id === now ? [el('span', 'This one', 'dim small')] : [button('Open', () => { say('open', { id: c.id }); show('log'); }), button('Delete', () => say('remove', { id: c.id }))]))) : [el('p', 'None yet.', 'dim')]));
}
function show(what) {
  view = view === what ? 'log' : what;
  $('log').hidden = view !== 'log'; $('panel').hidden = view === 'log';
  for (const id of ['model', 'chats']) $(id).toggleAttribute('active', view === id);
  if (view === 'model') drawModels();
  if (view === 'chats') say('chats');
  if (view === 'log') $('log').scrollTop = $('log').scrollHeight;
}
function drawStatus() {
  const m = [...state.claude, ...state.opencode.models].find((x) => x.id === state.model);
  $('cost').textContent = `${m?.name ?? state.model.replace('opencode/', '')}${state.free === false ? `. This chat: $${state.cost.toFixed(3)}` : ''}`;
  $('send').hidden = state.busy; $('stop').hidden = !state.busy; $('doing').hidden = !state.busy; $('doing').textContent = state.doing;
  for (const id of ['new', 'chats', 'model']) $(id).toggleAttribute('disabled', state.busy);
  if (view === 'model') drawModels();
}

function send() {
  const text = $('prompt').value;
  if (!text.trim() || !state || state.busy) return;
  const ready = state.model.startsWith('opencode/') ? state.opencode.there : state.hasKey;
  if (!ready) { if (view !== 'model') show('model'); return; } // what was typed stays
  $('prompt').value = ''; $('problem').hidden = true; if (view !== 'log') show('log');
  say('ask', { text });
}
$('prompt').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } };
$('send').onclick = send; $('stop').onclick = () => say('stop'); $('new').onclick = () => { say('new'); if (view !== 'log') show('log'); $('prompt').focus(); };
$('model').onclick = () => show('model'); $('chats').onclick = () => show('chats');

const hear = {
  status: (m) => { const first = !state; state = m; drawStatus(); if (first && !m.hasKey && !m.opencode.there) show('model'); },
  doing: (m) => { if (state) { state.doing = m.text; $('doing').textContent = m.text; } },
  chat: (m) => { ({ events } = m); drawAll(); },
  event: (m) => follow(() => { if (!events.length) $('log').replaceChildren(); events[m.n] = m.event; $('log').append(rows[m.n] = draw(m.event, m.n)); }),
  change: (m) => follow(() => { events[m.n] = m.event; redraw(m.n); }),
  more: (m) => { events[m.n].text += m.text; if (!late.size) requestAnimationFrame(() => { follow(() => late.forEach(redraw)); late = new Set(); }); late.add(m.n); },
  chats: (m) => { if (view === 'chats') drawChats(m); },
  pick: () => { if (view !== 'model') show('model'); },
  problem: (m) => { $('problem').textContent = m.text; $('problem').hidden = false; setTimeout(() => { $('problem').hidden = true; }, 12_000); },
};
let heard = false;
drydock.on((m) => {
  if (m.event === 'mod') { heard = true; hear[m.data?.t]?.(m.data); }
  if (m.event === 'apps' && !state) say('hello');
});
drawAll();
const hello = setInterval(() => { if (heard) clearInterval(hello); else say('hello'); }, 700); // its Node part may still be starting
say('hello');
