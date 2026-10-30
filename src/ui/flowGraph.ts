// Playbook -> React Flow nodes and edges for the editor. Ports and routes are derived from node geometry,
// so the shipped 3x3 layout routes exactly like the ?layout preview (row edges, row-to-row wraps, the
// Suspicious detour) and a user's own layout still gets orthogonal edges.
import { Position } from '@xyflow/react'
import type { Playbook, PlaybookEdge, PlaybookNode, TriageResult, Verdict } from '@/domain/types'
import type { NodeLook, PlaybookFlowNode, Port } from '@/ui/PlaybookNodeView'
import { EDGE_STYLE, type EdgeLook, type FlowEdgeData, type PlaybookFlowEdge, type Pt, type Route } from '@/ui/FlowEdge'
import type { ReplayFacts } from '@/ui/replayFacts'
import { EDGE_RANK, edgeLooker, nodeReplayView } from '@/ui/replayView'
import { EDGE_DETOUR, HANDLE_Y, NODE_H, NODE_W, PORT_X, cap, nodeCodes, nodeSummary } from '@/ui/vocab'

const VERDICTS: readonly Verdict[] = ['malicious', 'suspicious', 'benign']
export const isVerdict = (v: unknown): v is Verdict => typeof v === 'string' && (VERDICTS as readonly string[]).includes(v)

type Wiring = { sourceHandle: string; targetHandle: string; route: Route; labelAt?: (pts: Pt[]) => Pt }

/** Absolute x of a bottom source port. */
function bottomPortX(src: PlaybookNode, handle: string) {
  if (handle === 'malicious') return src.position.x + PORT_X.malicious
  if (handle === 'benign') return src.position.x + PORT_X.benign
  return src.position.x + NODE_W / 2
}

function wire(e: PlaybookEdge, src: PlaybookNode, tgt: PlaybookNode): Wiring {
  const dx = tgt.position.x - src.position.x
  const dy = tgt.position.y - src.position.y
  const below = dy >= NODE_H
  const sameRow = Math.abs(dy) < NODE_H / 2
  if (src.kind === 'decision') {
    const b = e.branch ?? 'suspicious'
    if (b === 'suspicious') {
      // Quiet route outside the grid: right side, under the target row, in from below.
      return below ? { sourceHandle: b, targetHandle: 'tb', route: 'detour',
        labelAt: (pts) => [(pts[2][0] + pts[3][0]) / 2, pts[3][1]] }
        : { sourceHandle: b, targetHandle: 't', route: sameRow && dy === 0 && dx > 0 ? 'row' : 'auto' }
    }
    if (below) {
      // Chip on the gutter run, beside the turn, clear of both rows.
      const labelAt = (pts: Pt[]): Pt => pts.length > 2
        ? [pts[1][0] + (pts[2][0] < pts[1][0] ? -60 : 60), pts[1][1]]
        : [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2]
      return { sourceHandle: b, targetHandle: 'tt', route: 'wrap', labelAt }
    }
    return { sourceHandle: b, targetHandle: 't', route: 'auto' }
  }
  if (sameRow && dx > 0) return { sourceHandle: 's', targetHandle: 't', route: dy === 0 ? 'row' : 'auto' }
  if (below) return { sourceHandle: 'sb', targetHandle: 'tt', route: 'wrap' }
  return { sourceHandle: 's', targetHandle: 't', route: 'auto' }
}

export interface EditorGraphInput {
  playbook: Playbook
  /** AI triage shown on the AI node's summary line (resolved replay AI, or the offline cached result). */
  ai: TriageResult | null
  /** Clock-gated replay facts for this playbook. Omitted: the idle Ready look. */
  facts?: ReplayFacts | null
  /** Nodes named by a graph issue that stopped the replay. */
  flagged?: ReadonlySet<string>
  /** Token travel per edge in ms (700 / speed). 0: the token steps (reduced motion). */
  tokenMs?: number
}

/**
 * The editor graph. Without facts: every node in the pre-replay Ready look (`waiting`), every edge idle. With
 * facts: node looks, summaries and edge looks at the replay clock (shared replayView rules, as in ?layout).
 */
