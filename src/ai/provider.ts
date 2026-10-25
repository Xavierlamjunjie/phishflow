import { validateTriage } from '../../bridge/validate'
import { scoreEmail } from '../domain/heuristic'
import { emailToText } from '../domain/emailText'
import type { CaseFile, TriageResult } from '../domain/types'

export type AiMode = 'live' | 'offline'
export interface ResolvedTriage { triage: TriageResult; reason: string }

const BRIDGE = 'http://127.0.0.1:8787'
const DEFAULT_TIMEOUT_MS = 45000
const HEALTH_TIMEOUT_MS = 3000

type Deps = { fetchFn?: typeof fetch; timeoutMs?: number }

function fallback(c: CaseFile, why: string): ResolvedTriage {
  if (c.cachedAi) return { triage: { ...c.cachedAi, provider: 'cached' }, reason: `${why}, using cached` }
  return { triage: scoreEmail(c.email), reason: `${why}, using heuristic` }
}

export async function resolveTriage(c: CaseFile, mode: AiMode, deps: Deps = {}): Promise<ResolvedTriage> {
  if (mode === 'offline') {
    return c.cachedAi
      ? { triage: { ...c.cachedAi, provider: 'cached' }, reason: 'Offline mode: using cached result' }
      : { triage: scoreEmail(c.email), reason: 'Offline mode: using heuristic' }
  }
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const ctrl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; ctrl.abort() }, timeoutMs)
  try {
    const fetchFn = deps.fetchFn ?? globalThis.fetch.bind(globalThis)
    const res = await fetchFn(`${BRIDGE}/triage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailToText(c.email) }),
      signal: ctrl.signal,
    })
    if (!res.ok) {
      let err = 'no detail'
      try {
        const b = (await res.json()) as { error?: unknown }
        if (typeof b?.error === 'string') err = b.error.slice(0, 120)
      } catch { /* keep default */ }
      return fallback(c, `Bridge ${res.status} (${err})`)
    }
    let body: unknown
    try { body = await res.json() } catch {
      return timedOut ? fallback(c, `Bridge timeout after ${timeoutMs}ms`) : fallback(c, 'Bridge returned invalid result')
    }
    const v = validateTriage(body)
    const o = body as Record<string, unknown>
    if (!v.ok || o.provider !== 'claude-code') return fallback(c, 'Bridge returned invalid result')
    const model = typeof o.model === 'string' ? o.model : undefined
    return {
      triage: { ...v.value, provider: 'claude-code', ...(model ? { model } : {}) },
      reason: `Live: Claude Code (${model ?? 'default model'})`,
    }
  } catch {
    return timedOut ? fallback(c, `Bridge timeout after ${timeoutMs}ms`) : fallback(c, 'Bridge unreachable')
  } finally {
    clearTimeout(timer)
  }
}

export async function checkBridgeHealth(deps: { fetchFn?: typeof fetch } = {}): Promise<{ up: boolean; detail: string }> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), HEALTH_TIMEOUT_MS)
  try {
    const fetchFn = deps.fetchFn ?? globalThis.fetch.bind(globalThis)
    const res = await fetchFn(`${BRIDGE}/health`, { signal: ctrl.signal })
    if (!res.ok) return { up: false, detail: 'Bridge offline' }
    const b = (await res.json()) as { claude?: unknown; version?: unknown }
    if (b.claude === true) return { up: true, detail: `Claude Code ${typeof b.version === 'string' ? b.version : ''} connected`.replace('  ', ' ') }
    return { up: false, detail: 'Bridge up, Claude Code not found' }
  } catch {
    return { up: false, detail: 'Bridge offline' }
  } finally {
    clearTimeout(timer)
  }
}
