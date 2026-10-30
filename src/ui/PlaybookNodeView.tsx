// The playbook node (DESIGN.md signature component), shared by the editor canvas and the ?layout preview.
// Purely presentational: the caller derives the look, summary and revealed values and passes them as data.
import type { CSSProperties } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { CircleAlert, Hourglass, Info, Timer, UserRoundCheck } from 'lucide-react'
import { NODE_TYPES } from '@/domain/nodeTypes'
import { effectiveDuration } from '@/domain/evaluators'
import type { NodeStatus, PlaybookNode } from '@/domain/types'
import { Glyph, KIND_ICON, NODE_H, NODE_W, PHASE, STATUS, bandLabel, t, tagKey } from '@/ui/vocab'

/** Execution state or result. Before any replay a node reads as `waiting` (the preview's Ready state). */
export type NodeLook = NodeStatus | 'waiting' | 'running' | 'pending'
export const isResolved = (l: NodeLook) => l !== 'waiting' && l !== 'running' && l !== 'pending'

export type Port = {
  id: string; type: 'source' | 'target'; position: Position; style?: CSSProperties
  /** Always drawn (Decision branch ports). Other ports appear on hover and while connecting, in the editor. */
  visible?: boolean; color?: string; connectable?: boolean
}

export type NodeViewData = {
  pnode: PlaybookNode; ports: Port[]; code: string; look: NodeLook; summary: string
  /** AI triage, once revealed: mono label + score, e.g. "phishing 0.98". */
  aiScore?: string
  /** Human verdict, once revealed: "Malicious". */
  verdict?: string
  /** Running: when the node finishes. */
  until?: number
  /** Resolved: case time when the result became known (never backdated to the control time). */
  resultAt?: number | null
  /** Ports inside the clipping card, half-visible at the edge: the static ?layout preview's approved look. */
  clipPorts?: boolean
  /** Named by a graph issue that stopped the replay (editor): a ring in the missed line, like an invalid field. */
  flagged?: boolean
}
export type PlaybookFlowNode = Node<NodeViewData, 'playbook'>

/** Characters of a 14px semibold title that fit beside the icon and the duration in a 216px cell. */
const TITLE_FITS = 18

/** The outline / minimap colour for a look, as a CSS var() expression. */
export function lineFor(look: NodeLook) {
  if (look === 'running') return 'var(--pf-running)'
  if (look === 'waiting') return 'var(--pf-border-strong)'
  if (look === 'pending') return 'var(--pf-pending-line)'
  return `var(--pf-status-${STATUS[look].css}-line)`
}

export function NodeFooter({ look, until, resultAt, flagged }: { look: NodeLook; until?: number; resultAt?: number | null; flagged?: boolean }) {
  if (flagged) {
    // M8: a graph issue stopped the replay at this step. The ring is not the only signal: the footer says so in
    // words with an icon, in the invalid-field treatment (missed line and ink, no result wash).
    return (
      <div data-testid="node-footer" className="pf-footer flex h-[24px] shrink-0 items-center gap-1.5 border-t border-missed-line px-2 text-missed">
        <span data-testid="graph-issue" className="flex items-center gap-1.5">
          <CircleAlert size={13} strokeWidth={2} className="shrink-0" aria-hidden />
          <span className={`${bandLabel} font-bold`}>Graph issue</span>
        </span>
      </div>
    )
  }
  if (look === 'running') {
    return (
      <div data-testid="node-footer" className="pf-footer flex h-[24px] shrink-0 items-center gap-1.5 border-t border-running bg-running-wash px-2 text-running">
        <Timer size={13} strokeWidth={2} className="shrink-0" aria-hidden />
        <span className={`${bandLabel} font-bold`}>Running</span>
        {until !== undefined && <span className="ml-auto font-mono text-2xs">until {t(until)}</span>}
      </div>
    )
  }
  if (look === 'waiting') {
    return (
      <div data-testid="node-footer" className="pf-footer flex h-[24px] shrink-0 items-center gap-1.5 border-t border-line px-2 text-ink-3">
        <Hourglass size={13} strokeWidth={2} className="shrink-0" aria-hidden />
        <span className={bandLabel}>Waiting</span>
      </div>
    )
  }
  if (look === 'pending') {
    // Controls are live; the result waits for the attack step that decides it.
    return (
      <div data-testid="node-footer" className="pf-footer flex h-[24px] shrink-0 items-center gap-1.5 border-t border-pending-line bg-pending-wash px-2 text-pending">
        <Hourglass size={13} strokeWidth={2} className="shrink-0" aria-hidden />
        <span className="text-2xs font-semibold whitespace-nowrap [font-stretch:var(--pf-stretch-condensed)]">Applied · outcome pending</span>
      </div>
    )
  }
  const S = STATUS[look]
  const dim = look === 'not-reached'
  return (
    <div data-testid="node-footer" className="pf-footer flex h-[24px] shrink-0 items-center gap-1.5 px-2"
      style={{ background: `var(--pf-status-${S.css}-wash)`, borderTop: `1px ${dim ? 'dashed' : 'solid'} var(--pf-status-${S.css}-line)`, color: `var(--pf-status-${S.css})` }}>
      <Glyph status={look} />
      <span className={`${bandLabel} font-bold`}>{S.label}</span>
      {!dim && resultAt !== undefined && resultAt !== null && <span className="ml-auto font-mono text-2xs">{t(resultAt)}</span>}
    </div>
  )
}

