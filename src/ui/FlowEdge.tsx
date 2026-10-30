// Replay edges (DESIGN.md): orthogonal routes with 8px corners and an 8px arrowhead in the line colour.
// Shared by the editor canvas and the ?layout preview.
import { useLayoutEffect, useRef } from 'react'
import { BaseEdge, EdgeLabelRenderer, Position, getSmoothStepPath, type Edge, type EdgeProps } from '@xyflow/react'
import { Info } from 'lucide-react'
import { EDGE_DETOUR } from '@/ui/vocab'

export type EdgeLook = 'idle' | 'traversed' | 'active' | 'taken' | 'not-taken'
/**
 * row: straight between side handles. wrap: bottom -> gutter -> top of the next row.
 * detour: out of the right side, under the target row, in from below. auto: React Flow smoothstep routing.
 */
export type Route = 'row' | 'wrap' | 'detour' | 'auto'
export type Pt = [number, number]
export type FlowEdgeData = {
  look: EdgeLook; route: Route; label?: string; labelAt?: (pts: Pt[]) => Pt; chip?: 'branch' | 'note'
  /**
   * Active edge in the editor replay: the token glides from the source to the edge's midpoint in this many ms
   * (700 ms at 1x, divided by the speed). 0 or omitted: the token sits at the midpoint (reduced motion, preview).
   */
  tokenMs?: number
}
export type PlaybookFlowEdge = Edge<FlowEdgeData, 'playbook'>

export const EDGE_STYLE: Record<EdgeLook, { stroke: string; width: number; dash?: string }> = {
  idle: { stroke: 'var(--pf-edge-idle)', width: 1.5 },
  traversed: { stroke: 'var(--pf-edge-traversed)', width: 1.5 },
  active: { stroke: 'var(--pf-edge-active)', width: 2 },
  taken: { stroke: 'var(--pf-edge-taken)', width: 2 },
  'not-taken': { stroke: 'var(--pf-edge-not-reached)', width: 1.5, dash: '4 4' },
}

function arrow([x, y]: Pt, pos: Position, a = 8) {
  const h = a * 0.55
  switch (pos) {
    case Position.Left: return `${x},${y} ${x - a},${y - h} ${x - a},${y + h}`
    case Position.Right: return `${x},${y} ${x + a},${y - h} ${x + a},${y + h}`
    case Position.Top: return `${x},${y} ${x - h},${y - a} ${x + h},${y - a}`
    default: return `${x},${y} ${x - h},${y + a} ${x + h},${y + a}`
  }
}

/** Polyline with 8px rounded corners (the smoothstep look, with routes we control). */
function roundedPath(pts: Pt[], r = 8) {
  let d = `M${pts[0][0]},${pts[0][1]}`
  for (let i = 1; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], [x2, y2] = pts[i + 1]
    const r1 = Math.min(r, Math.hypot(x1 - x0, y1 - y0) / 2), r2 = Math.min(r, Math.hypot(x2 - x1, y2 - y1) / 2)
    d += ` L${x1 - Math.sign(x1 - x0) * r1},${y1 - Math.sign(y1 - y0) * r1} Q${x1},${y1} ${x1 + Math.sign(x2 - x1) * r2},${y1 + Math.sign(y2 - y1) * r2}`
  }
  const [lx, ly] = pts[pts.length - 1]
  return `${d} L${lx},${ly}`
}

/** Point halfway along a polyline. */
function midpoint(pts: Pt[]): Pt {
  const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]))
  let left = seg.reduce((a, b) => a + b, 0) / 2
  for (let i = 0; i < seg.length; i++) {
    if (left <= seg[i]) {
      const f = seg[i] ? left / seg[i] : 0
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f]
    }
    left -= seg[i]
  }
  return pts[pts.length - 1]
}

function routePoints(route: Exclude<Route, 'auto'>, s: Pt, tg: Pt): Pt[] {
  if (route === 'row') return [s, tg]
  if (route === 'wrap') {
    if (s[0] === tg[0]) return [s, tg]
    const midY = (s[1] + tg[1]) / 2
    return [s, [s[0], midY], [tg[0], midY], tg]
  }
  // detour: leave right, drop below the target row, come back under it and enter from below.
  const out = s[0] + EDGE_DETOUR, below = tg[1] + 20
  return [s, [out, s[1]], [out, below], [tg[0], below], tg]
}

const easeOut = (f: number) => 1 - (1 - f) ** 3

