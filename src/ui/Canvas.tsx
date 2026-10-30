// The playbook canvas (React Flow v12). The zustand store owns the playbook; this component keeps React
// Flow's per-node internals (measured size, drag state) locally and commits edits to the store: a move on
// drag end, connects, deletes and drops from the palette. During a replay the nodes and edges take their
// clock-gated looks (shared replayView rules), the active edge carries the token, and the view follows the token
// at zoom 1 by panning (R21: never by shrinking).
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import {
  Background, BackgroundVariant, ControlButton, Controls, MiniMap, ReactFlow, applyNodeChanges, useConnection,
  useReactFlow, useStore, type Connection, type EdgeChange, type IsValidConnection, type Node, type NodeChange,
  type Viewport,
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
import { useReducedMotion, useReplayView, useShownAi } from '@/ui/useReplay'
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

/** Ctrl (Cmd on a Mac) or Shift adds a clicked node to the selection; Shift-drag on the pane draws a box. */
const MULTI_SELECT_KEYS = ['Control', 'Meta', 'Shift']

const isTypingTarget = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || t.closest('input, textarea, select, button, [role="combobox"], .nokey') !== null)

const snap = (v: number) => Math.round(v / GRID) * GRID

/** Token travel per edge at 1x (DESIGN.md, --pf-dur-token). */
export const TOKEN_MS = 700
/** How close to the pane's edge the followed node may come before the view pans. */
const FOLLOW_MARGIN = 24

/**
 * The smallest pan that brings a node box fully into a pane (with a margin), or null when it is already in view.
 * When the box is larger than the pane on an axis, its top-left corner wins.
 */
export function panToShow(vp: Viewport, box: { x: number; y: number; w: number; h: number }, width: number, height: number): Viewport | null {
  const axis = (pos: number, size: number, offset: number, extent: number) => {
    const a = pos * vp.zoom + offset, b = (pos + size) * vp.zoom + offset
    if (a >= FOLLOW_MARGIN && b <= extent - FOLLOW_MARGIN) return offset
    if (b - a > extent - 2 * FOLLOW_MARGIN || a < FOLLOW_MARGIN) return offset + (FOLLOW_MARGIN - a)
    return offset - (b - (extent - FOLLOW_MARGIN))
  }
  const x = axis(box.x, box.w, vp.x, width)
  const y = axis(box.y, box.h, vp.y, height)
  return x === vp.x && y === vp.y ? null : { x: Math.round(x), y: Math.round(y), zoom: vp.zoom }
}

/* ---------- editor canvas ---------- */

