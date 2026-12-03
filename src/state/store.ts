import { create, type StoreApi, type UseBoundStore } from 'zustand'
import { NODE_TYPES } from '../domain/nodeTypes'
import { replayEnd, replayReachesAi, simulate, type ReplayOutput } from '../domain/replay'
import { fallbackTriage, resolveTriage, type AiMode, type ResolvedTriage } from '../ai/provider'
import type { CaseFile, NodeKind, Playbook, PlaybookEdge, PlaybookNode, Verdict } from '../domain/types'
import caseJson from '../cases/podesta-2016.json'
import improvedJson from '../playbooks/improved-credential-phish.json'
import { loadAutosave, loadPrefs, saveAutosave, savePrefs } from './autosave'

export const CASE_FILE = caseJson as unknown as CaseFile
export const IMPROVED_PLAYBOOK = improvedJson as unknown as Playbook

export const HISTORY_MAX = 50
export const AUTOSAVE_DEBOUNCE_MS = 500
const VERDICTS: readonly Verdict[] = ['malicious', 'suspicious', 'benign']

type XY = { x: number; y: number }
export type Speed = 1 | 2 | 4

/* ---------- the replay clock (case minutes from delivery) ---------- */

/**
 * Case minutes per real second at 1x, while something is happening. Idle stretches fast-forward (R27), so every
 * shipped replay takes at most 35 s at 1x: improved 23 s (assume breach, T+120) and 20 s (historical, T+107), the
 * 2016 workflow 17 s (assume breach, T+140) and 20 s (historical, T+195). See tests/unit/fastForward.test.ts.
 */
export const CLOCK_RATE_MIN_PER_S = 4
/** Clock value before the first event: Ready, nothing has happened on screen. */
export const CLOCK_READY = -1

/** The case time a replay completes at (one definition, in the domain: M6). */
export { replayEnd }

/** The clock after dtMs of real time at a speed, never past the end. */
export function advanceClock(clockMin: number, dtMs: number, speed: Speed, end: number): number {
  if (!(dtMs > 0)) return Math.min(clockMin, end)
  return Math.min(end, Math.max(0, clockMin) + (dtMs / 1000) * CLOCK_RATE_MIN_PER_S * speed)
}

/* ---------- R27: fast-forward idle stretches ---------- */

/** Idle stretches run at this multiple of the current speed. */
export const FAST_FORWARD = 4
/** The fast-forward stops this many case-minutes before the next event, which then arrives at the normal pace. */
export const FAST_FORWARD_LEAD_MIN = 5

/**
 * The clock after dtMs of real time (R27). When no node is running and no event (an engine event or a node
 * starting) falls within the next FAST_FORWARD_LEAD_MIN case-minutes, the clock runs at FAST_FORWARD x the
 * speed until that lead before the next event; otherwise at the speed. Continuous, and no event is jumped: the
 * fast stretch always ends short of the next event. Never past the end.
 */
export function advanceReplayClock(output: ReplayOutput | null, clockMin: number, dtMs: number, speed: Speed): number {
  const end = replayEnd(output)
  if (!output?.ok) return Math.min(clockMin, end)
  const marks = [...output.events.map((e) => e.tMin),
    ...Object.values(output.nodeResults).flatMap((r) => (r.startMin === null ? [] : [r.startMin])), end]
  const running = Object.values(output.nodeResults)
    .filter((r): r is typeof r & { startMin: number; endMin: number } => r.startMin !== null && r.endMin !== null && r.endMin > r.startMin)
  const rate = (CLOCK_RATE_MIN_PER_S * speed) / 1000 // case minutes per real ms
  let c = Math.max(0, clockMin)
  let ms = dtMs > 0 ? dtMs : 0
  while (ms > 0 && c < end) {
    const next = Math.min(...marks.filter((m) => m > c), end)
    const busy = running.some((r) => r.startMin <= c && c < r.endMin)
    const fastUntil = next - FAST_FORWARD_LEAD_MIN
    const fast = !busy && fastUntil > c
    const r = fast ? rate * FAST_FORWARD : rate
    const stop = fast ? fastUntil : next
    const need = (stop - c) / r
    if (ms < need) { c += ms * r; ms = 0 } else { c = stop; ms -= need }
  }
  return Math.min(c, end)
}

/** The first engine event time strictly after the clock (compared unfloored); the end when none is left. */
export function nextEventTime(output: ReplayOutput | null, clockMin: number): number {
  if (!output?.ok) return clockMin
  const later = output.events.map((e) => e.tMin).filter((t) => t > clockMin)
  return later.length ? Math.min(...later) : replayEnd(output)
}