/** The replay token: an 8px bone square with a canvas outline, gliding along the path to its midpoint once. */
function Token({ path, at, ms }: { path: string; at: Pt; ms: number }) {
  const rect = useRef<SVGRectElement>(null)
  const probe = useRef<SVGPathElement>(null)
  const atRef = useRef(at)
  atRef.current = at
  useLayoutEffect(() => {
    const r = rect.current, p = probe.current
    if (!r || !p) return
    const place = (x: number, y: number) => { r.setAttribute('x', String(x - 5)); r.setAttribute('y', String(y - 5)) }
    const half = p.getTotalLength() / 2
    const start = performance.now()
    let raf = 0
    const frame = (now: number) => {
      const f = Math.min(1, (now - start) / ms)
      if (f >= 1) { place(...atRef.current); return }
      const pt = p.getPointAtLength(half * easeOut(f))
      place(pt.x, pt.y)
      raf = requestAnimationFrame(frame)
    }
    frame(start)
    return () => { cancelAnimationFrame(raf); place(...atRef.current) }
  }, [ms])
  return (
    <>
      <path ref={probe} d={path} fill="none" stroke="none" pointerEvents="none" />
      <rect ref={rect} data-testid="replay-token" x={at[0] - 5} y={at[1] - 5} width={10} height={10} rx={1.5}
        style={{ fill: 'var(--pf-accent)', stroke: 'var(--pf-surface-canvas)', strokeWidth: 2 }} />
    </>
  )
}

export function FlowEdge(p: EdgeProps<PlaybookFlowEdge>) {
  const d = p.data!
  // A selected edge (editor) takes the bone selection colour: the one thing to look at.
  const s = p.selected ? { ...EDGE_STYLE.active, dash: undefined } : EDGE_STYLE[d.look]
  let path: string
  let lab: Pt
  let tokenAt: Pt
  if (d.route === 'auto') {
    const [sp, lx, ly] = getSmoothStepPath({ sourceX: p.sourceX, sourceY: p.sourceY, sourcePosition: p.sourcePosition,
      targetX: p.targetX, targetY: p.targetY, targetPosition: p.targetPosition, borderRadius: 8, offset: 16 })
    path = sp
    lab = tokenAt = [lx, ly]
  } else {
    const pts = routePoints(d.route, [p.sourceX, p.sourceY], [p.targetX, p.targetY])
    path = roundedPath(pts)
    tokenAt = midpoint(pts)
    lab = d.labelAt ? d.labelAt(pts) : tokenAt
  }
  const taken = d.look === 'taken' || d.look === 'active'
  // Editor replay: a note chip sitting on the active edge (it hides the token there) carries the active line itself.
  const noteLive = d.chip === 'note' && d.look === 'active' && d.tokenMs !== undefined
  return (
    <>
      <BaseEdge id={p.id} path={path} interactionWidth={p.interactionWidth}
        style={{ stroke: s.stroke, strokeWidth: s.width, strokeDasharray: s.dash }} />
      <polygon points={arrow([p.targetX, p.targetY], p.targetPosition)} style={{ fill: s.stroke }} />
      {d.look === 'active' && d.tokenMs ? <Token path={path} at={tokenAt} ms={d.tokenMs} /> : d.look === 'active' && (
        <rect x={tokenAt[0] - 5} y={tokenAt[1] - 5} width={10} height={10} rx={1.5} style={{ fill: 'var(--pf-accent)', stroke: 'var(--pf-surface-canvas)', strokeWidth: 2 }} />
      )}
      {d.label && (
        <EdgeLabelRenderer>
          <div data-measure="edge-label"
            className={`nodrag nopan absolute flex h-[18px] items-center gap-1 rounded-[var(--pf-radius-cell)] bg-canvas px-1.5 text-2xs whitespace-nowrap ${
              d.chip === 'branch' ? (taken ? 'font-semibold text-signal' : 'text-ink-3') : noteLive ? 'text-signal' : 'text-ink-2'}`}
            style={{ transform: `translate(-50%, -50%) translate(${lab[0]}px, ${lab[1]}px)`,
              border: `1px ${d.look === 'not-taken' ? 'dashed' : 'solid'} ${d.chip === 'branch' || noteLive ? s.stroke : 'var(--pf-border-subtle)'}` }}>
            {d.chip === 'note' && <Info size={11} aria-hidden />}
            {d.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

export const edgeTypes = { playbook: FlowEdge }
