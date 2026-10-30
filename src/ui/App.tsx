import { useCallback, useEffect, useMemo, useState } from 'react'
import { ReactFlowProvider, useReactFlow } from '@xyflow/react'
import { toast } from 'sonner'
import { Toaster } from '@/ui/components/ui/sonner'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { useBridgePolling } from '@/ui/useBridge'
import { LayoutPreview } from '@/ui/LayoutPreview'
import { TokensPreview } from '@/ui/TokensPreview'
import { flushAutosave, useAppStore } from '@/state/store'
import { TopBar } from '@/ui/TopBar'
import { Palette } from '@/ui/Palette'
import { Canvas } from '@/ui/Canvas'
import { Inspector } from '@/ui/Inspector'
import type { NodeKind } from '@/domain/types'
import { GRID, NODE_H, NODE_W, nodeCodes } from '@/ui/vocab'
import { freeSpot } from '@/ui/flowGraph'
import { AttackStrip } from '@/ui/AttackStrip'
import { OutcomeBanner } from '@/ui/OutcomeBanner'
import { Timeline, timelineRows } from '@/ui/Timeline'
import { ComparePanel } from '@/ui/ComparePanel'
import { scheduleFacts } from '@/ui/replayFacts'
import { issueText } from '@/ui/replayView'
import { useReplayView, useShownAi } from '@/ui/useReplay'

// TEMPORARY: `?tokens` shows the design-token preview and `?layout` the static dashboard layout (Task 9).
// Kept as the visual reference for Tasks 10-12 (controller ruling R20); Task 14 removes both.
const params = new URLSearchParams(window.location.search)

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || t.closest('input, textarea, select, [role="combobox"]') !== null)