export type RunState = 'ready' | 'running' | 'paused' | 'complete'
/**
 * The state chip's word for a replay: no result or the Ready clock is Ready; the end is Complete. Pass the
 * unfloored clock: a whole-minute clock never reaches a fractional end (I4).
 */
export function runStateOf(r: Pick<ReplayState, 'output' | 'clockMin' | 'playing'>): RunState {
  if (!r.output?.ok || r.clockMin < 0) return 'ready'
  if (r.clockMin >= replayEnd(r.output)) return 'complete'
  return r.playing ? 'running' : 'paused'
}

/**
 * Two playbooks that differ only in node positions (ruling R24), the playbook name or node labels (M2) replay
 * identically: none of these reach the engine's evaluation, so a rename keeps the replay results.
 */
export function sameGraph(a: Playbook, b: Playbook): boolean {
  if (a === b) return true
  const strip = (p: Playbook) => JSON.stringify({ ...p, name: '', nodes: p.nodes.map(({ position: _p, label: _l, ...n }) => n) })
  return strip(a) === strip(b)
}

export interface ReplayState {
  output: ReplayOutput | null; ai: ResolvedTriage | null
  /** Case clock in minutes from delivery; fractional while playing. CLOCK_READY = nothing has happened yet. */
  clockMin: number
  playing: boolean; speed: Speed
  /** The AI triage is being resolved for a replay that is about to start. */
  resolving: boolean
}

export interface AppState {
  /** The primary selection: the node the inspector shows (the last one selected). Always in selectedNodeIds. */
  selectedNodeId: string | null
  /** Every selected node (a set: unique ids). Ctrl/Shift-click and Shift-box-select add to it; Delete removes all. */
  selectedNodeIds: string[]
  playbook: Playbook; caseFile: CaseFile; scenarioId: string;
  aiMode: AiMode;
  /** The bridge's last health check (polled every BRIDGE_POLL_MS); checked=false until the first answer. */
  bridge: BridgeStatus;
  /**
   * Ruling R28: the live AI result for one case and mode, so later replays (and Compare) reuse it instead of
   * asking Claude Code again. Only a genuine live answer is kept; switching Live AI off and on, or a different
   * case, starts over.
   */
  aiCache: { key: string; result: ResolvedTriage } | null;
  /** Counts loaded files, so the canvas re-centres on a load even when the file keeps the same playbook id. */
  loadSeq: number;
  /** The last ResolvedTriage.reason (replay or Compare), for the status pill's tooltip. */
  lastAiReason: string | null;
  /** The last resolved AI result (replay or Compare): the pill's tooltip names its source and any fallback (M9). */
  lastAi: ResolvedTriage | null;
  /**
   * I2: set after a live request timed out or failed. Until it clears, Live AI replays use the fallback without
   * asking the bridge. It clears once a health check has passed AND Live AI has been switched off and on again.
   */
  aiDegraded: { healthPassed: boolean; retoggled: boolean } | null;
  /** I7: the last replay that failed with an error (the editor shows it as a toast). seq tells repeats apart. */
  replayError: { message: string; seq: number } | null;
  replay: ReplayState;
  compareOpen: boolean;
  /** Snapshot history of `playbook` for undo/redo (max HISTORY_MAX entries each way). */
  history: { past: Playbook[]; future: Playbook[] };
  /** Step palette: 232px expanded or the 40px icon rail. */
  paletteOpen: boolean;
  /**
   * M5: the palette state the person chose (saved to prefs). A replay collapses the palette without changing it,
   * so the automatic collapse never becomes the saved preference.
   */
  palettePref: boolean;

