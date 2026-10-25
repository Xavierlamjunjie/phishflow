import { describe, it, expect, afterEach } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve as presolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildClaudeArgs, parseClaudeOutput, runClaude, TRIAGE_SCHEMA_JSON, TRIAGE_SYSTEM_PROMPT, type SpawnFn } from '../../bridge/claude';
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
  it('exact args array (order is part of the lock-down)', () => {
    expect(buildClaudeArgs({})).toEqual([
      '-p', '--safe-mode', '--tools', '', '--strict-mcp-config', '--no-session-persistence',
      '--permission-prompts', 'none', '--output-format', 'json',
      '--json-schema', TRIAGE_SCHEMA_JSON, '--system-prompt', TRIAGE_SYSTEM_PROMPT,
    ]);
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

describe('parseClaudeOutput model attribution and errors', () => {
  it('picks the model with the most output tokens, not the first key', () => {
    const r = parseClaudeOutput(withOut({ modelUsage: { 'claude-haiku-5-5': { outputTokens: 20 }, 'claude-opus-5-5': { outputTokens: 400 } } }));
    expect(r.ok && r.triage.model).toBe('claude-opus-5-5');
  });
  it('breaks token ties by costUSD, then first key', () => {
    const a = parseClaudeOutput(withOut({ modelUsage: { a: { outputTokens: 5, costUSD: 0.1 }, b: { outputTokens: 5, costUSD: 0.5 } } }));
    expect(a.ok && a.triage.model).toBe('b');
    const b = parseClaudeOutput(withOut({ modelUsage: { a: { outputTokens: 5 }, b: { outputTokens: 5 } } }));
    expect(b.ok && b.triage.model).toBe('a');
  });
  it('model is unknown when modelUsage is missing or empty', () => {
    const a = parseClaudeOutput(withOut({ modelUsage: undefined }));
    expect(a.ok && a.triage.model).toBe('unknown');
    const b = parseClaudeOutput(withOut({ modelUsage: {} }));
    expect(b.ok && b.triage.model).toBe('unknown');
  });
  it('is_error includes subtype and first 200 chars of result', () => {
    const r = parseClaudeOutput(withOut({ is_error: true, subtype: 'error_during_execution', result: 'z'.repeat(500) }));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toContain('error_during_execution');
      expect(r.error).toContain('z'.repeat(200));
      expect(r.error).not.toContain('z'.repeat(201));
    }
  });
});

describe('runClaude (fake child, never the real claude)', () => {
  const FIXTURE_PATH = presolve(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'fake-claude.mjs');
  type Call = { cmd: string; args: string[]; cwd: string };
  type Holder = { child?: ReturnType<typeof spawn> };
  function fake(mode: string, calls: Call[] = [], holder: Holder = {}): SpawnFn {
    return ((cmd: string, args: string[], o: { cwd: string }) => {
      calls.push({ cmd, args, cwd: o.cwd });
      holder.child = spawn(process.execPath, [FIXTURE_PATH], { cwd: o.cwd, shell: false, windowsHide: true, env: { ...process.env, FAKE_CLAUDE_MODE: mode } });
      return holder.child;
    }) as unknown as SpawnFn;
  }
  const dead = (c?: ReturnType<typeof spawn>) => c!.exitCode !== null || c!.signalCode !== null;
  const EMAIL = 'Someone has your password SECRET-EMAIL-BODY';

  it('sends the email on stdin only; argv equals buildClaudeArgs({}) and excludes the email', async () => {
    const calls: Call[] = [];
    const r = await runClaude(EMAIL, { timeoutMs: 10000, spawnFn: fake('ok', calls) });
    expect(r.ok && r.triage.reasons[0]).toBe('stdin:' + EMAIL);
    expect(calls).toHaveLength(1);
    expect(calls[0].cmd).toBe('claude');
    expect(calls[0].args).toEqual(buildClaudeArgs({}));
    expect(calls[0].args.join(' ')).not.toContain('SECRET-EMAIL-BODY');
  });
  it('cwd is a fresh tmp dir and is removed after ok, timeout and parse error', async () => {
    for (const [mode, timeoutMs] of [['ok', 10000], ['hang', 300], ['bad', 10000]] as const) {
      const calls: Call[] = [];
      await runClaude(EMAIL, { timeoutMs, spawnFn: fake(mode, calls) });
      expect(calls[0].cwd.startsWith(tmpdir())).toBe(true);
      expect(calls[0].cwd).toContain('phishflow-');
      expect(existsSync(calls[0].cwd)).toBe(false);
    }
  });
  it('spawn ENOENT -> ok:false and cwd removed', async () => {
    const calls: Call[] = [];
    const enoent = ((cmd: string, args: string[], o: { cwd: string }) => {
      calls.push({ cmd, args, cwd: o.cwd });
      return spawn('definitely-not-a-real-binary-xyz', [], { shell: false });
    }) as unknown as SpawnFn;
    const r = await runClaude(EMAIL, { timeoutMs: 5000, spawnFn: enoent });
    expect(r.ok).toBe(false);
    expect(existsSync(calls[0].cwd)).toBe(false);
  });
  it('timeout kills the child, settles exactly once with timeout', async () => {
    const h: Holder = {};
    let settles = 0;
    const r = await runClaude(EMAIL, { timeoutMs: 300, spawnFn: fake('hang', [], h) }).then((x) => { settles++; return x; });
    await new Promise((res) => setTimeout(res, 100));
    expect(settles).toBe(1);
    expect(r).toEqual({ ok: false, error: 'timeout' });
    expect(dead(h.child)).toBe(true);
  });
  it('abort signal kills the child and settles', async () => {
    const h: Holder = {};
    const ac = new AbortController();
    const p = runClaude(EMAIL, { timeoutMs: 20000, spawnFn: fake('hang', [], h), signal: ac.signal });
    await new Promise((res) => setTimeout(res, 300));
    ac.abort();
    const r = await p;
    expect(r.ok).toBe(false);
    expect(dead(h.child)).toBe(true);
  });
  it('already-aborted signal never spawns', async () => {
    const calls: Call[] = [];
    const ac = new AbortController();
    ac.abort();
    const r = await runClaude(EMAIL, { timeoutMs: 5000, spawnFn: fake('ok', calls), signal: ac.signal });
    expect(r.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });
  it('stdout over 1 MB -> output too large, child killed, cwd removed', async () => {
    const calls: Call[] = [];
    const h: Holder = {};
    const r = await runClaude(EMAIL, { timeoutMs: 20000, spawnFn: fake('flood', calls, h) });
    expect(r).toEqual({ ok: false, error: 'output too large' });
    expect(dead(h.child)).toBe(true);
    expect(existsSync(calls[0].cwd)).toBe(false);
  });
  it('non-zero exit includes the stderr tail', async () => {
    const r = await runClaude(EMAIL, { timeoutMs: 10000, spawnFn: fake('exit1') });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe('claude exited 1: Not logged in');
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
