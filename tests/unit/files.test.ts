import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import improved from '../../src/playbooks/improved-credential-phish.json'
import { aiCacheKey, useAppStore } from '../../src/state/store'
import { parsePlaybook, serializePlaybook } from '../../src/domain/playbookIO'
import { loadPlaybookText, playbookFileName, playbookSlug, sopFileName } from '../../src/ui/fileActions'
import { bridgePillText } from '../../src/ui/TopBar'
import type { Playbook } from '../../src/domain/types'

const base = () => structuredClone(improved) as unknown as Playbook
const S = () => useAppStore.getState()
const liveBody = { label: 'phishing', score: 0.93, reasons: ['Lookalike domain'], attackTags: ['T1566.002'], provider: 'claude-code', model: 'claude-opus-5-5' }
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true)
  S().setPlaybook(base())
  S().setAiMode('offline')
})
afterEach(() => vi.unstubAllGlobals())

describe('R28: the live AI result is cached per case and mode', () => {
  it('asks the bridge on the first live replay only, then reuses the answer', async () => {
    const fetchFn = vi.fn(async () => ok(liveBody))
    vi.stubGlobal('fetch', fetchFn)
    S().setAiMode('live')
    await S().runReplay()
    expect(fetchFn).toHaveBeenCalledTimes(1)
    expect(S().replay.ai?.triage.provider).toBe('claude-code')
    expect(S().aiCache?.key).toBe(aiCacheKey(S().caseFile.id, 'live'))

    await S().runReplay()
    await S().runReplay({ play: false })
    expect(fetchFn).toHaveBeenCalledTimes(1)
    expect(S().replay.ai?.triage).toEqual(S().aiCache?.result.triage)
    expect(S().replay.ai?.reason).toMatch(/reused from the first live replay/)
    expect(S().lastAiReason).toMatch(/reused/)

    // Compare resolves through the same cache.
    const r = await S().resolveAi()
    expect(r.triage.provider).toBe('claude-code')
    expect(fetchFn).toHaveBeenCalledTimes(1)

    // A graph edit clears the replay but not the cache: the email has not changed.
    S().updateNode('headers', { durationMin: 9 })
    await S().runReplay()
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('clears when Live AI is switched off and on again', async () => {
    const fetchFn = vi.fn(async () => ok(liveBody))
    vi.stubGlobal('fetch', fetchFn)
    S().setAiMode('live')
    await S().runReplay()
    S().setAiMode('offline')
    expect(S().aiCache).toBeNull()
    await S().runReplay()
    expect(S().replay.ai?.triage.provider).toBe('cached')
    expect(fetchFn).toHaveBeenCalledTimes(1)
    S().setAiMode('live')
    await S().runReplay()
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('clears when the case changes', async () => {
    const fetchFn = vi.fn(async () => ok(liveBody))
    vi.stubGlobal('fetch', fetchFn)
    S().setAiMode('live')
    await S().runReplay()
    useAppStore.setState({ caseFile: { ...S().caseFile, id: 'another-case' } })
    await S().runReplay()
    expect(fetchFn).toHaveBeenCalledTimes(2)
    expect(S().aiCache?.key).toBe(aiCacheKey('another-case', 'live'))
  })

  it('never caches a fallback, so a bridge that comes back is asked', async () => {
    const down = vi.fn(async () => { throw new TypeError('connection refused') })
    vi.stubGlobal('fetch', down)
    S().setAiMode('live')
    await S().runReplay()
    expect(S().replay.ai?.triage.provider).toBe('cached')
    expect(S().replay.ai?.reason).toMatch(/Bridge unreachable/)
    expect(S().aiCache).toBeNull()
    const up = vi.fn(async () => ok(liveBody))
    vi.stubGlobal('fetch', up)
    // I2: the failure degraded Live AI; it is asked again once the bridge passes a health check and Live AI is
    // switched off and on.
    S().setBridge({ up: true, detail: 'Claude Code 2.1.0 connected' })
    S().setAiMode('offline')
    S().setAiMode('live')
    await S().runReplay()
    expect(up).toHaveBeenCalledTimes(1)
    expect(S().replay.ai?.triage.provider).toBe('claude-code')
  })

  it('an answer that arrives after Live AI was switched off and on does not fill the cache', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    vi.stubGlobal('fetch', vi.fn(async () => { await gate; return ok(liveBody) }))
    S().setAiMode('live')
    const pending = S().runReplay()
    S().setAiMode('offline')
    S().setAiMode('live')
    release()
    await pending
    expect(S().aiCache).toBeNull()
    expect(S().replay.output).toBeNull()
  })

  it('offline mode never touches the network or the cache', async () => {
    const fetchFn = vi.fn(async () => ok(liveBody))
    vi.stubGlobal('fetch', fetchFn)
    await S().runReplay()
    await S().runReplay()
    expect(fetchFn).not.toHaveBeenCalled()
    expect(S().aiCache).toBeNull()
  })
})

describe('file actions', () => {
  it('slugs a playbook name into a file name', () => {
    expect(playbookSlug('Improved credential-phish playbook')).toBe('improved-credential-phish-playbook')
    expect(playbookSlug('  Café / Ops: v2!! ')).toBe('cafe-ops-v2')
    expect(playbookSlug('???')).toBe('playbook')
    expect(playbookSlug('x'.repeat(200))).toHaveLength(60)
    const p = { ...base(), name: 'Podesta 2016: improved' }
    expect(playbookFileName(p)).toBe('podesta-2016-improved.playbook.json')
    expect(sopFileName(p)).toBe('podesta-2016-improved-sop.md')
  })

  it('a corrupt file leaves the playbook, history and replay unchanged', async () => {
    await S().runReplay()
    const before = { playbook: S().playbook, history: S().history, replay: S().replay }
    expect(loadPlaybookText('{"schemaVersion":2}', 'corrupt.json')).toBe(false)
    expect(loadPlaybookText('not json', 'x.json')).toBe(false)
    expect(S().playbook).toBe(before.playbook)
    expect(S().history).toBe(before.history)
    expect(S().replay).toBe(before.replay)
  })

  it('a good file replaces the playbook as an undoable edit and clears the replay', async () => {
    await S().runReplay()
    S().select('headers')
    const before = S().playbook
    const seq = S().loadSeq
    // Same graph, positions only: setPlaybook would keep the replay (R24); a load always clears it.
    const file = { ...base(), name: 'Loaded copy', nodes: base().nodes.map((n) => ({ ...n, position: { x: n.position.x + 16, y: n.position.y } })) }
    expect(loadPlaybookText(serializePlaybook(file), 'copy.playbook.json')).toBe(true)
    expect(S().playbook.name).toBe('Loaded copy')
    expect(S().replay.output).toBeNull()
    expect(S().selectedNodeId).toBeNull()
    expect(S().loadSeq).toBe(seq + 1)
    S().undo()
    expect(S().playbook).toEqual(before)
  })

  it('a saved playbook parses back to itself', () => {
    const r = parsePlaybook(serializePlaybook(S().playbook))
    expect(r.ok && r.playbook).toEqual(S().playbook)
  })
})

describe('bridge status pill', () => {
  const up = { up: true, detail: 'Claude Code 2.1.0 connected', checked: true }
  const off = { up: false, detail: 'Bridge offline', checked: true }
  it('says connected or offline with the fallback it will use', () => {
    expect(bridgePillText(up, true, true)).toMatchObject({ text: 'Claude Code connected', connected: true, uses: 'Claude Code, live' })
    expect(bridgePillText(off, false, true)).toMatchObject({ text: 'Bridge offline · cached', connected: false })
    expect(bridgePillText(off, true, false)).toMatchObject({ text: 'Bridge offline · heuristic', uses: 'the heuristic score (fallback)' })
    expect(bridgePillText({ up: false, detail: 'Bridge up, Claude Code not found', checked: true }, true, true).text).toBe('Claude Code not found · cached')
    expect(bridgePillText({ up: false, detail: 'Not checked yet', checked: false }, false, true).text).toBe('Checking bridge…')
  })
  it('setBridge marks the status checked', () => {
    expect(S().bridge.checked).toBe(false)
    S().setBridge({ up: false, detail: 'Bridge offline' })
    expect(S().bridge).toEqual({ up: false, detail: 'Bridge offline', checked: true })
  })
})

describe('M3: a toast Undo only undoes its own edit', () => {
  it('Load then Undo from the toast restores the previous playbook', () => {
    const before = S().playbook
    const file = { ...base(), id: 'loaded', name: 'Loaded' }
    expect(loadPlaybookText(serializePlaybook(file), 'x.playbook.json')).toBe(true)
    const token = S().playbook
    expect(S().undoIf(token)).toBe(true)
    expect(S().playbook).toEqual(before)
  })
  it('after another edit the toast Undo is a no-op', () => {
    const file = { ...base(), id: 'loaded', name: 'Loaded' }
    loadPlaybookText(serializePlaybook(file), 'x.playbook.json')
    const token = S().playbook
    S().updateNode('headers', { durationMin: 9 })
    const now = S().playbook
    expect(S().undoIf(token)).toBe(false)
    expect(S().playbook).toBe(now)
    // An undo and a redo in between also change the history the toast saw.
    S().undo()
    S().redo()
    expect(S().undoIf(token)).toBe(false)
  })
  it('after the edit was already undone by Ctrl+Z, the toast Undo does not undo again', () => {
    const file = { ...base(), id: 'loaded', name: 'Loaded' }
    S().updateNode('headers', { durationMin: 7 })
    const earlier = S().playbook
    loadPlaybookText(serializePlaybook(file), 'x.playbook.json')
    const token = S().playbook
    S().undo()
    expect(S().playbook).toBe(earlier)
    expect(S().undoIf(token)).toBe(false)
    expect(S().playbook).toBe(earlier)
  })
})
