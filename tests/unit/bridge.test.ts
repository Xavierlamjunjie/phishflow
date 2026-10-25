import { describe, it, expect, afterEach } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { buildClaudeArgs, parseClaudeOutput } from '../../bridge/claude';
import { validateTriage } from '../../bridge/validate';
import { createBridgeServer, type Runner } from '../../bridge/server';

const FIXTURE = JSON.stringify({
  type: 'result', subtype: 'success', is_error: false, result: '{"label":"phishing"}',
  structured_output: { label: 'phishing', score: 0.97, reasons: ['Lookalike domain'], attackTags: ['credential-phishing', 'T1566.002'] },
  modelUsage: { 'claude-opus-5-5': { inputTokens: 2, outputTokens: 469 } }, total_cost_usd: 0.021,
});
const withOut = (patch: Record<string, unknown>) => JSON.stringify({ ...JSON.parse(FIXTURE), ...patch });

describe('buildClaudeArgs', () => {
  it('args disable all tools and never use --bare', () => {
    const args = buildClaudeArgs({});
    expect(args[args.indexOf('--tools') + 1]).toBe('');
    for (const f of ['--safe-mode', '--strict-mcp-config', '--no-session-persistence']) expect(args).toContain(f);
    expect(args).not.toContain('--bare');
  });
  it('email text never appears in args', () => {
    expect(buildClaudeArgs({ model: 'x' }).join(' ')).not.toContain('Someone has your password');
  });
  it('adds model when given', () => {
    const a = buildClaudeArgs({ model: 'sonnet' });
    expect(a.slice(-2)).toEqual(['--model', 'sonnet']);
  });
});

describe('parseClaudeOutput', () => {
  it('reads structured_output and model', () => {
    const r = parseClaudeOutput(FIXTURE);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.triage.model).toBe('claude-opus-5-5');
      expect(r.triage.provider).toBe('claude-code');
      expect(r.triage.label).toBe('phishing');
    }
  });
  it('rejects bad output', () => {
    expect(parseClaudeOutput('not json').ok).toBe(false);
    expect(parseClaudeOutput(withOut({ is_error: true })).ok).toBe(false);
    expect(parseClaudeOutput(withOut({ structured_output: undefined })).ok).toBe(false);
    expect(parseClaudeOutput(withOut({ structured_output: { label: 'evil', score: 1, reasons: [], attackTags: [] } })).ok).toBe(false);
  });
});

describe('validateTriage', () => {
  const base = { label: 'phishing', score: 0.5, reasons: ['a'], attackTags: [] };
  it('clamps score and rejects wrong types', () => {
    const r = validateTriage({ ...base, score: 1.4 });
    expect(r.ok && r.value.score).toBe(1);
    expect(validateTriage({ ...base, score: '0.5' }).ok).toBe(false);
    expect(validateTriage({ ...base, reasons: [1] }).ok).toBe(false);
    expect(validateTriage(null).ok).toBe(false);
  });
});

describe('bridge server', () => {
  let server: Server | undefined;
  afterEach(() => new Promise<void>((res) => (server ? server.close(() => res()) : res())));
  async function start(runner: Runner) {
    server = createBridgeServer(runner);
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }
  const triage = { label: 'phishing' as const, score: 0.9, reasons: ['r'], attackTags: [], provider: 'claude-code' as const, model: 'm' };
  const ok: Runner = async () => ({ ok: true, triage });
  const ORIGIN = { Origin: 'http://localhost:5173', 'Content-Type': 'application/json' };
  const body = (o: unknown) => JSON.stringify(o);

  it('POST with no origin -> 403', async () => {
    const u = await start(ok);
    const r = await fetch(`${u}/triage`, { method: 'POST', body: body({ email: 'x' }) });
    expect(r.status).toBe(403);
  });
  it('bad origin -> 403', async () => {
    const u = await start(ok);
    const r = await fetch(`${u}/triage`, { method: 'POST', headers: { Origin: 'http://evil.example' }, body: body({ email: 'x' }) });
    expect(r.status).toBe(403);
  });
  it('body over 64 KB -> 413', async () => {
    const u = await start(ok);
    const r = await fetch(`${u}/triage`, { method: 'POST', headers: ORIGIN, body: body({ email: 'a'.repeat(70000) }) });
    expect(r.status).toBe(413);
  });
  it('empty email or bad json -> 400', async () => {
    const u = await start(ok);
    expect((await fetch(`${u}/triage`, { method: 'POST', headers: ORIGIN, body: body({ email: '' }) })).status).toBe(400);
    expect((await fetch(`${u}/triage`, { method: 'POST', headers: ORIGIN, body: '{nope' })).status).toBe(400);
  });
  it('valid -> 200 with triage and CORS header', async () => {
    const u = await start(ok);
    const r = await fetch(`${u}/triage`, { method: 'POST', headers: ORIGIN, body: body({ email: 'hello' }) });
    expect(r.status).toBe(200);
    expect(r.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    expect(await r.json()).toEqual(triage);
  });
  it('runner timeout -> 504, runner error -> 502', async () => {
    let u = await start(async () => ({ ok: false, error: 'timeout' }));
    expect((await fetch(`${u}/triage`, { method: 'POST', headers: ORIGIN, body: body({ email: 'x' }) })).status).toBe(504);
    await new Promise<void>((r) => server!.close(() => r()));
    u = await start(async () => ({ ok: false, error: 'claude failed' }));
    const r = await fetch(`${u}/triage`, { method: 'POST', headers: ORIGIN, body: body({ email: 'x' }) });
    expect(r.status).toBe(502);
    expect(typeof (await r.json()).error).toBe('string');
  });
  it('OPTIONS preflight allowed origin -> 204', async () => {
    const u = await start(ok);
    const r = await fetch(`${u}/triage`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST' } });
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
  });
});