  setPlaybook(p: Playbook): void;
  /** Replace the playbook with a loaded file: undoable, clears the selection and the replay. */
  loadPlaybook(p: Playbook): void;
  setBridge(b: { up: boolean; detail: string }): void;
  /**
   * The AI triage for the current case and mode, through the R28 cache. One request per case and mode is in
   * flight at a time: Replay and Compare (and a StrictMode double effect) share it (M4).
   */
  resolveAi(): Promise<ResolvedTriage>;
  /** Abort the in-flight live AI request; the waiting replay runs with the fallback. */
  cancelAi(): void;
  addNode(kind: NodeKind, position: XY): void;
  updateNode(id: string, patch: Partial<Omit<PlaybookNode, 'id' | 'kind'>>): void; removeNodes(ids: string[]): void;
  /** Delete a selection: these nodes, their edges and these edges, as one undoable edit. */
  removeElements(nodeIds: string[], edgeIds: string[]): void;
  /** React Flow select changes (click, Ctrl/Shift-click, box select). */
  applySelection(changes: Array<{ id: string; selected: boolean }>): void;
  connect(source: string, target: string, branch?: Verdict): void; removeEdges(ids: string[]): void;
  /** Move several nodes as one undoable edit (a drag of a selection). */
  moveNodes(positions: Record<string, XY>): void;
  renamePlaybook(name: string): void;
  select(id: string | null): void; setScenario(id: string): void; setAiMode(m: AiMode): void;
  /** Resolve the AI, simulate and start at T+0 (paused there with play:false). A broken graph never animates. */
  runReplay(opts?: { play?: boolean }): Promise<void>
  play(): void; pause(): void
  /** Advance the playing clock by dtMs of real time (the animation-frame driver calls this). */
  tick(dtMs: number): void
  /** Pause and jump to the next event time. */
  step(): void
  /** Back to the start (Ready); the result is kept so Step and Replay start from T+0. */
  reset(): void
  setSpeed(s: Speed): void; toggleCompare(): void;
  togglePalette(): void;
  undo(): void; redo(): void;
  /**
   * M3: a toast's Undo. Undo only while `after` (the playbook the toast's edit produced) is still the current one;
   * once anything else changed the history (an edit, an undo, a load) it is a no-op. True when it undid.
   */
  undoIf(after: Playbook): boolean;
}

export interface BridgeStatus { up: boolean; detail: string; checked: boolean }
export const BRIDGE_POLL_MS = 15_000

/** The R28 cache key: one case, one AI mode. */
export const aiCacheKey = (caseId: string, mode: AiMode) => `${caseId}|${mode}`

const IDLE_REPLAY: ReplayState = { output: null, ai: null, clockMin: CLOCK_READY, playing: false, speed: 1, resolving: false }
/** What every graph edit does to the replay: no result, back to Ready (speed is kept). */
const cleared = (r: ReplayState): ReplayState => ({ ...r, output: null, clockMin: CLOCK_READY, playing: false, resolving: false })

function uniqueId(prefix: string, taken: Set<string>): string {
  let i = 1
  while (taken.has(`${prefix}-${i}`)) i++
  return `${prefix}-${i}`
}

