// The incident timeline (DESIGN.md: timeline rows). Attack and defence share one case clock; control time and
// result time are separate rows; the last row during a replay is the live Now row. Shared by the editor (scrolling,
// collapsible, clickable rows) and the ?layout preview (a static picture of the last rows).
import { useEffect, useRef, type KeyboardEvent } from 'react'
import { Check, ChevronDown, ChevronUp, Crosshair, Hourglass, Timer } from 'lucide-react'
import { NODE_TYPES } from '@/domain/nodeTypes'
import type { TimelineEvent } from '@/domain/replay'
import type { NistPhase, NodeStatus, Playbook, PlaybookNode, TriageResult } from '@/domain/types'
import { STEP_EVENT, controlText, mins, type ReplayFacts, type RunState } from '@/ui/replayFacts'
import { summaryFor } from '@/ui/replayView'
import { Glyph, PHASE, STATUS, bandLabel, t, t3 } from '@/ui/vocab'

export type TimelineRow = {
  tMin: number; lane: 'attack' | NistPhase | 'now'; text: string; code: string
  status: NodeStatus | 'pending' | 'applied' | null; nodeId?: string; order: number
  /** M7: React key from the engine event order (stable as rows arrive), never the list index. */
  key: string
}

/** Timeline rows up to the facts' clock, in case-clock order (defence before attack at equal times). */
export function timelineRows(playbook: Playbook, F: ReplayFacts, ai: TriageResult | null, codeOf: Record<string, string>): TimelineRow[] {
  const R = F.result
  const nodeById = (id: string) => playbook.nodes.find((n) => n.id === id)
  const summary = (n: PlaybookNode, look: Parameters<typeof summaryFor>[4]) => summaryFor(playbook, R, ai, n, look)
  const stopEvent = F.stopEvent
  const rows: Array<Omit<TimelineRow, 'key'>> = []
  R.events.forEach((e: TimelineEvent, i) => {
    if (e.side === 'attack') {
      const step = F.stepById(e.stepId!)
      rows.push({ tMin: e.tMin, lane: 'attack', text: controlText(e.text), code: e.attackId ?? '', order: i * 3 + 1,
        status: e.status === 'prevented' ? 'caught' : step.preventedBy.length === 0 ? 'neutral' : 'missed' })
      return
    }
    const n = nodeById(e.nodeId!)
    if (!n) return
    const r = R.nodeResults[n.id]
    const d = F.decider(n.id)
    const phase = NODE_TYPES[n.kind].phase
    if (r.controls.length > 0 && d.at > e.tMin) {
      rows.push({ tMin: e.tMin, lane: phase, nodeId: n.id, code: codeOf[n.id], status: F.shown(d.at) ? 'applied' : 'pending', order: i * 3,
        text: `${n.label}: controls applied · ${summary(n, 'pending')}` })
      const how = r.status === 'caught' && stopEvent
        ? `${STEP_EVENT[stopEvent.stepId!] ?? F.stepById(stopEvent.stepId!).label} prevented · control lead time ${mins(stopEvent.tMin - r.endMin!)}`
        // Controls that went live after the chain had already stopped had nothing left to race.
        : stopEvent && stopEvent.tMin <= r.endMin!
          ? `nothing left to prevent · the attack chain stopped at ${t(stopEvent.tMin)}`
          : controlText(r.note)
      rows.push({ tMin: d.at, lane: phase, nodeId: n.id, code: codeOf[n.id], status: r.status, order: 10_000 + i,
        text: `${n.label} result: ${how}` })
      return
    }
    // Short row text: analysis rows give the finding count and the node's summary; full text is in the inspector.
    let text = `${n.label}: ${controlText(e.text.slice(e.text.indexOf(': ') + 2))}`
    if ((n.kind === 'headerAnalysis' || n.kind === 'urlAnalysis') && r.evidence.length)
      text = `${n.label}: ${r.evidence.length} findings · ${summary(n, r.status)}`
    if (n.kind === 'humanVerdict' && r.verdict) {
      const strength = /strength ([\d.]+)/.exec(r.note)?.[1]
      text = `${n.label}: ${r.verdict}${strength ? `, evidence ${strength}` : ''}`
    }
    if (r.status === 'too-late' && d.stepId) {
      const at = F.stepAt(d.stepId)
      text += ` · too late for ${(STEP_EVENT[d.stepId] ?? F.stepById(d.stepId).label).toLowerCase()}${at !== null ? ` (${t(at)})` : ''}`
    }
    rows.push({ tMin: e.tMin, lane: phase, nodeId: n.id, code: codeOf[n.id], status: r.status, order: i * 3, text })
  })
  return rows.filter((r) => F.shown(r.tMin)).sort((a, b) => a.tMin - b.tMin || a.order - b.order)
    .map((r) => ({ ...r, key: `e${r.order}` }))
}

function Lane({ lane }: { lane: TimelineRow['lane'] }) {
  if (lane === 'attack') return <><Crosshair size={12} aria-hidden />Attack</>
  if (lane === 'now') return <><Timer size={12} aria-hidden />Now</>
  const P = PHASE[lane]
  return <><span className="size-2 shrink-0 rounded-[1px]" style={{ background: `var(--pf-phase-${P.css})` }} />Defence {P.code}</>
}