export function buildEditorGraph({ playbook, ai, facts, flagged, tokenMs = 0 }: EditorGraphInput): { nodes: PlaybookFlowNode[]; edges: PlaybookFlowEdge[] } {
  const byId = new Map(playbook.nodes.map((n) => [n.id, n]))
  const codes = nodeCodes(playbook.nodes)
  const look: NodeLook = 'waiting'
  const edgeLook: (e: PlaybookEdge) => EdgeLook = facts ? edgeLooker(facts) : () => 'idle'

  const edges: PlaybookFlowEdge[] = []
  /** Per target node: x offset of its top port, aligned with the incoming source port so the drop is straight. */
  const topPortX = new Map<string, number>()
  for (const e of playbook.edges) {
    const src = byId.get(e.source)
    const tgt = byId.get(e.target)
    if (!src || !tgt) continue
    const w = wire(e, src, tgt)
    if (w.targetHandle === 'tt' && !topPortX.has(tgt.id)) {
      const off = bottomPortX(src, w.sourceHandle) - tgt.position.x
      if (off >= 16 && off <= NODE_W - 16) topPortX.set(tgt.id, off)
    }
    const data: FlowEdgeData = { look: edgeLook(e), route: w.route }
    if (data.look === 'active') data.tokenMs = tokenMs
    if (w.labelAt) data.labelAt = w.labelAt
    if (src.kind === 'decision' && e.branch) Object.assign(data, { label: cap(e.branch), chip: 'branch' })
    if (src.kind === 'aiTriage' && tgt.kind === 'humanVerdict') Object.assign(data, { label: 'Advisory input', chip: 'note' })
    edges.push({ id: e.id, source: e.source, target: e.target, type: 'playbook', sourceHandle: w.sourceHandle, targetHandle: w.targetHandle, data })
  }

  // Quiet edges first, so the travelled path draws on top.
  edges.sort((a, b) => EDGE_RANK[a.data!.look] - EDGE_RANK[b.data!.look])

  /** A Decision port takes its branch edge's line colour (bone when taken), or the outline when unconnected. */
  const branchColor = (id: string, b: Verdict) => {
    const e = playbook.edges.find((x) => x.source === id && x.branch === b)
    return e ? EDGE_STYLE[edgeLook(e)].stroke : 'var(--pf-border-strong)'
  }

  const nodes: PlaybookFlowNode[] = playbook.nodes.map((n) => {
    const tt = topPortX.get(n.id)
    const targets: Port[] = [
      { id: 't', type: 'target', position: Position.Left, style: { top: HANDLE_Y } },
      { id: 'tt', type: 'target', position: Position.Top, style: tt !== undefined ? { left: tt } : undefined },
      { id: 'tb', type: 'target', position: Position.Bottom },
    ]
    const sources: Port[] = n.kind === 'decision'
      ? [
          { id: 'malicious', type: 'source', position: Position.Bottom, style: { left: PORT_X.malicious }, visible: true, color: branchColor(n.id, 'malicious') },
          { id: 'suspicious', type: 'source', position: Position.Right, style: { top: NODE_H / 2 }, visible: true, color: branchColor(n.id, 'suspicious') },
          { id: 'benign', type: 'source', position: Position.Bottom, style: { left: PORT_X.benign }, visible: true, color: branchColor(n.id, 'benign') },
        ]
      : [
          { id: 's', type: 'source', position: Position.Right, style: { top: HANDLE_Y } },
          { id: 'sb', type: 'source', position: Position.Bottom },
        ]
    return {
      id: n.id, type: 'playbook', position: { x: n.position.x, y: n.position.y },
      data: {
        pnode: n, ports: [...targets, ...sources], code: codes[n.id],
        ...(facts && facts.result.nodeResults[n.id] ? nodeReplayView(playbook, facts, ai, n) : { look, summary: nodeSummary(n, { done: false, ai }) }),
        ...(flagged?.has(n.id) ? { flagged: true } : {}),
      },
    }
  })
  return { nodes, edges }
}

/**
 * The free grid spot nearest to `want` (top-left of a new node) that keeps one grid step of clearance from
 * every existing node, searched outwards on the snap grid. Falls back to `want` if the area is full.
 */
export function freeSpot(nodes: PlaybookNode[], want: { x: number; y: number }, grid = 16): { x: number; y: number } {
  const sx = Math.round(want.x / grid) * grid
  const sy = Math.round(want.y / grid) * grid
  const clear = (x: number, y: number) => nodes.every((n) =>
    Math.abs(n.position.x - x) >= NODE_W + grid || Math.abs(n.position.y - y) >= NODE_H + grid)
  const R = 48
  const cands: Array<[number, number, number]> = []
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) cands.push([i, j, i * i + j * j])
  cands.sort((a, b) => a[2] - b[2])
  for (const [i, j] of cands) {
    const x = sx + i * grid, y = sy + j * grid
    if (clear(x, y)) return { x, y }
  }
  return { x: sx, y: sy }
}

/** Bounding box of the drawn graph, including the detour run and its chip below the bottom row. */
export function graphBounds(playbook: Playbook, edges: PlaybookFlowEdge[]) {
  if (playbook.nodes.length === 0) return null
  const xs = playbook.nodes.map((n) => n.position.x)
  const ys = playbook.nodes.map((n) => n.position.y)
  const detour = edges.some((e) => e.data?.route === 'detour')
  const minX = Math.min(...xs), minY = Math.min(...ys)
  const maxX = Math.max(...xs) + NODE_W + (detour ? EDGE_DETOUR : 0)
  const maxY = Math.max(...ys) + NODE_H + (detour ? 30 : 0)
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}
