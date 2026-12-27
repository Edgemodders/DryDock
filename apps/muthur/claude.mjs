// Claude as MUTHUR's engine: one turn, through Anthropic's own SDK and the player's own key.
import { mistake } from './tools.mjs';

export const MODELS = [
  { id: 'claude-opus-5-6', name: 'Claude Opus 5.6', about: 'The best at writing mods' },
  { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6', about: 'Half the price' },
];
// Dollars for a million tokens: input, output, read from the cache, written to the cache. The older ones step in when a safety check stops the chosen model.
const PRICES = { 'claude-opus-5-6': [4, 20, 0.2, 5], 'claude-sonnet-5-6': [2, 10, 0.1, 2.5], 'claude-opus-5-5': [4, 20, 0.2, 5], 'claude-opus-5': [5, 25, 0.5, 6.25], 'claude-opus-4-8': [5, 25, 0.5, 6.25], 'claude-sonnet-5-5': [2, 10, 0.1, 2.5], 'claude-sonnet-5': [2, 10, 0.2, 2.5] };
const price = (model, u) => {
  const [input, output, read, write] = PRICES[model] ?? PRICES['claude-opus-4-8'];
  return ((u.input_tokens ?? 0) * input + (u.output_tokens ?? 0) * output + (u.cache_read_input_tokens ?? 0) * read + (u.cache_creation_input_tokens ?? 0) * write) / 1e6;
};
export const cost = (message) => (message.usage.iterations?.length ? message.usage.iterations.reduce((sum, i) => sum + price(i.model ?? message.model, i), 0) : price(message.model, message.usage));

const STEPS = 60; // requests in one turn
const STOPPED = 'The player stopped this before it ran.';

// messages: this chat's history. It is only ever added to: Claude's thinking is tied to everything before it.
// say: { text(), more(text), note(text), doing(text), spent(dollars, size of the chat in tokens) }. run(name, input): one tool call. Resolves with a message for the player, or null.
export async function turn({ key, url, model, system, tools, messages, signal, say, run }) {
  const { default: Anthropic } = await import('./vendor/anthropic.mjs');
  const client = new Anthropic({ apiKey: key, authToken: null, baseURL: url ?? 'https://api.anthropic.com', logLevel: 'off' });
  try { return await loop(Anthropic, client, { model, system, tools, messages, signal, say, run }); } catch (e) {
    if (signal.aborted) return null;
    if (e instanceof Anthropic.AuthenticationError) throw Object.assign(new Error('Anthropic does not accept your key. Press Model and paste a new one.'), { badKey: true });
    if (e instanceof Anthropic.PermissionDeniedError) throw new Error(`Your key may not use this model: ${e.message}`);
    if (e instanceof Anthropic.RateLimitError) throw new Error('Too many requests for your Anthropic account right now. Wait a minute, then say "go on".');
    if (e instanceof Anthropic.APIConnectionError) throw new Error(`Could not reach Anthropic. Is the internet there? If a firewall asks about DryDock.exe or blocks it, allow it: ${process.execPath}`);
    if (e instanceof Anthropic.APIError) throw new Error(/credit balance/i.test(e.message) ? 'Your Anthropic account has no credit left. Add some at platform.claude.com, under Billing.' : `Anthropic answered: ${e.message}`);
    throw e;
  }
}

async function loop(Anthropic, client, { model, system, tools, messages, signal, say, run }) {
  for (let step = 0, failed = 0; step < STEPS; step++) {
    const stream = client.beta.messages.stream({
      model, max_tokens: 128_000, output_config: { effort: 'medium' }, thinking: { type: 'adaptive', display: 'updates' },
      betas: ['thinking-display-updates-2026-08-18', 'server-side-fallback-2026-07-01'], fallbacks: 'default',
      cache_control: { type: 'ephemeral' }, system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      tools: tools.map((t) => ({ ...t, eager_input_streaming: true })), messages,
    }, { signal });
    const inputs = new Map(); // a call's input exactly as it came: the SDK repairs a broken one without a word
    let block = null, note = '';
    say.doing('Thinking');
    stream.on('streamEvent', (e) => {
      if (e.type === 'content_block_start') { block = e.content_block; note = ''; if (block.type === 'text') say.text(); if (block.type === 'tool_use') inputs.set(block.id, ''); }
      else if (e.type === 'content_block_delta') {
        if (e.delta.type === 'text_delta') say.more(e.delta.text);
        else if (e.delta.type === 'thinking_delta') note += e.delta.thinking;
        else if (e.delta.type === 'input_json_delta' && inputs.has(block?.id)) { const all = inputs.get(block.id) + e.delta.partial_json; inputs.set(block.id, all); if (all.length > 300) say.doing(`Writing, ${(all.length / 1000).toFixed(1)} KB`); }
      } else if (e.type === 'content_block_stop') { if (note.trim()) say.note(note.trim()); note = ''; if (block?.type === 'text') say.doing('Thinking'); }
    });
    let answer;
    try { answer = await stream.finalMessage(); failed = 0; } catch (e) {
      if (signal.aborted || e instanceof Anthropic.APIError || failed++ >= 2) throw e;
      continue; // the stream broke off: the same request again
    }
    const u = answer.usage; say.spent(cost(answer), (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0));
    if (answer.stop_reason === 'refusal') return `Claude's safety check stopped this answer${answer.stop_details?.category ? ` (${answer.stop_details.category})` : ''}. Ask in another way, or start a new chat.`;
    const calls = answer.content.filter((b) => b.type === 'tool_use');
    if (answer.stop_reason === 'model_context_window_exceeded') return 'This chat is too long to go on. Start a new one.';
    if (calls.length && answer.stop_reason !== 'tool_use') return `The answer was cut off (${answer.stop_reason}), so its last step did not run. Say "go on" to try again.`;
    messages.push({ role: 'assistant', content: answer.content });
    if (!calls.length) return answer.stop_reason === 'end_turn' ? null : `The answer was cut off (${answer.stop_reason}).`;
    const results = [];
    for (const c of calls) { // one after the other: the player may have to answer
      let input, bad = false, content;
      try { input = JSON.parse(inputs.get(c.id) || '{}'); bad = !!mistake(c.name, input); } catch { bad = true; }
      if (signal.aborted) content = { failed: true, blocks: [{ type: 'text', text: STOPPED }] };
      else if (bad && input === undefined) content = { failed: true, blocks: [{ type: 'text', text: JSON.stringify({ INVALID_JSON: inputs.get(c.id) }) }] };
      else content = await run(c.name, input);
      results.push({ type: 'tool_result', tool_use_id: c.id, ...(content.failed && { is_error: true }),
        content: content.blocks.map((b) => (b.type === 'image' ? { type: 'image', source: { type: 'base64', media_type: 'image/png', data: b.data } } : { type: 'text', text: b.text })) });
    }
    messages.push({ role: 'user', content: results });
    if (signal.aborted) return null;
  }
  return 'That were many steps in one go. Say "go on" to continue.';
}