function StatusCell({ s }: { s: TimelineRow['status'] }) {
  if (!s) return <span />
  if (s === 'applied') return <span className={`flex items-center gap-1 ${bandLabel} text-pending`}><Check size={12} aria-hidden />Applied</span>
  if (s === 'pending') return <span className={`flex items-center gap-1 ${bandLabel} text-pending`}><Hourglass size={12} aria-hidden />Pending</span>
  return <span className={`flex items-center gap-1 ${bandLabel}`} style={{ color: `var(--pf-status-${STATUS[s].css})` }}><Glyph status={s} size={12} />{STATUS[s].label}</span>
}

const GRID_ROW = 'grid h-[var(--pf-timeline-row-h)] grid-cols-[52px_96px_minmax(0,1fr)_72px_92px] items-center gap-2 px-3 text-xs'

export interface TimelineProps {
  rows: TimelineRow[]
  /** The node running at the clock: the live Now row. */
  running?: { label: string; until: number; code: string }
  clock: number
  run: RunState
  selectedNodeId: string | null
  /** Editor: rows select their node. Omitted: static rows (the preview). */
  onSelect?: (nodeId: string) => void
  /** Editor: the header collapses the panel to 32px. Omitted: always open, static chevron. */
  open?: boolean
  onToggle?: () => void
  /**
   * Editor: every row in a scrolling list that follows the latest event while running.
   * Omitted: the preview's picture of the last rows that fit (7 plus the Now row, or 8).
   */
  scroll?: boolean
  /** Shown when there are no rows (no replay yet). */
  empty?: string
}

export function Timeline({ rows: all, running, clock, run, selectedNodeId, onSelect, open = true, onToggle, scroll, empty }: TimelineProps) {
  const visible = scroll ? all : all.slice(-(running ? 7 : 8))
  const list = useRef<HTMLOListElement>(null)
  // Follow the latest event whenever a row arrives (playing or stepping). Between arrivals the list stays where
  // the reader scrolled it.
  useEffect(() => {
    if (scroll && list.current && run !== 'ready') list.current.scrollTop = list.current.scrollHeight
  }, [scroll, all.length, run, running?.label, open])
  const Chevron = open ? ChevronDown : ChevronUp
  return (
    <section data-testid="timeline" aria-label="Incident timeline"
      className={`flex ${open ? 'h-[var(--pf-timeline-h)]' : 'h-[var(--pf-timeline-h-collapsed)]'} shrink-0 flex-col border-t border-line bg-shell`}>
      <header className={`flex h-8 shrink-0 items-center gap-2 ${open ? 'border-b' : ''} border-line px-3`}>
        {onToggle
          ? (
            <button type="button" onClick={onToggle} aria-expanded={open} aria-label={open ? 'Collapse timeline' : 'Expand timeline'}
              className="-ml-1 flex size-5 items-center justify-center rounded-[var(--pf-radius-cell)] text-ink-3 hover:bg-hover hover:text-ink">
              <Chevron size={14} aria-hidden />
            </button>
          )
          : <ChevronDown size={14} className="text-ink-3" aria-hidden />}
        <h2 className="text-xs font-semibold text-ink">Incident timeline</h2>
        <span className="text-xs text-ink-3">{all.length} events · case clock, minutes from delivery</span>
        <span className="ml-auto text-xs text-ink-3">{run === 'running' ? 'Following latest' : run === 'paused' ? 'Paused' : ''}</span>
      </header>
      {open && (
        <ol ref={list} className={`min-h-0 flex-1 ${scroll ? 'overflow-y-auto' : 'overflow-hidden'}`}>
          {visible.map((r) => {
            const pick = onSelect && r.nodeId ? () => onSelect(r.nodeId!) : undefined
            return (
              <li key={r.key} data-testid={scroll ? 'timeline-row' : undefined} data-node={scroll ? r.nodeId : undefined}
                className={`${GRID_ROW} border-b border-line/60${pick ? ' cursor-pointer hover:bg-hover' : ''}`}
                style={r.nodeId && r.nodeId === selectedNodeId ? { background: 'var(--pf-accent-wash)' } : undefined}
                {...(pick ? {
                  role: 'button', tabIndex: 0, onClick: pick,
                  onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick() } },
                } : {})}>
                <span className="font-mono text-ink-2">{t3(r.tMin)}</span>
                <span className={`flex items-center gap-1.5 ${bandLabel}`}
                  style={{ color: r.lane === 'attack' ? 'var(--pf-text-secondary)' : `var(--pf-phase-${PHASE[r.lane as NistPhase].css})` }}><Lane lane={r.lane} /></span>
                <span data-measure="timeline-text" className="truncate text-ink" title={r.text}>{r.text}</span>
                <span className="font-mono text-2xs text-ink-3">{r.code}</span>
                <StatusCell s={r.status} />
              </li>
            )
          })}
          {running && (
            <li data-testid={scroll ? 'timeline-now' : undefined} className={`${GRID_ROW} text-running`}>
              <span className="font-mono">{t3(clock)}</span>
              <span className={`flex items-center gap-1.5 ${bandLabel}`}><Lane lane="now" /></span>
              <span className="truncate">{running.label} running until {t(running.until)}</span>
              <span className="font-mono text-2xs">{running.code}</span>
              <span />
            </li>
          )}
          {all.length === 0 && !running && empty && (
            <li className={`${GRID_ROW} text-ink-3`}><span /><span /><span className="truncate">{empty}</span><span /><span /></li>
          )}
        </ol>
      )}
    </section>
  )
}