export function Canvas() {
  const playbook = useAppStore((s) => s.playbook)
  const selectedNodeIds = useAppStore((s) => s.selectedNodeIds)
  const ai = useShownAi()
  const { output, facts, run } = useReplayView()
  const speed = useAppStore((s) => s.replay.speed)
  const reduced = useReducedMotion()
  const { select, applySelection, moveNodes, connect, removeElements, addNode } = useAppStore.getState()
  const { screenToFlowPosition, setViewport, getViewport } = useReactFlow<PlaybookFlowNode, PlaybookFlowEdge>()
  const width = useStore((s) => s.width)
  const height = useStore((s) => s.height)
  const connecting = useConnection((c) => c.inProgress)

  // A replay that could not run highlights the steps its issues name.
  const flagged = useMemo(() => new Set(output && !output.ok ? output.issues.flatMap((i) => i.nodeIds) : []), [output])
  // Reduced motion: no gliding token, it steps node to node with the clock.
  const tokenMs = reduced ? 0 : Math.round(TOKEN_MS / speed)
  const graph = useMemo(() => buildEditorGraph({ playbook, ai, facts, flagged, tokenMs }), [playbook, ai, facts, flagged, tokenMs])

  // Local React Flow nodes: store-derived data plus React Flow's own internals (measured, dragging).
  const [nodes, setNodes] = useState<PlaybookFlowNode[]>(graph.nodes)
  useEffect(() => {
    const chosen = new Set(selectedNodeIds)
    setNodes((prev) => {
      const old = new Map(prev.map((n) => [n.id, n]))
      return graph.nodes.map((n) => ({ ...n, measured: old.get(n.id)?.measured, selected: chosen.has(n.id) }))
    })
  }, [graph, selectedNodeIds])

  const [selectedEdges, setSelectedEdges] = useState<ReadonlySet<string>>(new Set())
  const edges = useMemo(
    () => graph.edges.map((e) => (selectedEdges.has(e.id) ? { ...e, selected: true } : e)),
    [graph, selectedEdges],
  )

  const onNodesChange = useCallback((changes: NodeChange<PlaybookFlowNode>[]) => {
    // Removal and selection go through the store; everything else (dimensions, drag frames) stays local.
    setNodes((nds) => applyNodeChanges(changes.filter((c) => c.type !== 'remove' && c.type !== 'select'), nds))
    // Click, Ctrl/Shift-click and Shift-box-select all arrive as select changes; the store keeps the set.
    const sel = changes.flatMap((c) => (c.type === 'select' ? [{ id: c.id, selected: c.selected }] : []))
    if (sel.length) applySelection(sel)
    const moved: Record<string, { x: number; y: number }> = {}
    for (const c of changes) if (c.type === 'position' && c.position && c.dragging === false) moved[c.id] = c.position
    if (Object.keys(moved).length) moveNodes(moved)
  }, [applySelection, moveNodes])

  const onEdgesChange = useCallback((changes: EdgeChange<PlaybookFlowEdge>[]) => {
    const sel = changes.filter((c) => c.type === 'select')
    if (!sel.length) return
    setSelectedEdges((prev) => {
      const next = new Set(prev)
      for (const c of sel) if (c.selected) next.add(c.id); else next.delete(c.id)
      return next
    })
  }, [])

  /**
   * Delete / Backspace remove every selected node, their edges and the selected edges as one undoable edit.
   * Only while focus is on the canvas (a node, an edge or the pane), never from a field or a toolbar button.
   */
  const onKeyDown = useCallback((e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Delete' && e.key !== 'Backspace') return
    if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return
    const nodeIds = useAppStore.getState().selectedNodeIds
    if (nodeIds.length === 0 && selectedEdges.size === 0) return
    e.preventDefault()
    removeElements(nodeIds, [...selectedEdges])
    setSelectedEdges(new Set())
  }, [removeElements, selectedEdges])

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
  // Placed once per playbook: on start, and when another playbook replaces it (Compare's "Open on canvas").
  // A loaded file is placed too, even one with the same id.
  const loadSeq = useAppStore((s) => s.loadSeq)
  const placed = useRef<string | null>(null)
  useEffect(() => {
    const key = `${playbook.id}#${loadSeq}`
    if (home && placed.current !== key) {
      placed.current = key
      void setViewport(home.viewport)
    }
  }, [home, playbook.id, loadSeq, setViewport])

  // Follow the token: when a new node starts running, pan (never zoom) just enough to keep it in view.
  const active = facts && run !== 'ready' ? playbook.nodes.find((n) => facts.nodeLook(n.id) === 'running')?.id ?? null : null
  useEffect(() => {
    if (!active || !width || !height) return
    const n = useAppStore.getState().playbook.nodes.find((x) => x.id === active)
    if (!n) return
    const to = panToShow(getViewport(), { x: n.position.x, y: n.position.y, w: NODE_W, h: NODE_H }, width, height)
    if (to) void setViewport(to, { duration: reduced ? 0 : Math.round(300 / speed) })
  }, [active, width, height, getViewport, setViewport, reduced, speed])
  const fitView = useCallback(() => { if (home) void setViewport(home.viewport, { duration: 200 }) }, [home, setViewport])

  return (
    // tabIndex -1: a click on the pane focuses the canvas, so Delete acts on the selection only from here (M1).
    <div className={`h-full w-full outline-none ${connecting ? 'pf-connecting' : ''}`} data-testid="canvas" tabIndex={-1}
      onDragOver={onDragOver} onDrop={onDrop} onKeyDown={onKeyDown}>
      <ReactFlow<PlaybookFlowNode, PlaybookFlowEdge>
        className="pf-editor"
        nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} colorMode="dark"
        onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
        onConnect={onConnect} isValidConnection={isValidConnection}
        onPaneClick={() => { select(null); setSelectedEdges(new Set()) }}
        // React Flow's own delete key listens on the whole document; ours is scoped to the canvas (onKeyDown).
        deleteKeyCode={null} multiSelectionKeyCode={MULTI_SELECT_KEYS} selectionKeyCode="Shift"
        snapToGrid snapGrid={[GRID, GRID]}
        defaultViewport={{ x: MARGIN, y: 16, zoom: 1 }} minZoom={MIN_ZOOM} maxZoom={MAX_ZOOM}
        panOnScroll zoomOnDoubleClick={false}
        connectionLineStyle={{ stroke: 'var(--pf-accent)', strokeWidth: 2 }}
        attributionPosition="top-right"
      >
        <CanvasChrome showMinimap={home?.showMinimap ?? false} lookOf={(n) => (facts?.result.nodeResults[n.id] ? facts.nodeLook(n.id) : 'waiting')} onFitView={fitView} />
      </ReactFlow>
    </div>
  )
}
