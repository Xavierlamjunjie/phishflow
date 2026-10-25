import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { runClaude, TIMEOUT_ERROR, type ClaudeResult } from './claude';

export type Runner = (emailText: string, opts: { timeoutMs: number; signal?: AbortSignal }) => Promise<ClaudeResult>;
export type BridgeOptions = { versionFn?: () => Promise<string | null>; now?: () => number };

const HOST = '127.0.0.1';
const PORT = 8787;
const ALLOWED_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];
const MAX_BODY = 64 * 1024;
const TIMEOUT_MS = 40000;
const HEALTH_TTL_OK_MS = 60000;
const HEALTH_TTL_FAIL_MS = 10000;

type Health = { ok: true; claude: boolean; version?: string };

function claudeVersion(): Promise<string | null> {
  return new Promise((resolve) => {
    let out = '';
    let child;
    try {
      child = spawn('claude', ['--version'], { shell: false, windowsHide: true });
    } catch {
      return resolve(null);
    }
    const timer = setTimeout(() => { child.kill(); resolve(null); }, 10000);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d: string) => { out += d; });
    child.stderr.resume();
    child.on('error', () => { clearTimeout(timer); resolve(null); });
    child.on('close', (code) => { clearTimeout(timer); resolve(code === 0 && out.trim() ? out.trim() : null); });
  });
}

function send(res: ServerResponse, status: number, body: unknown, origin?: string, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...extra };
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

/** Resolves 'too-large' as soon as the limit is crossed; the caller then responds and destroys the request. */
function readBody(req: IncomingMessage): Promise<string | 'too-large'> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let finished = false;
    req.on('data', (c: Buffer) => {
      if (finished) return;
      size += c.length;
      if (size > MAX_BODY) { finished = true; chunks.length = 0; resolve('too-large'); return; }
      chunks.push(c);
    });
    req.on('end', () => { if (!finished) { finished = true; resolve(Buffer.concat(chunks).toString('utf8')); } });
    req.on('error', (e) => { if (!finished) { finished = true; reject(e); } });
  });
}

export function createBridgeServer(runner: Runner = runClaude, options: BridgeOptions = {}): Server {
  const versionFn = options.versionFn ?? claudeVersion;
  const now = options.now ?? Date.now;
  let healthCache: { at: number; ttl: number; value: Health } | null = null;
  let healthInflight: Promise<Health> | null = null;
  let busy = false;

  function getHealth(): Promise<Health> {
    if (healthCache && now() - healthCache.at < healthCache.ttl) return Promise.resolve(healthCache.value);
    if (!healthInflight) {
      healthInflight = versionFn()
        .catch(() => null)
        .then((v) => {
          const value: Health = v ? { ok: true, claude: true, version: v } : { ok: true, claude: false };
          healthCache = { at: now(), ttl: v ? HEALTH_TTL_OK_MS : HEALTH_TTL_FAIL_MS, value };
          return value;
        })
        .finally(() => { healthInflight = null; });
    }
    return healthInflight;
  }

  const server: Server = createServer(async (req, res) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const allowed = origin !== undefined && ALLOWED_ORIGINS.includes(origin);
    const rejectAndDestroy = (status: number, msg: string, withOrigin?: string) => {
      send(res, status, { error: msg }, withOrigin, { Connection: 'close' });
      res.once('finish', () => req.destroy());
    };
    try {
      const port = (server.address() as AddressInfo | null)?.port ?? PORT;
      const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
      if (!hosts.includes(String(req.headers.host ?? ''))) return rejectAndDestroy(403, 'host not allowed');

      const path = (req.url ?? '').split('?')[0];
      if (req.method === 'OPTIONS') {
        if (!allowed) return send(res, 403, { error: 'origin not allowed' });
        res.writeHead(204, {
          'Access-Control-Allow-Origin': origin,
          'Vary': 'Origin',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '600',
        });
        return res.end();
      }
      if (req.method === 'GET' && path === '/health') {
        if (origin !== undefined && !allowed) return send(res, 403, { error: 'origin not allowed' });
        return send(res, 200, await getHealth(), origin);
      }
      if (req.method === 'POST' && path === '/triage') {
        if (!allowed) return rejectAndDestroy(403, 'origin not allowed');
        const declared = Number(req.headers['content-length']);
        if (Number.isFinite(declared) && declared > MAX_BODY) return rejectAndDestroy(413, 'body exceeds 64 KB', origin);
        const raw = await readBody(req);
        if (raw === 'too-large') return rejectAndDestroy(413, 'body exceeds 64 KB', origin);
        let parsed: unknown;
        try { parsed = JSON.parse(raw); } catch { return send(res, 400, { error: 'invalid JSON body' }, origin); }
        const b = parsed as { email?: unknown } | null;
        if (!b || typeof b !== 'object' || typeof b.email !== 'string' || b.email.trim() === '') {
          return send(res, 400, { error: 'email must be a non-empty string' }, origin);
        }
        if (busy) return send(res, 429, { error: 'busy' }, origin);
        busy = true;
        const ac = new AbortController();
        res.on('close', () => { if (!res.writableEnded) ac.abort(); });
        try {
          const r = await runner(b.email, { timeoutMs: TIMEOUT_MS, signal: ac.signal });
          if (res.destroyed) return;
          if (r.ok) return send(res, 200, r.triage, origin);
          return send(res, r.error === TIMEOUT_ERROR ? 504 : 502, { error: r.error }, origin);
        } finally {
          busy = false;
        }
      }
      send(res, 404, { error: 'not found' }, origin);
    } catch {
      if (!res.headersSent) send(res, 502, { error: 'bridge error' }, origin);
    }
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createBridgeServer().listen(PORT, HOST, () => console.log(`PhishFlow bridge on http://${HOST}:${PORT}`));
}
