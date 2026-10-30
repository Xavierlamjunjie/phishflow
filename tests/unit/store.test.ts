import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import improved from '../../src/playbooks/improved-credential-phish.json'
import actual from '../../src/playbooks/actual-2016.json'
import {
  CLOCK_RATE_MIN_PER_S, CLOCK_READY, advanceClock, nextEventTime, replayEnd, runStateOf, sameGraph, useAppStore,
} from '../../src/state/store'
import { AUTOSAVE_KEY, PREFS_KEY, loadAutosave } from '../../src/state/autosave'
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

describe('store: replay clock (case minutes)', () => {
  const runAssumeBreach = async (play = true) => {
    S().setScenario('assume-breach')
    await S().runReplay({ play })
    const out = S().replay.output
    if (!out?.ok) throw new Error('replay did not run')
    return out
  }

  it('I8: the replays end at their last engine event: improved 120 / 107, 2016 workflow 140 / 195', async () => {
    expect(CLOCK_RATE_MIN_PER_S).toBe(4)
    const ends: Record<string, number> = {}
    for (const [name, p] of [['improved', base()], ['actual', structuredClone(actual) as unknown as Playbook]] as const) {
      for (const sc of ['assume-breach', 'historical']) {
        S().setPlaybook(p)
        S().setScenario(sc)
        await S().runReplay({ play: false })
        ends[`${name}/${sc}`] = replayEnd(S().replay.output)
      }
    }
    expect(ends).toEqual({ 'improved/assume-breach': 120, 'improved/historical': 107, 'actual/assume-breach': 140, 'actual/historical': 195 })
  })

  it('pure helpers: advanceClock scales by speed and clamps at the end; nextEventTime walks event times', async () => {
    expect(advanceClock(0, 1000, 1, 120)).toBe(4)
    expect(advanceClock(10, 500, 4, 120)).toBe(18)
    expect(advanceClock(CLOCK_READY, 250, 2, 120)).toBe(2)
    expect(advanceClock(119, 5000, 4, 120)).toBe(120)
    expect(advanceClock(50, 0, 1, 120)).toBe(50)
    const out = await runAssumeBreach(false)
    expect(replayEnd(out)).toBe(120)
    expect(nextEventTime(out, 0)).toBe(10)
    expect(nextEventTime(out, 12.6)).toBe(45)
    expect(nextEventTime(out, 107)).toBe(120)
    expect(nextEventTime(out, 120)).toBe(120)
  })

  it('runReplay starts playing at T+0; tick advances the clock and completes at the last event', async () => {
    await runAssumeBreach()
    expect(S().replay.clockMin).toBe(0)
    expect(S().replay.playing).toBe(true)
    expect(runStateOf(S().replay)).toBe('running')
    // R27: T+0 to T+5 is idle (nothing within 5 min until the click at T+10), so it runs at 4x: 312.5 ms. Then the
    // click arrives at 1x (5 min in 1.25 s); 0.9375 s are left at T+10.
    S().tick(1562.5)
    expect(S().replay.clockMin).toBeCloseTo(10)
    // Inside the human verdict (T+62 to T+87) a node is running, so the clock runs at the plain rate.
    useAppStore.setState({ replay: { ...S().replay, clockMin: 62 } })
    S().tick(2500) // 2.5 s at 1x = 10 case minutes
    expect(S().replay.clockMin).toBeCloseTo(72)
    S().setSpeed(4)
    S().tick(200) // 0.2 s at 4x = 3.2 case minutes
    expect(S().replay.clockMin).toBeCloseTo(75.2)
    S().tick(60_000)
    expect(S().replay.clockMin).toBe(120)
    expect(S().replay.playing).toBe(false)
    expect(runStateOf(S().replay)).toBe('complete')
  })

  it('pause stops the clock; tick does nothing while paused; play resumes', async () => {
    await runAssumeBreach()
    useAppStore.setState({ replay: { ...S().replay, clockMin: 62 } }) // inside the human verdict: plain rate
    S().tick(1000)
    S().pause()
    expect(runStateOf(S().replay)).toBe('paused')
    S().tick(5000)
    expect(S().replay.clockMin).toBeCloseTo(66)
    S().play()
    S().tick(1000)
    expect(S().replay.clockMin).toBeCloseTo(70)
  })

  it('step pauses and jumps to the next event time; reset goes back to Ready and keeps the result', async () => {
    await runAssumeBreach()
    S().tick(1000) // T+4
    S().step()
    expect(S().replay.playing).toBe(false)
    expect(S().replay.clockMin).toBe(10)
    S().step()
    expect(S().replay.clockMin).toBe(12)
    S().step()
    expect(S().replay.clockMin).toBe(45)
    S().reset()
    expect(S().replay.clockMin).toBe(CLOCK_READY)
    expect(runStateOf(S().replay)).toBe('ready')
    expect(S().replay.output?.ok).toBe(true)
    S().step()
    expect(S().replay.clockMin).toBe(0)
  })

  it('runReplay with play:false prepares the replay paused at T+0', async () => {
    await runAssumeBreach(false)
    expect(S().replay.clockMin).toBe(0)
    expect(S().replay.playing).toBe(false)
    expect(runStateOf(S().replay)).toBe('paused')
  })

  it('a broken graph never animates: the clock stays at Ready', async () => {
    S().connect('lessons', 'intake')
    await S().runReplay()
    expect(S().replay.output?.ok).toBe(false)
    expect(S().replay.playing).toBe(false)
    expect(S().replay.clockMin).toBe(CLOCK_READY)
    S().tick(5000)
    S().step()
    expect(S().replay.clockMin).toBe(CLOCK_READY)
    expect(runStateOf(S().replay)).toBe('ready')
  })
})