export const useAppStore: UseBoundStore<StoreApi<AppState>> = create<AppState>()((set, get) => {
  const prefs = loadPrefs(CASE_FILE)

  /**
   * Apply an edit to the playbook: snapshot the current one for undo, drop the redo stack, and clear the
   * replay output so stale results never show on an edited graph. A move only (R24) keeps the replay: positions
   * don't change what the engine computes. A null or unchanged result is a no-op.
   */
  const edit = (fn: (p: Playbook) => Playbook | null) => {
    const s = get()
    const next = fn(s.playbook)
    if (!next || next === s.playbook) return
    set({
      playbook: next,
      history: { past: [...s.history.past, s.playbook].slice(-HISTORY_MAX), future: [] },
      replay: sameGraph(next, s.playbook) ? s.replay : cleared(s.replay),
    })
  }

  /** Swap in a playbook from the undo/redo stacks, keeping the selection only if its node survives. */
  const restore = (p: Playbook, history: AppState['history']) => {
    const s = get()
    set({ playbook: p, history, ...surviving(p, s), replay: sameGraph(p, s.playbook) ? s.replay : cleared(s.replay) })
  }

  /** The selection that survives a playbook change: only nodes that still exist; the primary falls back to the last. */
  const surviving = (p: Playbook, s: Pick<AppState, 'selectedNodeId' | 'selectedNodeIds'>) => {
    const ids = new Set(p.nodes.map((n) => n.id))
    const selectedNodeIds = s.selectedNodeIds.filter((id) => ids.has(id))
    const selectedNodeId = s.selectedNodeId !== null && ids.has(s.selectedNodeId) ? s.selectedNodeId : selectedNodeIds.at(-1) ?? null
    return { selectedNodeIds, selectedNodeId }
  }

  /** Bumped whenever Live AI is switched, so a request started before the switch never fills the cache after it. */
  let aiGen = 0
  /** M4: the one AI request in flight, keyed by case and mode (and the Live AI generation). */
  let inflight: { key: string; gen: number; promise: Promise<ResolvedTriage>; ctrl: AbortController } | null = null
  let errorSeq = 0
  /** I2: degraded clears once both a passing health check and an off/on toggle of Live AI have happened. */
  const settleDegraded = (d: AppState['aiDegraded']) => (d && d.healthPassed && d.retoggled ? null : d)

  return {
    playbook: loadAutosave() ?? IMPROVED_PLAYBOOK,
    selectedNodeId: null,
    selectedNodeIds: [],
    caseFile: CASE_FILE,
    scenarioId: prefs.scenarioId,
    aiMode: 'offline',
    bridge: { up: false, detail: 'Not checked yet', checked: false },
    aiCache: null,
    loadSeq: 0,
    lastAiReason: null,
    lastAi: null,
    aiDegraded: null,
    replayError: null,
    replay: IDLE_REPLAY,
    compareOpen: false,
    history: { past: [], future: [] },
    paletteOpen: prefs.paletteOpen,
    palettePref: prefs.paletteOpen,

    setPlaybook: (p) => {
      edit(() => p)
      const s = get()
      set(surviving(s.playbook, s))
    },

    loadPlaybook: (p) => {
      const s = get()
      set({
        playbook: p,
        history: { past: [...s.history.past, s.playbook].slice(-HISTORY_MAX), future: [] },
        selectedNodeId: null,
        selectedNodeIds: [],
        replay: cleared(s.replay),
        loadSeq: s.loadSeq + 1,
      })
    },

    setBridge: (b) => {
      const d = get().aiDegraded
      set({ bridge: { up: b.up, detail: b.detail, checked: true },
        ...(d && b.up ? { aiDegraded: settleDegraded({ ...d, healthPassed: true }) } : {}) })
    },

    resolveAi: () => {
      const { caseFile, aiMode, aiCache, bridge, aiDegraded } = get()
      const key = aiCacheKey(caseFile.id, aiMode)
      const done = (result: ResolvedTriage) => { set({ lastAiReason: result.reason, lastAi: result }); return result }
      if (aiMode === 'live' && aiCache?.key === key) {
        return Promise.resolve(done({ ...aiCache.result, reason: `${aiCache.result.reason}, reused from the first live replay` }))
      }
      if (inflight && inflight.key === key && inflight.gen === aiGen) return inflight.promise
      // I2: no request when the last health check said the bridge is down, or after a failure this session.
      if (aiMode === 'live' && bridge.checked && !bridge.up) {
        return Promise.resolve(done(fallbackTriage(caseFile, `${bridge.detail} at the last check`, 'offline')))
      }
      if (aiMode === 'live' && aiDegraded) {
        return Promise.resolve(done(fallbackTriage(caseFile, 'Live AI degraded after an earlier failure', 'degraded')))
      }
      const gen = aiGen
      const ctrl = new AbortController()
      const promise = (async () => {
        const result = await resolveTriage(caseFile, aiMode, { signal: ctrl.signal })
        if (gen === aiGen) {
          // Only a real Claude Code answer is worth keeping: a fallback should be retried once the bridge is back.
          if (aiMode === 'live' && result.triage.provider === 'claude-code' && get().caseFile.id === caseFile.id) {
            set({ aiCache: { key, result } })
          }
          // A timeout or an error degrades Live AI for the session (a cancel does not).
          if (aiMode === 'live' && (result.fallback === 'timeout' || result.fallback === 'error')) {
            set({ aiDegraded: { healthPassed: false, retoggled: false } })
          }
          done(result)
        }
        return result
      })()
      const mine = { key, gen, promise, ctrl }
      inflight = mine
      promise.then(() => { if (inflight === mine) inflight = null }, () => { if (inflight === mine) inflight = null })
      return promise
    },

    cancelAi: () => { inflight?.ctrl.abort() },

    addNode: (kind, position) => {
      const def = NODE_TYPES[kind]
      if (!def) return
      let id = ''
      edit((p) => {
        id = uniqueId(kind, new Set(p.nodes.map((n) => n.id)))
        const node: PlaybookNode = {
          id, kind, label: def.title, position: { x: position.x, y: position.y },
          durationMin: def.defaultDurationMin, attackTags: [...def.defaultAttackTags], config: { ...def.defaultConfig },
        }
        return { ...p, nodes: [...p.nodes, node] }
      })
      if (id) set({ selectedNodeId: id, selectedNodeIds: [id] })
    },

    updateNode: (id, patch) => edit((p) => {
      if (!p.nodes.some((n) => n.id === id)) return null
      return { ...p, nodes: p.nodes.map((n) => (n.id === id ? { ...n, ...patch, id: n.id, kind: n.kind } : n)) }
    }),

    moveNodes: (positions) => edit((p) => {
      let changed = false
      const nodes = p.nodes.map((n) => {
        const to = positions[n.id]
        if (!to || (to.x === n.position.x && to.y === n.position.y)) return n
        changed = true
        return { ...n, position: { x: to.x, y: to.y } }
      })
      return changed ? { ...p, nodes } : null
    }),

    renamePlaybook: (name) => edit((p) => {
      const v = name.trim()
      return v && v !== p.name ? { ...p, name: v } : null
    }),

    removeNodes: (ids) => get().removeElements(ids, []),

    removeElements: (nodeIds, edgeIds) => {
      const gone = new Set(nodeIds)
      const goneEdges = new Set(edgeIds)
      edit((p) => {
        if (!p.nodes.some((n) => gone.has(n.id)) && !p.edges.some((e) => goneEdges.has(e.id))) return null
        return { ...p, nodes: p.nodes.filter((n) => !gone.has(n.id)),
          edges: p.edges.filter((e) => !goneEdges.has(e.id) && !gone.has(e.source) && !gone.has(e.target)) }
      })
      const s = get()
      set(surviving(s.playbook, s))
    },

    applySelection: (changes) => {
      const s = get()
      const exists = new Set(s.playbook.nodes.map((n) => n.id))
      const ids = [...s.selectedNodeIds]
      let primary = s.selectedNodeId
      for (const c of changes) {
        if (!exists.has(c.id)) continue
        const at = ids.indexOf(c.id)
        if (c.selected) {
          if (at < 0) ids.push(c.id)
          primary = c.id
        } else if (at >= 0) {
          ids.splice(at, 1)
          if (primary === c.id) primary = null
        }
      }
      if (primary === null || !ids.includes(primary)) primary = ids.at(-1) ?? null
      if (primary === s.selectedNodeId && ids.length === s.selectedNodeIds.length && ids.every((x, i) => x === s.selectedNodeIds[i])) return
      set({ selectedNodeIds: ids, selectedNodeId: primary })
    },

    connect: (source, target, branch) => edit((p) => {
      if (source === target) return null
      const src = p.nodes.find((n) => n.id === source)
      if (!src || !p.nodes.some((n) => n.id === target)) return null
      // Only a Decision routes by verdict; a branch on any other source is meaningless.
      const b = src.kind === 'decision' && branch && VERDICTS.includes(branch) ? branch : undefined
      if (p.edges.some((e) => e.source === source && e.target === target && e.branch === b)) return null
      const stem = `e-${source}-${target}${b ? `-${b}` : ''}`
      const ids = new Set(p.edges.map((e) => e.id))
      const id = ids.has(stem) ? uniqueId(stem, ids) : stem
      const edge: PlaybookEdge = { id, source, target }
      if (b) edge.branch = b
      return { ...p, edges: [...p.edges, edge] }
    }),

    removeEdges: (ids) => {
      const gone = new Set(ids)
      edit((p) => (p.edges.some((e) => gone.has(e.id)) ? { ...p, edges: p.edges.filter((e) => !gone.has(e.id)) } : null))
    },

    select: (id) => {
      const s = get()
      if (id !== null && !s.playbook.nodes.some((n) => n.id === id)) return
      if (s.selectedNodeId === id && s.selectedNodeIds.length === (id === null ? 0 : 1)) return
      set({ selectedNodeId: id, selectedNodeIds: id === null ? [] : [id] })
    },

    setScenario: (id) => {
      const s = get()
      if (id === s.scenarioId || !s.caseFile.scenarios.some((x) => x.id === id)) return
      set({ scenarioId: id, replay: cleared(s.replay) })
    },

    setAiMode: (m) => {
      const s = get()
      if (m === s.aiMode) return
      aiGen++
      // A request from the old mode is no longer wanted.
      inflight?.ctrl.abort()
      inflight = null
      const d = s.aiDegraded
      set({ aiMode: m, aiCache: null, replay: { ...cleared(s.replay), ai: null },
        // Switching Live AI on again is half of what clears a degraded bridge (the other half: a passing health check).
        ...(d && m === 'live' ? { aiDegraded: settleDegraded({ ...d, retoggled: true }) } : {}) })
    },

    runReplay: async (opts) => {
      const start = get()
      if (start.replay.resolving) return
      const { playbook, caseFile, scenarioId, aiMode } = start
      const gen = aiGen
      set({ replay: { ...start.replay, resolving: true, playing: false } })
      // I7: whatever happens, resolving clears and nothing rejects; an error is reported for a toast.
      try {
        // The replay reaches no AI triage step (none on the canvas, or none the route gets to): the AI takes no part,
        // so nothing is sent to the bridge and no AI is recorded for the replay. simulate still takes a triage input;
        // no step reads it.
        const usesAi = replayReachesAi(playbook, caseFile, scenarioId)
        const ai = usesAi ? await get().resolveAi() : null
        const now = get()
        // The graph, scenario or AI mode changed while the AI resolved: this result would be stale. A move only
        // (R24) is not a change; simulate the current playbook so the result matches what is on screen.
        if (!sameGraph(now.playbook, playbook) || now.scenarioId !== scenarioId || now.aiMode !== aiMode || gen !== aiGen) return
        const output = simulate(now.playbook, caseFile, scenarioId, ai?.triage ?? fallbackTriage(caseFile, 'AI triage step not reached').triage)
        set({
          replay: { ...now.replay, output, ai, resolving: false,
            clockMin: output.ok ? 0 : CLOCK_READY, playing: output.ok && opts?.play !== false },
          // DESIGN.md: the step palette is collapsed during replay, so the canvas has the room.
          ...(output.ok ? { paletteOpen: false } : {}),
        })
      } catch (e) {
        set({ replayError: { message: e instanceof Error ? e.message : String(e), seq: ++errorSeq } })
      } finally {
        const r = get().replay
        if (r.resolving) set({ replay: { ...r, resolving: false, playing: false } })
      }
    },

    play: () => {
      const r = get().replay
      if (!r.output?.ok || r.clockMin >= replayEnd(r.output)) return
      set({ replay: { ...r, playing: true, clockMin: Math.max(0, r.clockMin) } })
    },
    pause: () => {
      const r = get().replay
      if (r.playing) set({ replay: { ...r, playing: false } })
    },

    tick: (dtMs) => {
      const r = get().replay
      if (!r.playing || !r.output?.ok) return
      const end = replayEnd(r.output)
      // R27: idle stretches fast-forward; the clock stays continuous and stops short of every event.
      const clockMin = advanceReplayClock(r.output, r.clockMin, dtMs, r.speed)
      set({ replay: { ...r, clockMin, playing: clockMin < end } })
    },

    step: () => {
      const r = get().replay
      if (!r.output?.ok) return
      set({ replay: { ...r, playing: false, clockMin: r.clockMin < 0 ? 0 : nextEventTime(r.output, r.clockMin) } })
    },

    reset: () => set({ replay: { ...get().replay, clockMin: CLOCK_READY, playing: false } }),
    setSpeed: (speed) => set({ replay: { ...get().replay, speed } }),
    toggleCompare: () => set({ compareOpen: !get().compareOpen }),
    togglePalette: () => { const open = !get().paletteOpen; set({ paletteOpen: open, palettePref: open }) },

    undo: () => {
      const { history, playbook } = get()
      const prev = history.past.at(-1)
      if (!prev) return
      restore(prev, { past: history.past.slice(0, -1), future: [playbook, ...history.future].slice(0, HISTORY_MAX) })
    },
    undoIf: (after) => {
      if (get().playbook !== after || get().history.past.length === 0) return false
      get().undo()
      return true
    },
    redo: () => {
      const { history, playbook } = get()
      const next = history.future[0]
      if (!next) return
      restore(next, { past: [...history.past, playbook].slice(-HISTORY_MAX), future: history.future.slice(1) })
    },
  }
})

/* ---------- persistence: debounced autosave of the playbook, immediate save of prefs ---------- */

let saveTimer: ReturnType<typeof setTimeout> | undefined

/** Write a pending autosave now (page hide / unload), so a quick reload never loses the last edit. */
export function flushAutosave(): void {
  if (saveTimer === undefined) return
  clearTimeout(saveTimer)
  saveTimer = undefined
  saveAutosave(useAppStore.getState().playbook)
}

useAppStore.subscribe((s, prev) => {
  if (s.playbook !== prev.playbook) {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = undefined
      saveAutosave(useAppStore.getState().playbook)
    }, AUTOSAVE_DEBOUNCE_MS)
  }
  // M5: the saved palette state is the person's choice, never the automatic collapse during a replay.
  if (s.scenarioId !== prev.scenarioId || s.palettePref !== prev.palettePref) {
    savePrefs({ scenarioId: s.scenarioId, paletteOpen: s.palettePref })
  }
})
