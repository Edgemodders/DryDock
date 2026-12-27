// Stands in for the OpenCode program: reads the same settings, reaches MUTHUR's tools the same way, prints the same kind of lines.
const fs = require('node:fs');
const [cmd, ...args] = process.argv.slice(2), print = (o) => console.log(JSON.stringify({ sessionID: 'ses_1', ...o }));
const config = JSON.parse(fs.readFileSync(process.env.OPENCODE_CONFIG, 'utf8'));
if (cmd === 'models') { console.log('opencode/big-pickle\nopencode/other-free\n'); process.exit(); }
(async () => {
  let text = ''; for await (const d of process.stdin) text += d;
  const { url, headers } = config.mcp.drydock;
  const call = async (method, params, h = headers) => { const r = await fetch(url, { method: 'POST', headers: { ...h, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }); return r.ok ? JSON.parse(/^data: (.*)$/m.exec(await r.text())[1]).result : r.status; };
  const checks = { args: args.join(' '), refused: await call('tools/list', {}, { Authorization: 'Bearer wrong' }), tools: (await call('tools/list')).tools.length, off: Object.values(config.permission).every((p) => p === 'deny'),
    leaks: Object.keys(process.env).filter((k) => /ANTHROPIC|TOKEN|SECRET|API_KEY/i.test(k)), briefing: fs.readFileSync(config.instructions[0], 'utf8').includes('drydock_') };
  fs.writeFileSync(`${process.env.OPENCODE_CONFIG}.checks`, JSON.stringify(checks));
  if (text.includes('hang')) { setInterval(() => {}, 1000); return; }
  print({ type: 'step_start' });
  const game = await call('tools/call', { name: 'game', arguments: {} });
  const wrote = await call('tools/call', { name: 'write_file', arguments: { path: 'free-mod/readme.txt', content: 'hello' } });
  print({ type: 'text', part: { text: `Health ${JSON.parse(game.content[0].text).player.health}. ${wrote.content[0].text} You said: ${text}` } });
})();