describe('store: R24, moving a node keeps the replay', () => {
  it('moveNodes keeps the output and the clock; undo/redo of the move keep them too', async () => {
    S().setScenario('assume-breach')
    await S().runReplay({ play: false })
    S().step(); S().step()
    const out = S().replay.output
    expect(out?.ok).toBe(true)
    S().moveNodes({ lessons: { x: 640, y: 432 } })
    expect(S().playbook.nodes.find((n) => n.id === 'lessons')!.position).toEqual({ x: 640, y: 432 })
    expect(S().replay.output).toBe(out)
    expect(S().replay.clockMin).toBe(12)
    S().undo()
    expect(S().playbook.nodes.find((n) => n.id === 'lessons')!.position).toEqual({ x: 640, y: 368 })
    expect(S().replay.output).toBe(out)
    S().redo()
    expect(S().replay.output).toBe(out)
  })

  it('config, edge and node add/remove edits still clear the replay', async () => {
    const edits: Array<() => void> = [
      () => S().updateNode('headers', { config: { ...S().playbook.nodes.find((n) => n.id === 'headers')!.config, checkSpf: false } }),
      () => S().updateNode('headers', { durationMin: 7 }),
      () => S().removeEdges(['e-intake-headers']),
      () => S().connect('headers', 'lessons'),
      () => S().addNode('headerAnalysis', { x: 1200, y: 0 }),
      () => S().removeNodes(['lessons']),
    ]
    for (const edit of edits) {
      S().setPlaybook(base())
      await S().runReplay({ play: false })
      expect(S().replay.output?.ok).toBe(true)
      edit()
      expect(S().replay.output).toBeNull()
      expect(S().replay.clockMin).toBe(CLOCK_READY)
    }
  })

  it('sameGraph ignores positions, the playbook name and node labels (M2), nothing else', () => {
    const a = base()
    const moved = { ...a, nodes: a.nodes.map((n) => ({ ...n, position: { x: n.position.x + 16, y: n.position.y } })) }
    expect(sameGraph(a, moved)).toBe(true)
    const relabelled = { ...a, nodes: a.nodes.map((n, i) => (i === 0 ? { ...n, label: 'X' } : n)) }
    expect(sameGraph(a, relabelled)).toBe(true)
    expect(sameGraph(a, { ...a, name: 'Renamed' })).toBe(true)
    expect(sameGraph(a, { ...a, nodes: a.nodes.map((n, i) => (i === 0 ? { ...n, durationMin: 9 } : n)) })).toBe(false)
    expect(sameGraph(a, { ...a, id: 'other' })).toBe(false)
  })

  it('M2: renaming the playbook or a node keeps the replay results and the clock', async () => {
    S().setScenario('assume-breach')
    await S().runReplay({ play: false })
    S().step(); S().step()
    const out = S().replay.output
    S().renamePlaybook('Renamed playbook')
    S().updateNode('headers', { label: 'Headers (renamed)' })
    expect(S().playbook.name).toBe('Renamed playbook')
    expect(S().replay.output).toBe(out)
    expect(S().replay.clockMin).toBe(12)
    S().undo()
    expect(S().replay.output).toBe(out)
  })

  it('a move while the AI resolves does not discard the replay', async () => {
    const pending = S().runReplay({ play: false })
    S().moveNodes({ lessons: { x: 656, y: 368 } })
    await pending
    expect(S().replay.output?.ok).toBe(true)
  })
})

