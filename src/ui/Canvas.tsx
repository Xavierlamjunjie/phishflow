// The playbook canvas (React Flow v12). The zustand store owns the playbook; this component keeps React
// Flow's per-node internals (measured size, drag state) locally and commits edits to the store: a move on
// drag end, connects, deletes and drops from the palette.
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import {
  Background, BackgroundVariant, ControlButton, Controls, MiniMap, ReactFlow, applyNodeChanges, useConnection,
  useReactFlow, useStore, type Connection, type EdgeChange, type IsValidConnection, type Node, type NodeChange,
  type OnDelete, type Viewport,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Maximize } from 'lucide-react'
import { findEntry } from '@/domain/graph'
import type { Playbook } from '@/domain/types'
import { useAppStore } from '@/state/store'
import { edgeTypes, type PlaybookFlowEdge } from '@/ui/FlowEdge'
import { nodeTypes, lineFor, type NodeLook, type PlaybookFlowNode } from '@/ui/PlaybookNodeView'
import { DND_KIND } from '@/ui/Palette'
import { buildEditorGraph, graphBounds, isVerdict } from '@/ui/flowGraph'
import { GRID, NODE_H, NODE_W, isNodeKind } from '@/ui/vocab'

/** R21: zoom never goes below 1, so 11px stays 11px; navigate by panning. */
export const MIN_ZOOM = 1
export const MAX_ZOOM = 1.5
export const MINIMAP_W = 120
const MINIMAP_H = 72
const MARGIN = 24
/** Room the minimap needs beside the graph: its width plus 16px on both sides. */
const MINIMAP_ROOM = MINIMAP_W + 32

/* ---------- shared chrome: background dots, controls, minimap (also used by the ?layout preview) ---------- */

export function CanvasChrome({ showMinimap, lookOf, onFitView }: {
  showMinimap: boolean
  /** Minimap rectangles take the node's state line colour, so the minimap reads like a coverage matrix. */
  lookOf: (node: Node) => NodeLook
  /** Replaces React Flow's shrink-to-fit with our own home view (R21). Omitted: the default fit view. */
  onFitView?: () => void
}) {
  return (
    <>
      <Background variant={BackgroundVariant.Dots} gap={GRID} size={1.25} />
      <Controls orientation="horizontal" showInteractive={false} showFitView={!onFitView}>
        {onFitView && (
          <ControlButton onClick={onFitView} title="Fit view" aria-label="Fit view" className="react-flow__controls-fitview">
            <Maximize />
          </ControlButton>
        )}
      </Controls>
      {showMinimap && (
        <MiniMap pannable zoomable nodeBorderRadius={2} style={{ width: MINIMAP_W, height: MINIMAP_H }}
          nodeColor={(n) => getComputedStyle(document.documentElement).getPropertyValue(lineFor(lookOf(n)).slice(4, -1)).trim()}
          nodeStrokeColor="transparent" />
      )}
    </>
  )
}

/* ---------- home viewport (DESIGN.md viewport rule, R21) ---------- */

/**
 * Zoom 1. Per axis: when the graph fits it is centred (left-aligned with a 24px margin when centring would
 * crowd the minimap); when it does not fit, the view centres on the entry node instead of shrinking.
 */
export function homeViewport(p: Playbook, edges: PlaybookFlowEdge[], width: number, height: number): { viewport: Viewport; showMinimap: boolean } {
  const b = graphBounds(p, edges)
  if (!b) return { viewport: { x: width / 2, y: height / 2, zoom: 1 }, showMinimap: false }
  const entryId = findEntry(p)
  const entry = p.nodes.find((n) => n.id === entryId) ?? [...p.nodes].sort((a, c) => a.position.y - c.position.y || a.position.x - c.position.x)[0]
  const showMinimap = width >= b.w + MARGIN + MINIMAP_ROOM + 16
  let x: number
  if (b.w + 2 * MARGIN <= width) {
    const centred = Math.round((width - b.w) / 2)
    x = (showMinimap && centred < MINIMAP_ROOM ? MARGIN : centred) - b.x
  } else {
    x = Math.round(width / 2 - (entry.position.x + NODE_W / 2))
  }
  const y = b.h + 2 * 16 <= height
    ? Math.max(16, Math.round((height - b.h) / 2)) - b.y
    : Math.round(height / 2 - (entry.position.y + NODE_H / 2))
  return { viewport: { x, y, zoom: 1 }, showMinimap }
}

const snap = (v: number) => Math.round(v / GRID) * GRID

/* ---------- editor canvas ---------- */

