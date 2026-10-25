// Fake `claude -p` for unit tests. Behaviour chosen by FAKE_CLAUDE_MODE.
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { input += d; });
const mode = process.env.FAKE_CLAUDE_MODE || 'ok';
const result = (extra = {}) => JSON.stringify({
  type: 'result', subtype: 'success', is_error: false, result: 'x',
  structured_output: { label: 'phishing', score: 0.9, reasons: ['stdin:' + input], attackTags: [] },
  modelUsage: { 'claude-opus-5-5': { outputTokens: 10 } },
  ...extra,
});
if (mode === 'hang') {
  setInterval(() => {}, 1000);
} else if (mode === 'flood') {
  const chunk = 'x'.repeat(64 * 1024);
  const pump = () => { while (process.stdout.write(chunk)) { /* keep writing */ } process.stdout.once('drain', pump); };
  pump();
} else {
  process.stdin.on('end', () => {
    if (mode === 'bad') { process.stdout.write('not json'); process.exit(0); }
    if (mode === 'exit1') { process.stderr.write((process.env.FAKE_CLAUDE_STDERR || 'Not logged in') + '\n'); process.exit(1); }
    if (mode === 'iserror') { process.stdout.write(result({ is_error: true, subtype: 'error_max_turns', result: 'r'.repeat(500) })); process.exit(0); }
    process.stdout.write(result());
    process.exit(0);
  });
}
