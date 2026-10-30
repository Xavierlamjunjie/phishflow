import { create, type StoreApi, type UseBoundStore } from 'zustand'
import { NODE_TYPES } from '../domain/nodeTypes'
import { simulate, type ReplayOutput } from '../domain/replay'
import { resolveTriage, type AiMode, type ResolvedTriage } from '../ai/provider'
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
export interface ReplayState {
  output: ReplayOutput | null; ai: ResolvedTriage | null; playhead: number; playing: boolean; speed: 1 | 2 | 4
}

export interface AppState {
  playbook: Playbook; selectedNodeId: string | null; caseFile: CaseFile; scenarioId: string;
  aiMode: AiMode; bridge: { up: boolean; detail: string };
  replay: ReplayState;
  compareOpen: boolean;
  /** Snapshot history of `playbook` for undo/redo (max HISTORY_MAX entries each way). */
  history: { past: Playbook[]; future: Playbook[] };
  /** Step palette: 232px expanded or the 40px icon rail. */
  paletteOpen: boolean;

  setPlaybook(p: Playbook): void; addNode(kind: NodeKind, position: XY): void;
  updateNode(id: string, patch: Partial<Omit<PlaybookNode, 'id' | 'kind'>>): void; removeNodes(ids: string[]): void;
  connect(source: string, target: string, branch?: Verdict): void; removeEdges(ids: string[]): void;
  /** Move several nodes as one undoable edit (a drag of a selection). */
  moveNodes(positions: Record<string, XY>): void;
  renamePlaybook(name: string): void;
  select(id: string | null): void; setScenario(id: string): void; setAiMode(m: AiMode): void;
  runReplay(): Promise<void>; step(): void; reset(): void; setSpeed(s: 1 | 2 | 4): void; toggleCompare(): void;
  togglePalette(): void;
  undo(): void; redo(): void;
}

const IDLE_REPLAY: ReplayState = { output: null, ai: null, playhead: 0, playing: false, speed: 1 }

function uniqueId(prefix: string, taken: Set<string>): string {
  let i = 1
  while (taken.has(`${prefix}-${i}`)) i++
  return `${prefix}-${i}`
}

export const useAppStore: UseBoundStore<StoreApi<AppState>> = create<AppState>()((set, get) => {
  const prefs = loadPrefs(CASE_FILE)

  /**
   * Apply an edit to the playbook: snapshot the current one for undo, drop the redo stack, and clear the
   * replay output so stale results never show on an edited graph. A null or unchanged result is a no-op.
   */
  const edit = (fn: (p: Playbook) => Playbook | null) => {
    const s = get()
    const next = fn(s.playbook)
    if (!next || next === s.playbook) return
    set({
      playbook: next,
      history: { past: [...s.history.past, s.playbook].slice(-HISTORY_MAX), future: [] },
      replay: { ...s.replay, output: null, playhead: 0, playing: false },
    })
  }

  /** Swap in a playbook from the undo/redo stacks, keeping the selection only if its node survives. */
  const restore = (p: Playbook, history: AppState['history']) => {
    const s = get()
    const keep = s.selectedNodeId !== null && p.nodes.some((n) => n.id === s.selectedNodeId)
    set({ playbook: p, history, selectedNodeId: keep ? s.selectedNodeId : null,
      replay: { ...s.replay, output: null, playhead: 0, playing: false } })
  }

  return {
    playbook: loadAutosave() ?? IMPROVED_PLAYBOOK,
    selectedNodeId: null,
    caseFile: CASE_FILE,
    scenarioId: prefs.scenarioId,
    aiMode: 'offline',
    bridge: { up: false, detail: 'Not checked' },
    replay: IDLE_REPLAY,
    compareOpen: false,
    history: { past: [], future: [] },
    paletteOpen: prefs.paletteOpen,

    setPlaybook: (p) => {
      edit(() => p)
      const s = get()
      if (s.selectedNodeId !== null && !s.playbook.nodes.some((n) => n.id === s.selectedNodeId)) set({ selectedNodeId: null })
    },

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
      if (id) set({ selectedNodeId: id })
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

    removeNodes: (ids) => {
      const gone = new Set(ids)
      edit((p) => {
        if (!p.nodes.some((n) => gone.has(n.id))) return null
        return { ...p, nodes: p.nodes.filter((n) => !gone.has(n.id)),
          edges: p.edges.filter((e) => !gone.has(e.source) && !gone.has(e.target)) }
      })
      const sel = get().selectedNodeId
      if (sel !== null && gone.has(sel)) set({ selectedNodeId: null })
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
      if (id !== null && !get().playbook.nodes.some((n) => n.id === id)) return
      if (get().selectedNodeId !== id) set({ selectedNodeId: id })
    },

    setScenario: (id) => {
      const s = get()
      if (id === s.scenarioId || !s.caseFile.scenarios.some((x) => x.id === id)) return
      set({ scenarioId: id, replay: { ...s.replay, output: null, playhead: 0, playing: false } })
    },

    setAiMode: (m) => {
      const s = get()
      if (m === s.aiMode) return
      set({ aiMode: m, replay: { ...s.replay, output: null, ai: null, playhead: 0, playing: false } })
    },

    runReplay: async () => {
      const { playbook, caseFile, scenarioId, aiMode } = get()
      const ai = await resolveTriage(caseFile, aiMode)
      const now = get()
      // The graph, scenario or AI mode changed while the AI resolved: this result would be stale.
      if (now.playbook !== playbook || now.scenarioId !== scenarioId || now.aiMode !== aiMode) return
      const output = simulate(playbook, caseFile, scenarioId, ai.triage)
      set({ replay: { ...now.replay, output, ai, playhead: 0, playing: output.ok } })
    },

    step: () => {
      const r = get().replay
      if (!r.output?.ok) return
      set({ replay: { ...r, playing: false, playhead: Math.min(r.playhead + 1, r.output.events.length) } })
    },

    reset: () => set({ replay: { ...get().replay, output: null, playhead: 0, playing: false } }),
    setSpeed: (speed) => set({ replay: { ...get().replay, speed } }),
    toggleCompare: () => set({ compareOpen: !get().compareOpen }),
    togglePalette: () => set({ paletteOpen: !get().paletteOpen }),

    undo: () => {
      const { history, playbook } = get()
      const prev = history.past.at(-1)
      if (!prev) return
      restore(prev, { past: history.past.slice(0, -1), future: [playbook, ...history.future].slice(0, HISTORY_MAX) })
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
  if (s.scenarioId !== prev.scenarioId || s.paletteOpen !== prev.paletteOpen) {
    savePrefs({ scenarioId: s.scenarioId, paletteOpen: s.paletteOpen })
  }
})