export function PlaybookNodeView({ data, selected }: NodeProps<PlaybookFlowNode>) {
  const n = data.pnode
  const P = PHASE[NODE_TYPES[n.kind].phase]
  const KindIcon = KIND_ICON[n.kind]
  const { look } = data
  const ports = data.ports.map((h) => (
    <Handle key={h.id} id={h.id} type={h.type} position={h.position} isConnectable={h.connectable ?? true}
      className={h.visible ? '' : 'pf-port-hidden'}
      style={{ ...h.style, ...(h.visible ? { borderColor: h.color, background: 'var(--pf-surface-canvas)' } : {}) }} />
  ))
  const card = (
    <div className="relative flex flex-col overflow-hidden rounded-[var(--pf-radius-node)] bg-raised"
      style={{ width: NODE_W, height: NODE_H, border: `1px ${look === 'not-reached' ? 'dashed' : 'solid'} ${lineFor(look)}`,
        boxShadow: selected ? 'var(--xy-node-boxshadow-selected)' : data.flagged ? 'var(--pf-flagged-ring)' : undefined }}
      {...(data.flagged ? { 'data-flagged': true } : {})}>
      <div className={`flex h-[22px] shrink-0 items-center justify-between px-2 ${bandLabel}`}
        style={{ background: `var(--pf-phase-${P.css}-wash)`, color: `var(--pf-phase-${P.css})`, borderBottom: `1px solid var(--pf-phase-${P.css}-line)` }}>
        <span>{P.short}</span>
        <span className="font-mono font-medium normal-case tracking-normal text-ink-3">{data.code}</span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col px-2 pt-1.5">
        <div className="flex items-center gap-1.5">
          <KindIcon size={15} strokeWidth={1.75} className="shrink-0 text-ink-2" aria-hidden />
          {/* A user's long label truncates (full text in the tooltip). Short labels skip overflow clipping, which
              would switch the text to greyscale antialiasing for no visible gain. */}
          <span data-measure="node-title" title={n.label}
            className={`text-md font-semibold text-ink ${n.label.length > TITLE_FITS ? 'min-w-0 truncate' : ''}`}>{n.label}</span>
          <span className="ml-auto shrink-0 font-mono text-2xs text-ink-3">{effectiveDuration(n)}m</span>
        </div>
        {(n.kind === 'humanVerdict' || n.kind === 'aiTriage') && (
          <div className="mt-1.5 flex items-center gap-1.5">
            <span className={`inline-flex h-[18px] items-center gap-1 rounded-[var(--pf-radius-cell)] border border-line-strong px-1.5 text-ink ${bandLabel}`}>
              {n.kind === 'humanVerdict' ? <UserRoundCheck size={12} aria-hidden /> : <Info size={12} aria-hidden />}
              {n.kind === 'humanVerdict' ? 'Human gate' : 'Advisory'}
            </span>
            {n.kind === 'aiTriage' && data.aiScore && <span className="font-mono text-2xs text-ink-2">{data.aiScore}</span>}
            {n.kind === 'humanVerdict' && data.verdict && <span className="text-xs font-semibold text-ink">→ {data.verdict}</span>}
          </div>
        )}
        <div className="mt-1 text-xs whitespace-nowrap text-ink-2">{data.summary}</div>
        {n.attackTags.length > 0 && (
          <div className="mt-1.5 flex gap-0.5">
            {n.attackTags.map((tag, i) => (
              <span key={tagKey(tag, i)} className="rounded-[var(--pf-radius-cell)] bg-overlay px-1 font-mono text-2xs text-ink-3">{tag}</span>
            ))}
          </div>
        )}
      </div>
      <NodeFooter look={look} until={data.until} resultAt={data.resultAt} flagged={data.flagged} />
      {data.clipPorts && ports}
    </div>
  )
  // Editor: ports sit outside the clipping box, so each is a whole 8px square with a whole hit area.
  return data.clipPorts ? card : <div className="relative" style={{ width: NODE_W, height: NODE_H }}>{card}{ports}</div>
}

export const nodeTypes = { playbook: PlaybookNodeView }
