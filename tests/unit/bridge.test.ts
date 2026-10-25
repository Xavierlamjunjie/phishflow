import { describe, it, expect, afterEach, vi } from 'vitest';
import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve as presolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildClaudeArgs, parseClaudeOutput, runClaude, TRIAGE_SCHEMA_JSON, TRIAGE_SYSTEM_PROMPT, type SpawnFn } from '../../bridge/claude';
import { validateTriage } from '../../bridge/validate';
import { createBridgeServer, type BridgeOptions, type Runner } from '../../bridge/server';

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
  it('stderr text keeps its letter s', async () => {
    process.env.FAKE_CLAUDE_STDERR = 'Session expired, please sign in again';
    try {
      const r = await runClaude(EMAIL, { timeoutMs: 10000, spawnFn: fake('exit1') });
      expect(r).toEqual({ ok: false, error: 'claude exited 1: Session expired, please sign in again' });
    } finally { delete process.env.FAKE_CLAUDE_STDERR; }
  });
  it('child killed by a signal reports claude was terminated', async () => {
    const h: Holder = {};
    const p = runClaude(EMAIL, { timeoutMs: 20000, spawnFn: fake('hang', [], h) });
    await new Promise((res) => setTimeout(res, 300));
    h.child!.kill('SIGTERM');
    expect(await p).toEqual({ ok: false, error: 'claude was terminated' });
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
  async function start(runner: Runner, extra?: BridgeOptions) {
    server = createBridgeServer(runner, extra);
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }
  const triage = { label: 'phishing' as const, score: 0.9, reasons: ['r'], attackTags: [], provider: 'claude-code' as const, model: 'm' };
  function spy(impl?: Runner) {
    const calls: Parameters<Runner>[] = [];
    const runner: Runner = async (...a) => { calls.push(a); return impl ? impl(...a) : { ok: true, triage }; };
    return { runner, calls };
  }
  const ORIGIN = { Origin: 'http://localhost:5173', 'Content-Type': 'application/json' };
  const body = (o: unknown) => JSON.stringify(o);
  const post = (u: string, b: string, headers: Record<string, string> = ORIGIN) => fetch(`${u}/triage`, { method: 'POST', headers, body: b });
  function rawReq(u: string, o: { method?: string; path: string; headers?: Record<string, string>; chunks?: string[]; end?: boolean }) {
    const url = new URL(u);
    return new Promise<{ status: number }>((resolve, reject) => {
      const req = httpRequest({ host: url.hostname, port: url.port, method: o.method ?? 'GET', path: o.path, headers: o.headers }, (res) => {
        resolve({ status: res.statusCode! });
        res.resume();
      });
      req.on('error', (e) => { const c = (e as NodeJS.ErrnoException).code; if (c !== 'ECONNRESET' && c !== 'EPIPE') reject(e); });
      for (const c of o.chunks ?? []) req.write(c);
      if (o.end !== false) req.end();
    });
  }

  it('POST with no origin -> 403, runner not called', async () => {
    const s = spy();
    const u = await start(s.runner);
    expect((await post(u, body({ email: 'x' }), {})).status).toBe(403);
    expect(s.calls).toHaveLength(0);
  });
  it('bad origin and Origin: null -> 403, runner not called', async () => {
    const s = spy();
    const u = await start(s.runner);
    expect((await post(u, body({ email: 'x' }), { Origin: 'http://evil.example' })).status).toBe(403);
    expect((await post(u, body({ email: 'x' }), { Origin: 'null' })).status).toBe(403);
    expect(s.calls).toHaveLength(0);
  });
  it('body over 64 KB -> 413, runner not called', async () => {
    const s = spy();
    const u = await start(s.runner);
    const r = await rawReq(u, { method: 'POST', path: '/triage', headers: ORIGIN, chunks: [body({ email: 'a'.repeat(70000) })] });
    expect(r.status).toBe(413);
    expect(s.calls).toHaveLength(0);
  });
  it('declared Content-Length over the limit -> 413 before reading', async () => {
    const s = spy();
    const u = await start(s.runner);
    const r = await rawReq(u, { method: 'POST', path: '/triage', headers: { ...ORIGIN, 'Content-Length': '70000' }, chunks: ['{'], end: false });
    expect(r.status).toBe(413);
    expect(s.calls).toHaveLength(0);
  });
  it('a body that never ends but exceeds the limit gets 413 promptly', async () => {
    const s = spy();
    const u = await start(s.runner);
    const t0 = Date.now();
    const r = await rawReq(u, { method: 'POST', path: '/triage', headers: { ...ORIGIN, 'Transfer-Encoding': 'chunked' }, chunks: ['a'.repeat(70000)], end: false });
    expect(r.status).toBe(413);
    expect(Date.now() - t0).toBeLessThan(3000);
    expect(s.calls).toHaveLength(0);
  });
  it('empty email or bad json -> 400, runner not called', async () => {
    const s = spy();
    const u = await start(s.runner);
    expect((await post(u, body({ email: '' }))).status).toBe(400);
    expect((await post(u, '{nope')).status).toBe(400);
    expect((await post(u, body({ email: 5 }))).status).toBe(400);
    expect(s.calls).toHaveLength(0);
  });
  it('valid -> 200 with triage and CORS header', async () => {
    const s = spy();
    const u = await start(s.runner);
    const r = await post(u, body({ email: 'hello' }));
    expect(r.status).toBe(200);
    expect(r.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    expect(await r.json()).toEqual(triage);
    expect(s.calls[0][0]).toBe('hello');
    expect(s.calls[0][1].timeoutMs).toBe(40000);
    expect(s.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });
  it('model in the body never reaches the runner (R16)', async () => {
    const s = spy();
    const u = await start(s.runner);
    const r = await post(u, body({ email: 'hello', model: '--dangerously-skip-permissions' }));
    expect(r.status).toBe(200);
    expect(s.calls).toHaveLength(1);
    expect(Object.keys(s.calls[0][1])).not.toContain('model');
    expect(JSON.stringify(s.calls[0][1])).not.toContain('dangerously');
  });
  it('runner timeout -> 504, runner error -> 502', async () => {
    let u = await start(async () => ({ ok: false, error: 'timeout' }));
    expect((await post(u, body({ email: 'x' }))).status).toBe(504);
    await new Promise<void>((r) => server!.close(() => r()));
    u = await start(async () => ({ ok: false, error: 'claude failed' }));
    const r = await post(u, body({ email: 'x' }));
    expect(r.status).toBe(502);
    expect(typeof (await r.json()).error).toBe('string');
  });
  it('second concurrent triage -> 429 busy; slot frees afterwards', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const s = spy(async () => { await gate; return { ok: true, triage }; });
    const u = await start(s.runner);
    const first = post(u, body({ email: 'one' }));
    await vi.waitFor(() => expect(s.calls).toHaveLength(1));
    const second = await post(u, body({ email: 'two' }));
    expect(second.status).toBe(429);
    expect(await second.json()).toEqual({ error: 'busy' });
    expect(s.calls).toHaveLength(1);
    release();
    expect((await first).status).toBe(200);
    expect((await post(u, body({ email: 'three' }))).status).toBe(200);
  });
  it('client disconnect aborts the runner signal', async () => {
    let signal: AbortSignal | undefined;
    const s = spy(async (_e, o) => { signal = o.signal; await new Promise((r) => setTimeout(r, 1500)); return { ok: false, error: 'aborted' }; });
    const u = await start(s.runner);
    const ac = new AbortController();
    const p = fetch(`${u}/triage`, { method: 'POST', headers: ORIGIN, body: body({ email: 'x' }), signal: ac.signal }).catch(() => null);
    await vi.waitFor(() => expect(s.calls).toHaveLength(1));
    ac.abort();
    await p;
    await vi.waitFor(() => expect(signal?.aborted).toBe(true));
  });
  it('OPTIONS preflight allowed origin -> 204', async () => {
    const u = await start(spy().runner);
    const r = await fetch(`${u}/triage`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST' } });
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
  });
  it('wrong Host header -> 403 on every route', async () => {
    const s = spy();
    const u = await start(s.runner);
    for (const [method, path] of [['GET', '/health'], ['POST', '/triage'], ['OPTIONS', '/triage']] as const) {
      const r = await rawReq(u, { method, path, headers: { ...ORIGIN, Host: 'evil.example:8787' }, chunks: method === 'POST' ? [body({ email: 'x' })] : [] });
      expect(r.status).toBe(403);
    }
    expect(s.calls).toHaveLength(0);
  });
  it('localhost Host is allowed', async () => {
    const u = await start(spy().runner, { versionFn: async () => '1.0.0' });
    const port = new URL(u).port;
    const r = await rawReq(u, { path: '/health', headers: { Host: `localhost:${port}` } });
    expect(r.status).toBe(200);
  });
  it('/health: foreign Origin -> 403, no Origin ok, allowed Origin ok', async () => {
    const u = await start(spy().runner, { versionFn: async () => '9.9.9' });
    expect((await fetch(`${u}/health`, { headers: { Origin: 'http://evil.example' } })).status).toBe(403);
    const none = await fetch(`${u}/health`);
    expect(none.status).toBe(200);
    expect(await none.json()).toEqual({ ok: true, claude: true, version: '9.9.9' });
    const ok = await fetch(`${u}/health`, { headers: { Origin: 'http://localhost:5173' } });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
  });
  it('/health de-duplicates concurrent misses and caches success', async () => {
    let n = 0;
    const u = await start(spy().runner, { versionFn: async () => { n++; await new Promise((r) => setTimeout(r, 50)); return '1.2.3'; } });
    await Promise.all([fetch(`${u}/health`), fetch(`${u}/health`), fetch(`${u}/health`)]);
    await fetch(`${u}/health`);
    expect(n).toBe(1);
  });
  it('/health caches failures for only 10s', async () => {
    let n = 0;
    let clock = 1_000_000;
    const u = await start(spy().runner, { versionFn: async () => { n++; return null; }, now: () => clock });
    const r1 = await fetch(`${u}/health`);
    expect(await r1.json()).toEqual({ ok: true, claude: false });
    clock += 5_000;
    await fetch(`${u}/health`);
    expect(n).toBe(1);
    clock += 6_000;
    await fetch(`${u}/health`);
    expect(n).toBe(2);
  });
});
