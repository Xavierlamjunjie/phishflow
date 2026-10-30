// The editor's view of the replay, read from the store: the result for the playbook on screen, the whole-minute
// case clock, the run state and clock-gated facts. Every panel (canvas, strip, timeline, inspector) gates what it
// shows through these facts, so a future result never shows early.
import { useEffect, useMemo, useState } from 'react'
import type { ReplayResult } from '@/domain/replay'
import type { TriageResult } from '@/domain/types'
import { runStateOf, useAppStore } from '@/state/store'
import { replayFacts } from '@/ui/replayFacts'

export function useReplayView() {
  const output = useAppStore((s) => s.replay.output)
  // Whole minutes: panels re-render once per case minute, not once per animation frame.
  const clock = useAppStore((s) => Math.floor(s.replay.clockMin))
  const playbook = useAppStore((s) => s.playbook)
  const caseFile = useAppStore((s) => s.caseFile)
  const scenarioId = useAppStore((s) => s.scenarioId)
  // The run state from the unfloored clock (I4); a string, so it re-renders only when the state changes.
  const run = useAppStore((s) => runStateOf(s.replay))
  // Graph edits clear the result, so it always covers the playbook; the guard keeps a stray one from throwing.
  const result: ReplayResult | null = output?.ok && playbook.nodes.every((n) => output.nodeResults[n.id]) ? output : null
  const facts = useMemo(() => (result ? replayFacts(caseFile, result, clock, run === 'complete', scenarioId) : null), [caseFile, result, clock, run, scenarioId])
  return { output, result, facts, clock, run, playbook, caseFile }
}

/** The AI the replay used, or before a replay the one it will use offline (cached). Null: live, not asked yet. */
export function useShownAi(): TriageResult | null {
  const resolved = useAppStore((s) => s.replay.ai?.triage)
  const aiMode = useAppStore((s) => s.aiMode)
  const cached = useAppStore((s) => s.caseFile.cachedAi)
  return useMemo(() => resolved ?? (aiMode === 'offline' && cached ? { ...cached, provider: 'cached' as const } : null), [resolved, aiMode, cached])
}

const REDUCED = '(prefers-reduced-motion: reduce)'

/** prefers-reduced-motion, live: the token steps instead of gliding and the canvas pans without animation. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof matchMedia === 'function' && matchMedia(REDUCED).matches)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const m = matchMedia(REDUCED)
    const on = () => setReduced(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return reduced
}
