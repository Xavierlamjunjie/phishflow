import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import improved from '../../src/playbooks/improved-credential-phish.json'
import { useAppStore } from '../../src/state/store'
import { AUTOSAVE_KEY, loadAutosave } from '../../src/state/autosave'
import { NODE_TYPES } from '../../src/domain/nodeTypes'
import type { Playbook } from '../../src/domain/types'

const base = () => structuredClone(improved) as unknown as Playbook
const S = () => useAppStore.getState()

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true)
  S().setPlaybook(base())
  S().setAiMode('offline')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('store: editing', () => {
  it('starts from the improved playbook when there is no autosave', () => {
    expect(useAppStore.getInitialState().playbook).toEqual(base())
  })
  it('addNode uses the registry defaults', () => {
    S().addNode('headerAnalysis', { x: 32, y: 48 })
    const n = S().playbook.nodes.at(-1)!
    const def = NODE_TYPES.headerAnalysis
    expect(n.kind).toBe('headerAnalysis')
    expect(n.durationMin).toBe(5)
    expect(n.label).toBe(def.title)
    expect(n.position).toEqual({ x: 32, y: 48 })
    expect(n.attackTags).toEqual(def.defaultAttackTags)
    expect(n.config).toEqual(def.defaultConfig)
    expect(n.config).not.toBe(def.defaultConfig)
    expect(n.attackTags).not.toBe(def.defaultAttackTags)
    expect(new Set(S().playbook.nodes.map((x) => x.id)).size).toBe(S().playbook.nodes.length)
  })
  it('updateNode after runReplay clears the stale replay output', async () => {
    await S().runReplay()
    expect(S().replay.output?.ok).toBe(true)
    expect(S().replay.ai?.triage.provider).toBe('cached')
    S().updateNode('headers', { durationMin: 30 })
    expect(S().playbook.nodes.find((n) => n.id === 'headers')!.durationMin).toBe(30)
    expect(S().replay.output).toBeNull()
  })
  it('undo restores the previous playbook and redo reapplies the edit', () => {
    const before = S().playbook
    S().updateNode('headers', { label: 'Headers v2' })
    const after = S().playbook
    S().undo()
    expect(S().playbook).toEqual(before)
    S().redo()
    expect(S().playbook).toEqual(after)
  })
  it('caps the undo history at 50 entries', () => {
    for (let i = 1; i <= 60; i++) S().updateNode('headers', { durationMin: i })
    for (let i = 0; i < 70; i++) S().undo()
    // 60 edits, only the last 50 can be undone: 10 is the oldest reachable value.
    expect(S().playbook.nodes.find((n) => n.id === 'headers')!.durationMin).toBe(10)
  })
  it('connect from a decision node stores the branch', () => {
    S().addNode('lessonsLearned', { x: 960, y: 368 })
    const id = S().playbook.nodes.at(-1)!.id
    S().connect('decision', id, 'benign')
    const e = S().playbook.edges.find((x) => x.source === 'decision' && x.target === id)
    expect(e?.branch).toBe('benign')
  })
  it('connect drops a branch from a non-decision source, and ignores self-loops and duplicates', () => {
    const n = S().playbook.edges.length
    S().connect('headers', 'lessons', 'benign')
    const e = S().playbook.edges.find((x) => x.source === 'headers' && x.target === 'lessons')!
    expect(e.branch).toBeUndefined()
    S().connect('headers', 'lessons')
    S().connect('headers', 'headers')
    S().connect('headers', 'missing')
    expect(S().playbook.edges.length).toBe(n + 1)
  })
  it('removeNodes drops the nodes, their edges and a selection on them', () => {
    S().select('decision')
    S().removeNodes(['decision'])
    expect(S().playbook.nodes.some((n) => n.id === 'decision')).toBe(false)
    expect(S().playbook.edges.some((e) => e.source === 'decision' || e.target === 'decision')).toBe(false)
    expect(S().selectedNodeId).toBeNull()
  })
  it('removeEdges removes only the named edges', () => {
    S().removeEdges(['e-intake-headers'])
    expect(S().playbook.edges.some((e) => e.id === 'e-intake-headers')).toBe(false)
    expect(S().playbook.edges.length).toBe(base().edges.length - 1)
  })
  it('setScenario ignores an unknown id (simulate would throw on it)', () => {
    S().setScenario('assume-breach')
    S().setScenario('no-such-scenario')
    expect(S().scenarioId).toBe('assume-breach')
  })
})

describe('store: autosave', () => {
  it('debounces saves by 500ms', () => {
    vi.useFakeTimers()
    const m = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) },
      removeItem: (k: string) => { m.delete(k) }, clear: () => m.clear(), key: () => null, length: 0,
    })
    S().updateNode('headers', { label: 'First' })
    S().updateNode('headers', { label: 'Second' })
    vi.advanceTimersByTime(499)
    expect(m.has(AUTOSAVE_KEY)).toBe(false)
    vi.advanceTimersByTime(1)
    const saved = loadAutosave(localStorage)
    expect(saved?.nodes.find((n) => n.id === 'headers')!.label).toBe('Second')
  })
})