/** Ctrl+Z undo, Ctrl+Shift+Z (or Ctrl+Y) redo, except while typing in a field. */
function useUndoKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || isTyping(e.target)) return
      const k = e.key.toLowerCase()
      if (k === 'z') {
        e.preventDefault()
        if (e.shiftKey) useAppStore.getState().redo()
        else useAppStore.getState().undo()
      } else if (k === 'y') {
        e.preventDefault()
        useAppStore.getState().redo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

/** Write a pending (debounced) autosave before the page goes away. */
function useFlushOnHide() {
  useEffect(() => {
    const onHide = () => flushAutosave()
    window.addEventListener('pagehide', onHide)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('pagehide', onHide)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [])
}

/** Drive the playing case clock from animation frames (CLOCK_RATE_MIN_PER_S case minutes per second at 1x). */
function useReplayDriver() {
  const playing = useAppStore((s) => s.replay.playing)
  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    const frame = (now: number) => {
      // Cap a frame at 250ms, so a background tab coming back doesn't leap the clock to the end.
      useAppStore.getState().tick(Math.min(250, now - last))
      last = now
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [playing])
}

/** A replay that cannot run says why in a toast, naming steps by their labels (the canvas highlights them). */
function useIssueToasts() {
  const output = useAppStore((s) => s.replay.output)
  useEffect(() => {
    if (!output) return
    const p = useAppStore.getState().playbook
    if (!output.ok) {
      toast.error("The replay can't run", {
        id: 'replay-issues', duration: 10_000,
        description: output.issues.map((i) => issueText(i, p)).join(' '),
      })
    } else if (output.warnings.length) {
      toast.warning('Replay ran with a warning', { id: 'replay-issues', description: output.warnings.map((i) => issueText(i, p)).join(' ') })
    }
  }, [output])
}

/** I7: a replay that failed with an error says so in a toast (the store never lets runReplay reject). */
function useReplayErrorToasts() {
  const error = useAppStore((s) => s.replayError)
  useEffect(() => {
    if (!error) return
    toast.error("The replay stopped with an error", { id: 'replay-error', duration: 10_000, description: error.message })
  }, [error])
}

/** The inspector bound to the store: the selected node, edited through updateNode, gated by the replay clock. */
function EditorInspector() {
  const playbook = useAppStore((s) => s.playbook)
  const caseFile = useAppStore((s) => s.caseFile)
  const selectedNodeId = useAppStore((s) => s.selectedNodeId)
  const updateNode = useAppStore((s) => s.updateNode)
  const scenarioId = useAppStore((s) => s.scenarioId)
  const { output, result, clock, run } = useReplayView()
  // A result goes in with its clock (never without: that would reveal every result at T+0); a failed replay
  // shows its issues; no replay shows the config and the "run a replay" hint.
  const replay = result ? { output: result, clock, complete: run === 'complete', scenarioId } : output && !output.ok ? { output } : {}
  return <Inspector playbook={playbook} caseFile={caseFile} selectedNodeId={selectedNodeId} onUpdate={updateNode} {...replay} />
}

/** The attack-chain strip at the replay clock; before a replay, the scenario's schedule. */
function EditorStrip() {
  const scenarioId = useAppStore((s) => s.scenarioId)
  const { result, facts, clock, run, caseFile, playbook } = useReplayView()
  const schedule = useMemo(() => scheduleFacts(caseFile, scenarioId), [caseFile, scenarioId])
  return (
    <AttackStrip caseFile={caseFile} scenarioId={scenarioId} facts={facts ?? schedule} run={facts ? run : 'ready'} clock={clock}
      outcome={result && facts && run === 'complete' ? <OutcomeBanner result={result} facts={facts} playbook={playbook} /> : undefined} />
  )
}

function EditorTimeline() {
  const [open, setOpen] = useState(true)
  const selectedNodeId = useAppStore((s) => s.selectedNodeId)
  const select = useAppStore((s) => s.select)
  const ai = useShownAi()
  const { facts, clock, run, playbook } = useReplayView()
  const codes = useMemo(() => nodeCodes(playbook.nodes), [playbook.nodes])
  const rows = useMemo(() => (facts ? timelineRows(playbook, facts, ai, codes) : []), [facts, playbook, ai, codes])
  const runningNode = facts && run !== 'complete' ? playbook.nodes.find((n) => facts.nodeLook(n.id) === 'running') : undefined
  const running = runningNode && facts
    ? { label: runningNode.label, until: facts.result.nodeResults[runningNode.id].endMin!, code: codes[runningNode.id] }
    : undefined
  return (
    <Timeline rows={rows} running={running} clock={clock} run={facts ? run : 'ready'} selectedNodeId={selectedNodeId}
      onSelect={select} open={open} onToggle={() => setOpen((v) => !v)} scroll
      empty="No replay yet. Press Replay to race the defence against the attack on the case clock." />
  )
}

function Editor() {
  useUndoKeys()
  useFlushOnHide()
  useReplayDriver()
  useIssueToasts()
  useReplayErrorToasts()
  useBridgePolling()
  const compareOpen = useAppStore((s) => s.compareOpen)
  const paletteOpen = useAppStore((s) => s.paletteOpen)
  const togglePalette = useAppStore((s) => s.togglePalette)
  const { screenToFlowPosition } = useReactFlow()

  // Click-to-add (keyboard path for the palette): drop the step at the centre of the visible canvas,
  // or the nearest free grid spot to it.
  const addAtCentre = useCallback((kind: NodeKind) => {
    const pane = document.querySelector('[data-testid="canvas"]')?.getBoundingClientRect()
    if (!pane) return
    const c = screenToFlowPosition({ x: pane.left + pane.width / 2, y: pane.top + pane.height / 2 })
    const at = freeSpot(useAppStore.getState().playbook.nodes, { x: c.x - NODE_W / 2, y: c.y - NODE_H / 2 }, GRID)
    useAppStore.getState().addNode(kind, at)
  }, [screenToFlowPosition])

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-shell text-ink">
      <TopBar />
      <EditorStrip />
      <div className="flex min-h-0 flex-1">
        <Palette open={paletteOpen} onToggle={togglePalette} onAdd={addAtCentre} />
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <Canvas />
          </div>
          <EditorTimeline />
        </main>
        {compareOpen ? <ComparePanel /> : <EditorInspector />}
      </div>
      <Toaster theme="dark" position="bottom-right" offset={{ bottom: 16, right: 336 }} />
    </div>
  )
}

export function App() {
  if (params.has('tokens')) return <TokensPreview />
  if (params.has('layout')) return <LayoutPreview />
  return (
    <ReactFlowProvider>
      <TooltipProvider delayDuration={300}>
        <Editor />
      </TooltipProvider>
    </ReactFlowProvider>
  )
}
