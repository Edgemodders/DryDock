// The Alien's behaviour trees in plain words, and the page that changes them. A tree is read from the top at every moment: its steps answer
// "it works", "it fails" or "still busy", and that decides which step comes next.
'use strict';
const Trees = (() => {
  const FILE = 'BINARY_BEHAVIOR/_DIRECTORY_CONTENTS.BML';
  const NAMES = {
    alien_behave: 'The Alien: where it all starts', alien_attack: 'Attack', alien_attack_core: 'Attack: the chase and the strike', alien_attack_core_checks: 'Attack: when it gives up', alien_attack_precondition: 'Attack: when it starts', alien_attack_precondition_visual: 'Attack: when it sees you',
    alien_threat_aware: 'Facing a weapon it fears', alien_flamed_unaware: 'Burned without seeing you', alien_hitandrun: 'Hit and run', alien_breakout: 'Fleeing into a vent', alien_scripted_withdrawl: 'Called back into the vents',
    alien_ambush: 'Waiting in ambush', alien_backstage_ambush: 'Ambush from the vents', alien_backstage_stalk: 'Following you through the vents', alien_in_vent: 'You are in a vent', alien_in_vent_threat_aware: 'You are in a vent with a weapon it fears',
    alien_suspect_target_response: 'It noticed something', alien_all_search_variants: 'Search: which kind', alien_systematic_search: 'Search: room by room', alien_systematic_search_precondition: 'Search: when it starts', alienversionplayerishiding: 'You are hiding',
    alien_suspicious_item_common: 'A suspicious thing: what it does', alien_suspicious_item_high: 'A suspicious thing: urgent', alien_suspicious_item_medium: 'A suspicious thing: normal', alien_suspicious_item_low: 'A suspicious thing: minor', alien_target_is_npc: 'Its prey is not you',
  };
  const WORDS = {
    Behavior: 'Start', SelectorLinear: 'Try in turn, until one works', SequenceLinear: 'Do in turn, while each works', SequenceStateless: 'Do in turn, checking from the first each time', SelectorPercentage: 'Pick one by chance', DecoratorPercentage: 'Chance', DecoratorBranch: 'Part', DecoratorTimer: 'Start a timer, then', DecoratorLockBestVents: 'Reserve the best vents, then', DecoratorAwarenessState: 'Be', ReferencedBehavior: 'Go to',
    ActionSuccess: 'Works', ActionFail: 'Fails', ActionIdle: 'Wait', ActionIdleTime: 'Wait for a time', ActionForceIdle: 'Stop what it is doing', ActionMeleeAttack: 'Strike', ActionHitTargetAndRun: 'Strike and run', ActionBreakout: 'Flee into a vent', ActionPerformAmbush: 'Wait in ambush', ActionBackstageAreaSweep: 'Roam the vents', ActionPerformRole: 'Do a job', ActionThreatAware: 'Threaten', ActionAffectedByFlameThrower: 'Shrink back from the fire', ActionStartTimer: 'Start a timer', ActionStartTimerRandom: 'Start a timer of random length', ActionExpireTimer: 'End a timer', ActionSetLogicCharacterFlags: 'Set a mark', ActionSetFrameFlag: 'Set a mark for this moment', ActionSetWithdrawState: 'Set its retreat to', ActionDebugMenuLinkItem: 'Test menu entry',
    ConditionHasMotivation: 'Does it want to', ConditionLogicCharacterFlags: 'Is the mark set', ConditionTargetLogicCharacterFlags: 'Is the mark set on its target', ConditionIsFrameFlagSet: 'Is the mark for this moment set', ConditionHasTimerExpired: 'Is the timer over', ConditionAlienIsAllowed: 'May it', ConditionHasKilltrap: 'Is there a place for a trap', ConditionHasAmbushPoint: 'Is there a place for an ambush', ConditionIsBackstage: 'Is it in the vents', ConditionHaveTarget: 'Does it have a target', ConditionTargetIsPlayer: 'Is its target you', ConditionIsSenseActivationAbove: 'Does it sense', ConditionIsAnySenseActivationAbove: 'Does it sense anything', ConditionTargetIsWithinDistance: 'Is its target within', ConditionTargetIsWithinRoutingDistance: 'Is its target within, on foot', ConditionTargetIsWithinDistanceUnobscured: 'Is its target within, in plain view', ConditionTargetIsWithinDistanceThreshold: 'Is its target within', ConditionDebugMenuLinkTest: 'Test switch', ConditionIsGaugeAmountAbove: 'Is the gauge above',
  };
  const kind = (node) => node.attrs.Class.replace(/.*\.Nodes\./, '');
  const spaced = (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase();
  const plain = (v) => spaced(v.replace(/:-?\d+$/, '').replace(/_(BRANCH|MOTIVATION|TIMER)(?=$|:)/, ''));
  const treeKey = (name) => name.replace(/\.(bml|xml)$/i, '').toLowerCase();
  const title = (name) => NAMES[treeKey(name)] ?? plain(treeKey(name));
  const HIDDEN = new Set(['Class', 'Name', 'ChildStateType', 'RequestShutDownSpeed', 'QueryID', 'ReferenceFilename', 'OnlyIncreaseExistingEndTime', 'In_Game_Menu_Text']);
  const words = (node) => {
    const k = kind(node), a = node.attrs, w = WORDS[k] ?? (() => { const s = spaced(k.replace(/^(Condition|Action|Decorator)/, '')); return s[0].toUpperCase() + s.slice(1); })();
    if (k === 'ReferencedBehavior') return `${w}: ${title(a.ReferenceFilename ?? '')}`;
    const more = Object.entries(a).filter(([n]) => !HIDDEN.has(n)).map(([n, v]) => (/^-?[\d.]+$/.test(v) || /^(True|False)$/.test(v) ? `${spaced(n)} ${v.toLowerCase()}` : plain(v)));
    return `${w}${a.In_Game_Menu_Text ? ` "${a.In_Game_Menu_Text.replace(/_/g, ' ')}"` : ''}${more.length ? `: ${more.join(', ')}` : ''}${k.startsWith('Condition') ? '?' : ''}`;
  };

  // Every step of the Alien's trees: { node, at (its address), file, answer: 'yes', 'no' or '', depth, kids }.
  let steps = [], roots = [], options = {}; const mine = {};
  async function load() {
    const { tree, mine: changes } = await drydock.files.tree(FILE, 'DIR');
    steps = []; roots = []; options = {}; Object.assign(mine, changes);
    const seen = {};
    const walk = (e, at, file, answer, depth, into) => {
      const n = {};
      for (const k of e.kids) {
        const i = n[k.name] = (n[k.name] ?? -1) + 1, here = `${at}/${k.name}${i ? `[${i}]` : ''}`;
        if (k.name === 'Node') { const s = { node: k, at: here, file, answer, depth, kids: [] }; steps.push(s); into.push(s); for (const [a, v] of Object.entries(k.attrs)) if (/:-?\d+$/.test(v)) (seen[a] ??= new Set()).add(v); walk(k, here, file, '', depth + 1, s.kids); }
        else walk(k, here, file, k.attrs.Identifier === 'ConditionTrue' ? 'yes' : k.attrs.Identifier === 'ConditionFalse' ? 'no' : answer, depth, into);
      }
    };
    for (const f of tree.kids) if (NAMES[treeKey(f.attrs.name ?? '')]) { const r = { name: f.attrs.name, kids: [] }; roots.push(r); walk(f, `DIR/File[name=${f.attrs.name}]`, treeKey(f.attrs.name), '', 0, r.kids); }
    roots.sort((a, b) => (treeKey(b.name) === 'alien_behave') - (treeKey(a.name) === 'alien_behave') || title(a.name).localeCompare(title(b.name)));
    for (const [a, set] of Object.entries(seen)) options[a] = [...set].sort();
  }
  // The steps of a class with these values: find('ConditionHasMotivation', { MotivationType: 'STALK' }, 'alien_behave')
  const find = (cls, values = {}, file) => steps.filter((s) => kind(s.node) === cls && (!file || s.file === file) && Object.entries(values).every(([a, v]) => (s.node.attrs[a] ?? '').replace(/:-?\d+$/, '').toLowerCase().startsWith(v.toLowerCase())));
  const at = (list, attr = 'skip') => list.map((s) => [FILE, `${s.at}@${attr}`]);

  // ---------- the page
  let open = 0, chosen = null; const folded = new Set();
  const changesOf = (s) => Object.keys(mine).filter((a) => a.startsWith(`${s.at}@`));
  function draw(box, { el, set, fail }) {
    const change = async (s, attr, value) => { const a = `${s.at}@${attr}`; try { const status = await drydock.files.set({ [FILE]: { [a]: value } }); if (value === null) delete mine[a]; else mine[a] = value; set(status); show(); } catch (e) { fail(e); } };
    const pick = el('select', { onchange: () => { open = Number(pick.value); chosen = null; show(); } }), list = el('div', { className: 'steps' }), about = el('div', { className: 'about' });
    pick.setAttribute('aria-label', 'Tree');
    box.replaceChildren(el('p', { className: 'dim', textContent: 'What the Alien does, step by step, read from the top at every moment. Pick a step to change it. "Yes" and "no" show what follows each answer.' }), el('div', { className: 'pick' }, el('span', { textContent: 'Tree' }), pick), el('div', { className: 'tree' }, list, about));

    function show() {
      const mark = (r) => steps.filter((s) => s.file === treeKey(r.name) && changesOf(s).length).length;
      pick.replaceChildren(...roots.map((r, i) => el('option', { value: i, textContent: `${title(r.name)}${mark(r) ? ` (${mark(r)} changed)` : ''}`, selected: i === open })));
      const rows = [], top = list.scrollTop;
      const add = (s, off) => {
        const skip = mine[`${s.at}@skip`], fold = s.kids.length > 0 && !skip, b = el('button', { className: `step${off ? ' off' : ''}${changesOf(s).length ? ' mine' : ''}`, onclick: () => { chosen = s; show(); } });
        b.style.paddingLeft = `${s.depth * 14 + 4}px`; b.setAttribute('aria-current', chosen === s);
        const now = { ...s.node, attrs: { ...s.node.attrs, ...Object.fromEntries(changesOf(s).filter((a) => !a.endsWith('@skip')).map((a) => [a.split('@').pop(), mine[a]])) } };
        b.append(el('i', { textContent: fold ? (folded.has(s) ? '▸' : '▾') : '·', onclick: (e) => { if (!fold) return; e.stopPropagation(); folded.has(s) ? folded.delete(s) : folded.add(s); show(); } }), ...(s.answer ? [el('b', { textContent: s.answer, className: s.answer })] : []), el('span', { textContent: words(now) }), ...(skip ? [el('em', { textContent: skip === 'success' ? 'always works' : 'always fails' })] : []));
        rows.push(b);
        if (!folded.has(s)) for (const k of s.kids) add(k, off || !!skip);
      };
      for (const s of roots[open]?.kids ?? []) add(s, false);
      list.replaceChildren(...rows); list.scrollTop = top;
      detail();
    }
    function detail() {
      const s = chosen;
      if (!s) { about.replaceChildren(el('p', { className: 'dim', textContent: 'No step picked.' })); return; }
      const out = [el('h3', { textContent: words(s.node) }), el('p', { className: 'dim', textContent: kind(s.node) })], goes = s.node.attrs.ReferenceFilename;
      if (goes) { const i = roots.findIndex((r) => treeKey(r.name) === treeKey(goes)); if (i >= 0) out.push(el('dd-button', { textContent: 'Open that tree', onclick: () => { open = i; chosen = null; list.scrollTop = 0; show(); } })); }
      const field = (name, input) => { input.setAttribute('aria-label', name); out.push(el('label', {}, el('span', { textContent: name }), input)); };
      if (kind(s.node) !== 'Behavior') {
        const skip = el('select', { onchange: () => change(s, 'skip', skip.value || null) }, ...[['', 'Runs as it should'], ['failure', 'Is skipped, and counts as failed'], ['success', 'Is skipped, and counts as done']].map(([value, textContent]) => el('option', { value, textContent, selected: (mine[`${s.at}@skip`] ?? '') === value })));
        field('This step', skip);
      }
      for (const [a, original] of Object.entries(s.node.attrs)) {
        if (HIDDEN.has(a) && a !== 'OnlyIncreaseExistingEndTime') continue;
        const now = mine[`${s.at}@${a}`] ?? original, choices = /^(True|False)$/.test(original) ? ['True', 'False'] : options[a], save = (v) => change(s, a, v === original ? null : v);
        if (choices) { const i = el('select', { onchange: () => save(i.value) }, ...choices.map((value) => el('option', { value, textContent: plain(value), selected: value === now }))); field(spaced(a), i); }
        else if (/^-?[\d.]+$/.test(original)) { const i = el('input', { value: now, onchange: () => (/^-?\d+(\.\d+)?$/.test(i.value.trim()) ? save(i.value.trim()) : show()), onkeydown: (e) => { if (e.key === 'Enter') i.blur(); } }); field(spaced(a), i); }
        if (now !== original) out.push(el('small', { textContent: `Originally ${plain(original)}` }));
      }
      about.replaceChildren(...out);
    }
    show();
  }
  const css = document.createElement('style');
  css.textContent = `.tree { flex: 1 1 0 !important; min-height: 260px; display: grid; grid-template-columns: minmax(0, 1fr) 250px; gap: 12px; } .steps, .about { overflow: auto; border: 1px solid var(--dd-line); background: var(--dd-panel); scrollbar-color: var(--dd-line) transparent; } .about { padding: 12px; }
.step { display: flex; align-items: baseline; gap: 6px; width: max-content; min-width: 100%; padding: 2px 8px 2px 4px; border: 0; background: none; color: var(--dd-fg); font: 14px/1.35 var(--dd-body); text-align: left; white-space: nowrap; cursor: pointer; } .step:hover, .step:focus-visible { background: var(--dd-line); outline: none; } .step[aria-current="true"] { background: var(--dd-line); box-shadow: inset 3px 0 var(--dd-accent); }
.step i { width: 12px; flex: none; color: var(--dd-dim); font-style: normal; } .step b { font: 600 12px var(--dd-mono); color: var(--dd-dim); } .step b.yes { color: var(--dd-ok); } .step b.no { color: var(--dd-warn); } .step em { color: var(--dd-accent); font-style: normal; } .step.mine span { color: var(--dd-accent); } .step.off { opacity: .4; }
.about h3 { margin: 0 0 4px; font: 600 16px/1.3 var(--dd-display); } .about label { display: block; margin-top: 12px; } .about label span { display: block; margin-bottom: 3px; color: var(--dd-dim); } .about select, .about input { box-sizing: border-box; width: 100%; padding: 5px; border: 1px solid var(--dd-line); background: var(--dd-bg); color: var(--dd-fg); font: 14px var(--dd-body); } .about dd-button { margin-top: 8px; }`;
  document.head.append(css);
  return { load, find, at, draw, reset: (changes) => { for (const a of Object.keys(mine)) delete mine[a]; Object.assign(mine, changes); }, FILE };
})();