describe('store: I1 multi-select', () => {
  it('select changes add and remove; the last node selected is the primary that drives the inspector', () => {
    S().select('headers')
    expect(S().selectedNodeIds).toEqual(['headers'])
    S().applySelection([{ id: 'urls', selected: true }])
    S().applySelection([{ id: 'ai', selected: true }])
    expect(new Set(S().selectedNodeIds)).toEqual(new Set(['headers', 'urls', 'ai']))
    expect(S().selectedNodeId).toBe('ai')
    S().applySelection([{ id: 'ai', selected: false }])
    expect(new Set(S().selectedNodeIds)).toEqual(new Set(['headers', 'urls']))
    expect(S().selectedNodeId).not.toBe('ai')
    expect(S().selectedNodeIds).toContain(S().selectedNodeId)
    // A plain click: React Flow deselects the others and selects one.
    S().applySelection([{ id: 'headers', selected: false }, { id: 'urls', selected: false }, { id: 'lessons', selected: true }])
    expect(S().selectedNodeIds).toEqual(['lessons'])
    expect(S().selectedNodeId).toBe('lessons')
    S().select(null)
    expect(S().selectedNodeIds).toEqual([])
    expect(S().selectedNodeId).toBeNull()
  })
  it('ignores unknown ids', () => {
    S().applySelection([{ id: 'nope', selected: true }])
    expect(S().selectedNodeIds).toEqual([])
  })
  it('deleting a selection removes every selected node, their edges and selected edges as ONE undoable edit', () => {
    const before = S().playbook
    S().applySelection([{ id: 'headers', selected: true }, { id: 'urls', selected: true }])
    S().removeElements(S().selectedNodeIds, ['e-verdict-decision'])
    const p = S().playbook
    expect(p.nodes.some((n) => n.id === 'headers' || n.id === 'urls')).toBe(false)
    expect(p.edges.some((e) => ['headers', 'urls'].includes(e.source) || ['headers', 'urls'].includes(e.target))).toBe(false)
    expect(p.edges.some((e) => e.id === 'e-verdict-decision')).toBe(false)
    expect(S().selectedNodeIds).toEqual([])
    expect(S().selectedNodeId).toBeNull()
    expect(S().history.past.at(-1)).toBe(before)
    S().undo()
    expect(S().playbook).toEqual(before)
  })
  it('undo keeps only the selected nodes that still exist', () => {
    S().addNode('headerAnalysis', { x: 1200, y: 0 })
    const id = S().playbook.nodes.at(-1)!.id
    S().applySelection([{ id: 'urls', selected: true }])
    expect(new Set(S().selectedNodeIds)).toEqual(new Set([id, 'urls']))
    S().undo()
    expect(S().selectedNodeIds).toEqual(['urls'])
    expect(S().selectedNodeId).toBe('urls')
  })
})

describe('store: I4 fractional case times', () => {
  // A hand-made result with fractional event times (parsePlaybook now refuses fractional durations, but the
  // clock helpers must not depend on that).
  const frac = { ok: true, outcome: { kind: 'stopped', reason: '', stoppedAtStepId: null }, nodeResults: {}, path: [], warnings: [],
    events: [0, 10.5, 10.7, 20.5].map((tMin) => ({ tMin, side: 'defence', text: '', status: 'neutral' })) } as unknown as Parameters<typeof nextEventTime>[0]
  it('nextEventTime compares the unfloored clock', () => {
    expect(nextEventTime(frac, 10.6)).toBe(10.7)
    expect(nextEventTime(frac, 10.5)).toBe(10.7)
    expect(nextEventTime(frac, 10)).toBe(10.5)
    expect(nextEventTime(frac, 20.5)).toBe(20.5)
  })
  it('runStateOf is complete at a fractional end and not before', () => {
    expect(runStateOf({ output: frac, clockMin: 20.5, playing: false })).toBe('complete')
    expect(runStateOf({ output: frac, clockMin: 20.4, playing: false })).toBe('paused')
  })
  it('the editor reads the run state from the unfloored clock (useReplayView, top bar)', () => {
    useAppStore.setState({ replay: { ...S().replay, output: frac, clockMin: 20.5, playing: false } })
    expect(runStateOf(S().replay)).toBe('complete')
    // The whole-minute clock the panels render with would read paused at T+20: the run state must not use it.
    expect(runStateOf({ ...S().replay, clockMin: Math.floor(S().replay.clockMin) })).toBe('paused')
  })
})

describe('store: M5 the replay palette collapse is not a preference', () => {
  it('the automatic collapse during a replay is not saved; a toggle by hand is', async () => {
    const m = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) },
      removeItem: (k: string) => { m.delete(k) }, clear: () => m.clear(), key: () => null, length: 0,
    })
    const saved = () => JSON.parse(m.get(PREFS_KEY) ?? '{}').paletteOpen
    if (!S().paletteOpen) S().togglePalette()
    expect(saved()).toBe(true)
    await S().runReplay()
    expect(S().paletteOpen).toBe(false)
    expect(saved()).toBe(true)
    S().togglePalette() // open again by hand
    S().togglePalette() // and closed by hand: now that is the preference
    expect(saved()).toBe(false)
  })
})
