// Checkpoint 3: live AI resolving feedback and degraded mode (I2), runReplay robustness (I7), one in-flight
// request per case and mode shared by Replay and Compare (M4), and the pill tooltip after a timeout (M9).
// fetch is always mocked: no bridge, no claude.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import improved from '../../src/playbooks/improved-credential-phish.json'
import actual from '../../src/playbooks/actual-2016.json'
import { useAppStore } from '../../src/state/store'
import { ReplayControls, aiResultText, bridgePillText } from '../../src/ui/TopBar'
import type { Playbook } from '../../src/domain/types'

const base = () => structuredClone(improved) as unknown as Playbook
const S = () => useAppStore.getState()
const liveBody = { label: 'phishing', score: 0.93, reasons: ['Lookalike domain'], attackTags: ['T1566.002'], provider: 'claude-code', model: 'claude-opus-5-5' }
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response

/** A fetch that never answers on its own; it rejects when its request is aborted (as the real fetch does). */
const hangingFetch = () => vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_res, rej) => {
  init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')))
}))
const flush = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true)
  S().setPlaybook(base())
  S().setAiMode('offline')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('I2: live AI resolving feedback', () => {
  it('a hanging bridge shows "Asking AI…" and "Asking…"; Cancel aborts and the replay runs with the fallback', async () => {
    const fetchFn = hangingFetch()
    vi.stubGlobal('fetch', fetchFn)
    S().setAiMode('live')
    const pending = S().runReplay()
    await flush()
    expect(fetchFn).toHaveBeenCalledTimes(1)
    expect(S().replay.resolving).toBe(true)
    const html = renderToStaticMarkup(
      <ReplayControls run="ready" clock={-1} speed={1} busy onPrimary={() => {}} onStep={() => {}} onReset={() => {}} onSpeed={() => {}} onCancel={() => {}} />,
    )
    expect(html).toContain('Asking AI…')
    expect(html).toContain('Asking…')
    expect(html).toContain('Cancel')

    S().cancelAi()
    await pending
    expect(S().replay.resolving).toBe(false)
    expect(S().replay.output?.ok).toBe(true)
    expect(S().replay.ai?.triage.provider).toBe('cached')
    expect(S().replay.ai?.reason).toMatch(/Cancelled/)
    expect(S().replay.playing).toBe(true)
  })

  it('the last health check says offline: no fetch, the fallback at once', async () => {
    const fetchFn = vi.fn(async () => ok(liveBody))
    vi.stubGlobal('fetch', fetchFn)
    S().setBridge({ up: false, detail: 'Bridge offline' })
    S().setAiMode('live')
    await S().runReplay()
    expect(fetchFn).not.toHaveBeenCalled()
    expect(S().replay.ai?.triage.provider).toBe('cached')
    expect(S().replay.ai?.reason).toMatch(/offline/i)
    expect(S().replay.output?.ok).toBe(true)
  })

  it('a live error degrades the bridge for the session until a health check passes AND Live AI is toggled', async () => {
    const down = vi.fn(async () => { throw new TypeError('connection refused') })
    vi.stubGlobal('fetch', down)
    S().setAiMode('live')
    await S().runReplay()
    expect(down).toHaveBeenCalledTimes(1)
    expect(S().aiDegraded).not.toBeNull()

    const up = vi.fn(async () => ok(liveBody))
    vi.stubGlobal('fetch', up)
    await S().runReplay()
    expect(up).not.toHaveBeenCalled()
    expect(S().replay.ai?.triage.provider).toBe('cached')
    expect(S().replay.ai?.reason).toMatch(/degraded/i)

    // A passing health check alone is not enough.
    S().setBridge({ up: true, detail: 'Claude Code 2.1.0 connected' })
    await S().runReplay()
    expect(up).not.toHaveBeenCalled()
    // Live AI off and on again, with the health check passed: asked again.
    S().setAiMode('offline')
    S().setAiMode('live')
    expect(S().aiDegraded).toBeNull()
    await S().runReplay()
    expect(up).toHaveBeenCalledTimes(1)
    expect(S().replay.ai?.triage.provider).toBe('claude-code')
  })

  it('toggling first and the health check passing afterwards also clears it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('connection refused') }))
    S().setAiMode('live')
    await S().runReplay()
    S().setAiMode('offline')
    S().setAiMode('live')
    expect(S().aiDegraded).not.toBeNull()
    S().setBridge({ up: true, detail: 'Claude Code 2.1.0 connected' })
    expect(S().aiDegraded).toBeNull()
  })

  it('a timeout degrades too, and the pill tooltip says Claude Code answered late (M9)', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', hangingFetch())
    S().setAiMode('live')
    const pending = S().runReplay()
    await vi.advanceTimersByTimeAsync(46_000)
    await pending
    expect(S().replay.ai?.reason).toMatch(/timeout/i)
    expect(S().aiDegraded).not.toBeNull()
    expect(aiResultText(S().lastAi)).toBe('Claude Code answered late, used cached')
    expect(bridgePillText({ up: true, detail: 'x', checked: true }, true, true, true).text).toMatch(/degraded/i)
  })
})

