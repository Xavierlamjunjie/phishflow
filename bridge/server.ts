import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { runClaude, TIMEOUT_ERROR, type ClaudeResult } from './claude';

export type Runner = (emailText: string, opts: { model?: string; timeoutMs: number }) => Promise<ClaudeResult>;

const HOST = '127.0.0.1';
const PORT = 8787;
const ALLOWED_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];
const MAX_BODY = 64 * 1024;
const TIMEOUT_MS = 60000;
const HEALTH_TTL_MS = 60000;
const MODEL_RE = /^[A-Za-z0-9._\-\[\]]{1,64}$/;

type Health = { ok: true; claude: boolean; version?: string };
let healthCache: { at: number; value: Health } | null = null;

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

async function getHealth(): Promise<Health> {
  if (healthCache && Date.now() - healthCache.at < HEALTH_TTL_MS) return healthCache.value;
  const v = await claudeVersion();
  const value: Health = v ? { ok: true, claude: true, version: v } : { ok: true, claude: false };
  healthCache = { at: Date.now(), value };
  return value;
}

function send(res: ServerResponse, status: number, body: unknown, origin?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string | 'too-large'> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let over = false;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) { over = true; chunks.length = 0; return; }
      if (!over) chunks.push(c);
    });
    req.on('end', () => resolve(over ? 'too-large' : Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function createBridgeServer(runner: Runner = runClaude): Server {
  return createServer(async (req, res) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const allowed = origin !== undefined && ALLOWED_ORIGINS.includes(origin);
    try {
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
      if (req.method === 'GET' && path === '/health') return send(res, 200, await getHealth(), origin);
      if (req.method === 'POST' && path === '/triage') {
        if (!allowed) { req.resume(); return send(res, 403, { error: 'origin not allowed' }); }
        const raw = await readBody(req);
        if (raw === 'too-large') return send(res, 413, { error: 'body exceeds 64 KB' }, origin);
        let parsed: unknown;
        try { parsed = JSON.parse(raw); } catch { return send(res, 400, { error: 'invalid JSON body' }, origin); }
        const b = parsed as { email?: unknown; model?: unknown } | null;
        if (!b || typeof b !== 'object' || typeof b.email !== 'string' || b.email.trim() === '') {
          return send(res, 400, { error: 'email must be a non-empty string' }, origin);
        }
        if (b.model !== undefined && (typeof b.model !== 'string' || !MODEL_RE.test(b.model))) {
          return send(res, 400, { error: 'invalid model' }, origin);
        }
        const r = await runner(b.email, { model: b.model, timeoutMs: TIMEOUT_MS });
        if (r.ok) return send(res, 200, r.triage, origin);
        return send(res, r.error === TIMEOUT_ERROR ? 504 : 502, { error: r.error }, origin);
      }
      send(res, 404, { error: 'not found' }, origin);
    } catch {
      if (!res.headersSent) send(res, 502, { error: 'bridge error' }, origin);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createBridgeServer().listen(PORT, HOST, () => console.log(`PhishFlow bridge on http://${HOST}:${PORT}`));
}
