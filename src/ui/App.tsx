import { useCallback, useEffect } from 'react'
import { ReactFlowProvider, useReactFlow } from '@xyflow/react'
import { LayoutPreview } from '@/ui/LayoutPreview'
import { TokensPreview } from '@/ui/TokensPreview'
import { flushAutosave, useAppStore } from '@/state/store'
import { TopBar } from '@/ui/TopBar'
import { Palette } from '@/ui/Palette'
import { Canvas } from '@/ui/Canvas'
import { Inspector } from '@/ui/Inspector'
import type { NodeKind } from '@/domain/types'
import { GRID, NODE_H, NODE_W } from '@/ui/vocab'
import { freeSpot } from '@/ui/flowGraph'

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

/**
 * The inspector bound to the store: the selected node, edited through updateNode. Task 12 adds the replay
 * (`output={replay.output}` plus the case clock from the player) once the clock-driven playback exists;
 * until then the inspector shows the config and the "run a replay" hint.
 */
function EditorInspector() {
  const playbook = useAppStore((s) => s.playbook)
  const caseFile = useAppStore((s) => s.caseFile)
  const selectedNodeId = useAppStore((s) => s.selectedNodeId)
  const updateNode = useAppStore((s) => s.updateNode)
  return <Inspector playbook={playbook} caseFile={caseFile} selectedNodeId={selectedNodeId} onUpdate={updateNode} />
}

function Editor() {
  useUndoKeys()
  useFlushOnHide()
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
      <div className="flex min-h-0 flex-1">
        <Palette open={paletteOpen} onToggle={togglePalette} onAdd={addAtCentre} />
        <main className="min-w-0 flex-1">
          <Canvas />
        </main>
        <EditorInspector />
      </div>
    </div>
  )
}

export function App() {
  if (params.has('tokens')) return <TokensPreview />
  if (params.has('layout')) return <LayoutPreview />
  return (
    <ReactFlowProvider>
      <Editor />
    </ReactFlowProvider>
  )
}