describe('M4: one in-flight AI request per case and mode', () => {
  it('Compare and the replay share one request (and a StrictMode double call does not ask twice)', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const fetchFn = vi.fn(async () => { await gate; return ok(liveBody) })
    vi.stubGlobal('fetch', fetchFn)
    S().setAiMode('live')
    const a = S().resolveAi()
    const b = S().resolveAi()
    const replay = S().runReplay()
    release()
    const [ra, rb] = await Promise.all([a, b])
    await replay
    expect(fetchFn).toHaveBeenCalledTimes(1)
    expect(ra.triage).toEqual(rb.triage)
    expect(S().replay.ai?.triage).toEqual(ra.triage)
  })
})

describe('I7: runReplay never leaves resolving set and never rejects', () => {
  it('an engine error clears resolving and is reported for a toast', async () => {
    useAppStore.setState({ scenarioId: 'no-such-scenario' }) // simulate() throws on an unknown scenario
    await expect(S().runReplay()).resolves.toBeUndefined()
    expect(S().replay.resolving).toBe(false)
    expect(S().replay.playing).toBe(false)
    expect(S().replayError?.message).toMatch(/Unknown scenario/)
  })
  it('an AI resolve that throws is caught the same way', async () => {
    useAppStore.setState({ resolveAi: async () => { throw new Error('boom') } })
    await expect(S().runReplay()).resolves.toBeUndefined()
    expect(S().replay.resolving).toBe(false)
    expect(S().replayError?.message).toMatch(/boom/)
  })
})

describe('Live AI is asked only when the playbook has an AI triage step', () => {
  it('a playbook with no AI triage step never sends the case email to the bridge', async () => {
    const fetchFn = vi.fn(async () => ok(liveBody))
    vi.stubGlobal('fetch', fetchFn)
    S().setPlaybook(structuredClone(actual) as unknown as Playbook)
    S().setAiMode('live')
    await S().runReplay()
    expect(fetchFn).not.toHaveBeenCalled()
    expect(S().replay.output?.ok).toBe(true)
    // No AI took part: nothing is recorded as the replay's AI, so Compare and the AI pill still ask for their own.
    expect(S().replay.ai).toBeNull()
    expect(S().lastAi).toBeNull()
  })
  it('a playbook with an AI triage step still asks the bridge in live mode', async () => {
    const fetchFn = vi.fn(async () => ok(liveBody))
    vi.stubGlobal('fetch', fetchFn)
    S().setAiMode('live')
    await S().runReplay()
    expect(fetchFn).toHaveBeenCalledTimes(1)
    expect(S().replay.ai?.triage.provider).toBe('claude-code')
  })
})

describe('Live AI is asked only when the replay reaches an AI triage step', () => {
  it('an AI step nothing routes to never sends the case email to the bridge', async () => {
    const fetchFn = vi.fn(async () => ok(liveBody))
    vi.stubGlobal('fetch', fetchFn)
    const p = base()
    p.edges = p.edges.filter((e) => e.source !== 'ai' && e.target !== 'ai')
    p.edges.push({ id: 'e-urls-verdict', source: 'urls', target: 'verdict' })
    S().setPlaybook(p)
    S().setAiMode('live')
    await S().runReplay()
    expect(fetchFn).not.toHaveBeenCalled()
    const out = S().replay.output
    expect(out?.ok && out.nodeResults.ai.status).toBe('not-reached')
    expect(S().replay.ai).toBeNull()
  })
})