export function Canvas() {
  const playbook = useAppStore((s) => s.playbook)
  const selectedNodeId = useAppStore((s) => s.selectedNodeId)
  const ai = useAppStore((s) => s.replay.ai?.triage ?? (s.aiMode === 'offline' ? s.caseFile.cachedAi : null))
  const { select, moveNodes, connect, removeNodes, removeEdges, addNode } = useAppStore.getState()
  const { screenToFlowPosition, setViewport } = useReactFlow<PlaybookFlowNode, PlaybookFlowEdge>()
  const width = useStore((s) => s.width)
  const height = useStore((s) => s.height)
  const connecting = useConnection((c) => c.inProgress)

  const graph = useMemo(() => buildEditorGraph({ playbook, ai }), [playbook, ai])

  // Local React Flow nodes: store-derived data plus React Flow's own internals (measured, dragging).
  const [nodes, setNodes] = useState<PlaybookFlowNode[]>(graph.nodes)
  useEffect(() => {
    setNodes((prev) => {
      const old = new Map(prev.map((n) => [n.id, n]))
      return graph.nodes.map((n) => ({ ...n, measured: old.get(n.id)?.measured, selected: n.id === selectedNodeId }))
    })
  }, [graph, selectedNodeId])

  const [selectedEdges, setSelectedEdges] = useState<ReadonlySet<string>>(new Set())
  const edges = useMemo(
    () => graph.edges.map((e) => (selectedEdges.has(e.id) ? { ...e, selected: true } : e)),
    [graph, selectedEdges],
  )

  const onNodesChange = useCallback((changes: NodeChange<PlaybookFlowNode>[]) => {
    // Removal and selection go through the store; everything else (dimensions, drag frames) stays local.
    setNodes((nds) => applyNodeChanges(changes.filter((c) => c.type !== 'remove' && c.type !== 'select'), nds))
    const sel = changes.filter((c) => c.type === 'select')
    const on = sel.find((c) => c.selected)
    if (on) select(on.id)
    else if (sel.some((c) => c.id === useAppStore.getState().selectedNodeId)) select(null)
    const moved: Record<string, { x: number; y: number }> = {}
    for (const c of changes) if (c.type === 'position' && c.position && c.dragging === false) moved[c.id] = c.position
    if (Object.keys(moved).length) moveNodes(moved)
  }, [select, moveNodes])

  const onEdgesChange = useCallback((changes: EdgeChange<PlaybookFlowEdge>[]) => {
    const sel = changes.filter((c) => c.type === 'select')
    if (!sel.length) return
    setSelectedEdges((prev) => {
      const next = new Set(prev)
      for (const c of sel) if (c.selected) next.add(c.id); else next.delete(c.id)
      return next
    })
  }, [])

  const onDelete: OnDelete<PlaybookFlowNode, PlaybookFlowEdge> = useCallback(({ nodes: ns, edges: es }) => {
    const gone = new Set(ns.map((n) => n.id))
    if (gone.size) removeNodes([...gone])
    const rest = es.filter((e) => !gone.has(e.source) && !gone.has(e.target)).map((e) => e.id)
    if (rest.length) removeEdges(rest)
    setSelectedEdges(new Set())
  }, [removeNodes, removeEdges])

  const isValidConnection: IsValidConnection<PlaybookFlowEdge> = useCallback((c) => {
    if (c.source === c.target) return false
    const branch = isVerdict(c.sourceHandle) ? c.sourceHandle : undefined
    return !useAppStore.getState().playbook.edges.some((e) => e.source === c.source && e.target === c.target && e.branch === branch)
  }, [])

  const onConnect = useCallback((c: Connection) => {
    connect(c.source, c.target, isVerdict(c.sourceHandle) ? c.sourceHandle : undefined)
  }, [connect])

  const onDragOver = useCallback((e: DragEvent) => {
    if (!e.dataTransfer.types.includes(DND_KIND)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }, [])

  const onDrop = useCallback((e: DragEvent) => {
    const kind = e.dataTransfer.getData(DND_KIND)
    if (!isNodeKind(kind)) return
    e.preventDefault()
    // The cursor lands on the node's phase band, centred.
    const p = screenToFlowPosition({ x: e.clientX, y: e.clientY })
    addNode(kind, { x: snap(p.x - NODE_W / 2), y: snap(p.y - 11) })
  }, [screenToFlowPosition, addNode])

  // Home view once the pane has a size; Fit view returns to it (R21: centre, never shrink below zoom 1).
  const home = useMemo(() => (width && height ? homeViewport(playbook, graph.edges, width, height) : null), [playbook, graph.edges, width, height])
  const placed = useRef(false)
  useEffect(() => {
    if (home && !placed.current) {
      placed.current = true
      void setViewport(home.viewport)
    }
  }, [home, setViewport])
  const fitView = useCallback(() => { if (home) void setViewport(home.viewport, { duration: 200 }) }, [home, setViewport])

  return (
    <div className={`h-full w-full ${connecting ? 'pf-connecting' : ''}`} data-testid="canvas" onDragOver={onDragOver} onDrop={onDrop}>
      <ReactFlow<PlaybookFlowNode, PlaybookFlowEdge>
        className="pf-editor"
        nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} colorMode="dark"
        onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onDelete={onDelete}
        onConnect={onConnect} isValidConnection={isValidConnection}
        onPaneClick={() => { select(null); setSelectedEdges(new Set()) }}
        deleteKeyCode={['Delete', 'Backspace']}
        snapToGrid snapGrid={[GRID, GRID]}
        defaultViewport={{ x: MARGIN, y: 16, zoom: 1 }} minZoom={MIN_ZOOM} maxZoom={MAX_ZOOM}
        panOnScroll zoomOnDoubleClick={false}
        connectionLineStyle={{ stroke: 'var(--pf-accent)', strokeWidth: 2 }}
        attributionPosition="top-right"
      >
        <CanvasChrome showMinimap={home?.showMinimap ?? false} lookOf={() => 'waiting'} onFitView={fitView} />
      </ReactFlow>
    </div>
  )
}
