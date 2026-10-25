import { describe, it, expect, vi, afterEach } from 'vitest'
import podesta from '../../src/cases/podesta-2016.json'
import { resolveTriage, checkBridgeHealth } from '../../src/ai/provider'
import { emailToText } from '../../src/domain/emailText'
import type { CaseFile, TriageResult } from '../../src/domain/types'

const base = podesta as unknown as CaseFile
const cached: TriageResult = { label: 'phishing', score: 0.9, reasons: ['c'], attackTags: [], provider: 'cached' }
const withCache = { ...base, cachedAi: cached } as CaseFile
const noCache = { ...base, cachedAi: null } as CaseFile
const liveBody = { label: 'phishing', score: 0.95, reasons: ['r'], attackTags: ['T1566'], provider: 'claude-code', model: 'sonnet' }
const resp = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status })

describe('emailToText', () => {
  it('includes headers, subject, body and links', () => {
    const t = emailToText(base.email)
    expect(t).toContain('From: ' + base.email.from.value)
    expect(t).toContain('Subject: ' + base.email.subject.value)
    expect(t).toContain(base.email.links[0].text + ' <' + base.email.links[0].href.value + '>')
  })
})

describe('resolveTriage', () => {
  it('live ok', async () => {
    const r = await resolveTriage(withCache, 'live', { fetchFn: resp(200, liveBody) as unknown as typeof fetch })
    expect(r.triage.provider).toBe('claude-code')
    expect(r.reason).toBe('Live: Claude Code (sonnet)')
  })
  it('502 falls back to cached', async () => {
    const r = await resolveTriage(withCache, 'live', { fetchFn: resp(502, { error: 'boom' }) as unknown as typeof fetch })
    expect(r.triage.provider).toBe('cached')
    expect(r.reason).toContain('502')
    expect(r.reason).toContain('cached')
  })
  it('unreachable', async () => {
    const r = await resolveTriage(withCache, 'live', { fetchFn: (async () => { throw new TypeError('x') }) as unknown as typeof fetch })
    expect(r.reason).toContain('unreachable')
    expect(r.triage.provider).toBe('cached')
  })
  it('timeout', async () => {
    const slow = ((_u: string, init?: RequestInit) => new Promise((_res, rej) => {
      init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')))
    })) as unknown as typeof fetch
    const r = await resolveTriage(withCache, 'live', { fetchFn: slow, timeoutMs: 50 })
    expect(r.reason).toContain('timeout')
    expect(r.triage.provider).toBe('cached')
  })
  it('invalid body falls back to heuristic when no cache', async () => {
    const r = await resolveTriage(noCache, 'live', { fetchFn: resp(200, { label: 'nope' }) as unknown as typeof fetch })
    expect(r.triage.provider).toBe('heuristic')
    expect(r.reason).toContain('invalid')
    expect(r.reason).toContain('heuristic')
  })
  it('wrong provider is invalid', async () => {
    const r = await resolveTriage(withCache, 'live', { fetchFn: resp(200, { ...liveBody, provider: 'heuristic' }) as unknown as typeof fetch })
    expect(r.triage.provider).toBe('cached')
  })
  it('offline uses cache, never fetches', async () => {
    const fetchFn = (async () => { throw new Error('no') }) as unknown as typeof fetch
    const r = await resolveTriage(withCache, 'offline', { fetchFn })
    expect(r.reason).toBe('Offline mode: using cached result')
  })
  it('offline without cache uses heuristic', async () => {
    const r = await resolveTriage(noCache, 'offline')
    expect(r.triage.provider).toBe('heuristic')
    expect(r.reason).toBe('Offline mode: using heuristic')
  })
})

describe('resolveTriage hardening', () => {
  afterEach(() => { vi.unstubAllGlobals() });
  it('timeout while reading the body says timeout', async () => {
    const f = ((_u: string, init?: RequestInit) => Promise.resolve({
      ok: true, status: 200,
      json: () => new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')))),
    })) as unknown as typeof fetch
    const r = await resolveTriage(withCache, 'live', { fetchFn: f, timeoutMs: 50 })
    expect(r.reason).toContain('timeout')
  })
  it('missing global fetch falls back instead of throwing', async () => {
    vi.stubGlobal('fetch', undefined)
    const r = await resolveTriage(withCache, 'live')
    expect(r.reason).toContain('unreachable')
    expect(r.triage.provider).toBe('cached')
  })
  it('truncates long bridge error strings to 120 chars', async () => {
    const r = await resolveTriage(withCache, 'live', { fetchFn: resp(502, { error: 'E'.repeat(500) }) as unknown as typeof fetch })
    expect(r.reason).toContain('E'.repeat(120))
    expect(r.reason).not.toContain('E'.repeat(121))
  })
  it('429 busy is a fallback', async () => {
    const r = await resolveTriage(withCache, 'live', { fetchFn: resp(429, { error: 'busy' }) as unknown as typeof fetch })
    expect(r.triage.provider).toBe('cached')
    expect(r.reason).toContain('429')
    expect(r.reason).toContain('busy')
  })
})

describe('checkBridgeHealth', () => {
  it('missing global fetch reports offline', async () => {
    vi.stubGlobal('fetch', undefined)
    expect(await checkBridgeHealth()).toEqual({ up: false, detail: 'Bridge offline' })
    vi.unstubAllGlobals()
  })
  it('up', async () => {
    const r = await checkBridgeHealth({ fetchFn: resp(200, { ok: true, claude: true, version: '2.0.1' }) as unknown as typeof fetch })
    expect(r).toEqual({ up: true, detail: 'Claude Code 2.0.1 connected' })
  })
  it('claude false', async () => {
    const r = await checkBridgeHealth({ fetchFn: resp(200, { ok: true, claude: false }) as unknown as typeof fetch })
    expect(r).toEqual({ up: false, detail: 'Bridge up, Claude Code not found' })
  })
  it('unreachable', async () => {
    const r = await checkBridgeHealth({ fetchFn: (async () => { throw new TypeError('x') }) as unknown as typeof fetch })
    expect(r).toEqual({ up: false, detail: 'Bridge offline' })
  })
})
