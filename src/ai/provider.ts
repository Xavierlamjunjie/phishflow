import { validateTriage } from '../../bridge/validate'
import { scoreEmail } from '../domain/heuristic'
import { emailToText } from '../domain/emailText'
import type { CaseFile, TriageResult } from '../domain/types'

export type AiMode = 'live' | 'offline'
/**
 * Why a live request fell back: the bridge took too long (timeout), answered badly or not at all (error), was
 * offline at the last health check (offline), the bridge is degraded for the session after an earlier failure
 * (degraded), or the person cancelled the wait (cancelled). Absent: no fallback (or offline mode by choice).
 */
export type FallbackKind = 'timeout' | 'error' | 'offline' | 'degraded' | 'cancelled'
export interface ResolvedTriage { triage: TriageResult; reason: string; fallback?: FallbackKind }

const BRIDGE = 'http://127.0.0.1:8787'
const DEFAULT_TIMEOUT_MS = 45000
const HEALTH_TIMEOUT_MS = 3000

/** signal: aborting it cancels the request and resolves with the fallback (kind 'cancelled'). */
type Deps = { fetchFn?: typeof fetch; timeoutMs?: number; signal?: AbortSignal }

/** The cached result, else the heuristic score, with the reason the live answer was not used. */
export function fallbackTriage(c: CaseFile, why: string, kind?: FallbackKind): ResolvedTriage {
  const k = kind ? { fallback: kind } : {}
  if (c.cachedAi) return { triage: { ...c.cachedAi, provider: 'cached' }, reason: `${why}, using cached`, ...k }
  return { triage: scoreEmail(c.email), reason: `${why}, using heuristic`, ...k }
}
const fallback = fallbackTriage

export async function resolveTriage(c: CaseFile, mode: AiMode, deps: Deps = {}): Promise<ResolvedTriage> {
  if (mode === 'offline') {
    return c.cachedAi
      ? { triage: { ...c.cachedAi, provider: 'cached' }, reason: 'Offline mode: using cached result' }
      : { triage: scoreEmail(c.email), reason: 'Offline mode: using heuristic' }
  }
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const ctrl = new AbortController()
  let timedOut = false
  const cancelled = () => deps.signal?.aborted === true && !timedOut
  if (deps.signal?.aborted) return fallback(c, 'Cancelled', 'cancelled')
  const onCancel = () => ctrl.abort()
  deps.signal?.addEventListener('abort', onCancel)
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
      return fallback(c, `Bridge ${res.status} (${err})`, 'error')
    }
    let body: unknown
    try { body = await res.json() } catch {
      if (cancelled()) return fallback(c, 'Cancelled', 'cancelled')
      return timedOut ? fallback(c, `Bridge timeout after ${timeoutMs}ms`, 'timeout') : fallback(c, 'Bridge returned invalid result', 'error')
    }
    const v = validateTriage(body)
    const o = body as Record<string, unknown>
    if (!v.ok || o.provider !== 'claude-code') return fallback(c, 'Bridge returned invalid result', 'error')
    const model = typeof o.model === 'string' ? o.model : undefined
    return {
      triage: { ...v.value, provider: 'claude-code', ...(model ? { model } : {}) },
      reason: `Live: Claude Code (${model ?? 'default model'})`,
    }
  } catch {
    if (cancelled()) return fallback(c, 'Cancelled', 'cancelled')
    return timedOut ? fallback(c, `Bridge timeout after ${timeoutMs}ms`, 'timeout') : fallback(c, 'Bridge unreachable', 'error')
  } finally {
    clearTimeout(timer)
    deps.signal?.removeEventListener('abort', onCancel)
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
