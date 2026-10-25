// TEMPORARY static layout preview of the finished dashboard (Task 9 refinements).
// Open with `?layout`, plus `&palette=open` and/or `&clock=<min>|complete`. Removed in Task 9 Step 5.
// Node statuses, times, evidence and the outcome all come from the real simulate() result.
import type { ComponentType, ReactNode } from 'react'
import {
  BaseEdge, Background, BackgroundVariant, Controls, EdgeLabelRenderer, Handle, MiniMap, Position, ReactFlow,
  getSmoothStepPath, type Edge, type EdgeProps, type Node, type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  ChevronDown, CircleDashed, CircleMinus, ClockAlert, Columns2, Crosshair, FileDown, FileSearch, FolderOpen, Gauge,
  Hourglass, Inbox, Info, Link2, LockKeyhole, Megaphone, NotebookPen, PanelLeftClose, PanelLeftOpen, Pause, RotateCcw,
  Save, ShieldCheck, ShieldX, Split, StepForward, Timer, UserCheck, UserRoundCheck, type LucideProps,
} from 'lucide-react'
import { Button } from '@/ui/components/ui/button'
import { Switch } from '@/ui/components/ui/switch'
import { simulate, CONTROL_LABEL, type ReplayResult } from '@/domain/replay'
import { NODE_TYPES } from '@/domain/nodeTypes'
import { effectiveDuration } from '@/domain/evaluators'
import type { CaseFile, ControlId, NistPhase, NodeKind, NodeStatus, Playbook, PlaybookNode } from '@/domain/types'
import caseJson from '@/cases/podesta-2016.json'
import playbookJson from '@/playbooks/improved-credential-phish.json'

type Icon = ComponentType<LucideProps>

/* ---------------- inputs ---------------- */

const q = new URLSearchParams(window.location.search)
const PALETTE_OPEN = q.get('palette') === 'open'
const COMPLETE = q.get('clock') === 'complete'
const CLOCK = COMPLETE ? Number.POSITIVE_INFINITY : Number(q.get('clock') ?? 105)
const SCENARIO = 'assume-breach'

const CASE = caseJson as unknown as CaseFile
const PLAYBOOK = playbookJson as unknown as Playbook
const SIM = simulate(PLAYBOOK, CASE, SCENARIO, CASE.cachedAi!)

/* ---------------- vocabulary ---------------- */

const PHASE: Record<NistPhase, { short: string; full: string; code: string; css: string }> = {
  'detection-analysis': { short: 'Detection & Analysis', full: 'Detection & Analysis', code: 'DA', css: 'da' },
  'containment-eradication-recovery': { short: 'Containment & Recovery', full: 'Containment, Eradication & Recovery', code: 'CER', css: 'cer' },
  'post-incident': { short: 'Post-Incident', full: 'Post-Incident Activity', code: 'PI', css: 'pi' },
}
const STATUS: Record<NodeStatus, { label: string; icon: Icon; css: string }> = {
  caught: { label: 'Caught', icon: ShieldCheck, css: 'caught' },
  neutral: { label: 'Neutral', icon: CircleMinus, css: 'neutral' },
  missed: { label: 'Missed', icon: ShieldX, css: 'missed' },
  'too-late': { label: 'Too late', icon: ClockAlert, css: 'too-late' },
  'not-reached': { label: 'Not reached', icon: CircleDashed, css: 'not-reached' },
}
const KIND_ICON: Record<NodeKind, Icon> = {
  reportIntake: Inbox, headerAnalysis: FileSearch, urlAnalysis: Link2, aiTriage: Gauge, humanVerdict: UserCheck,
  decision: Split, containment: LockKeyhole, userNotification: Megaphone, lessonsLearned: NotebookPen,
}
const t = (m: number) => `T+${m}`
const t3 = (m: number) => `T+${String(m).padStart(3, '0')}`
const controlText = (s: string) =>
  s.replace(/\b(userWarned|credentialsReset|sessionsRevoked|mfaEnforced|domainBlocked|emailPurged)\b/g,
    (k) => CONTROL_LABEL[k as ControlId])

const bandLabel = 'text-2xs font-semibold uppercase tracking-[var(--pf-tracking-label)] [font-stretch:var(--pf-stretch-condensed)]'

function Glyph({ status, size = 13 }: { status: NodeStatus; size?: number }) {
  const S = STATUS[status]
  return <S.icon size={size} strokeWidth={2} style={{ color: `var(--pf-status-${S.css})` }} aria-hidden />
}

/* ---------------- replay facts derived from the engine ---------------- */

const R = SIM.ok ? SIM : null
const scenario = CASE.scenarios.find((s) => s.id === SCENARIO)!
const clickEvent = R?.events.find((e) => e.stepId === 'click')
const clickAt = clickEvent?.tMin ?? (scenario.click.mode === 'fixed' ? scenario.click.atMin : 0)
const clickIdx = CASE.attackChain.findIndex((s) => s.id === 'click')
/** Scheduled time of every attack step (the case clock the attacker runs on). */
const STEP_AT: Record<string, number> = Object.fromEntries(CASE.attackChain.map((s, i) =>
  [s.id, i < clickIdx ? 0 : s.id === 'click' ? clickAt : clickAt + (s.afterClickMin ?? 0)]))
const stepEvent = (id: string) => R?.events.find((e) => e.side === 'attack' && e.stepId === id)
const preventedEvent = R?.events.find((e) => e.side === 'attack' && e.status === 'prevented')
const LAST_EVENT = R ? Math.max(...R.events.map((e) => e.tMin)) : 0
const isComplete = CLOCK >= LAST_EVENT

type StepLook = NodeStatus | 'pending'
function stepLook(id: string): StepLook {
  const ev = stepEvent(id)
  const step = CASE.attackChain.find((s) => s.id === id)!
  if (!ev) return isComplete ? 'not-reached' : 'pending'
  if (ev.tMin > CLOCK) return 'pending'
  if (ev.status === 'prevented') return 'caught'
  return step.preventedBy.length === 0 ? 'neutral' : 'missed'
}

type NodeLook = NodeStatus | 'running' | 'waiting'
/** Reveal rule: no result before the clock passes it. A result decided by a later attack step waits for that step. */
function nodeLook(id: string): { look: NodeLook; pendingDecision: number | null } {
  const r = R!.nodeResults[id]
  if (r.startMin === null || r.endMin === null) return { look: isComplete ? 'not-reached' : 'waiting', pendingDecision: null }
  if (CLOCK < r.startMin) return { look: 'waiting', pendingDecision: null }
  if (CLOCK < r.endMin) return { look: 'running', pendingDecision: null }
  if (r.status === 'caught' && r.controls.length > 0 && preventedEvent && CLOCK < preventedEvent.tMin
    && r.controls.some((k) => CASE.attackChain.find((s) => s.id === preventedEvent.stepId)!.preventedBy.includes(k)))
    return { look: 'neutral', pendingDecision: preventedEvent.tMin }
  return { look: r.status, pendingDecision: null }
}

/* ---------------- node ---------------- */

type Branch = { id: string; label: string; taken: boolean }
type FlowData = {
  pnode: PlaybookNode; code: string; summary: string; marker?: 'human' | 'advisory'; extra?: string
  branches?: Branch[]; targets?: Array<{ id: string; position: Position; top?: string }>
}

const ORDER = ['intake', 'headers', 'urls', 'ai', 'verdict', 'decision', 'contain', 'notify', 'lessons']
const COL = 216 + 96, ROW2 = 176, ROW3 = 374
/** Side handles sit level with the title row, so edges between nodes of different heights run straight. */
const HANDLE_Y = '42px'
const POS: Record<string, [number, number]> = {
  intake: [0, 0], headers: [COL, 0], urls: [2 * COL, 0],
  ai: [0, ROW2], verdict: [COL, ROW2], decision: [2 * COL, ROW2],
  contain: [0, ROW3], notify: [COL, ROW3], lessons: [2 * COL, ROW3],
}
const SUMMARY: Record<string, string> = {
  intake: 'User report via report button',
  headers: 'SPF + DMARC fail · name spoof',
  urls: 'bit.ly → lookalike .tk domain',
  ai: 'Cached · claude-opus-5-5',
  verdict: 'Evidence 1.00 → malicious',
  decision: 'Routes on the human verdict',
  contain: 'Reset, revoke, MFA, block, purge',
  notify: 'Notify reporter · no org warning',
  lessons: 'Notes feed the SOP export',
}

function FlowNode({ data, selected }: NodeProps<Node<FlowData>>) {
  const n = data.pnode
  const def = NODE_TYPES[n.kind]
  const P = PHASE[def.phase]
  const KindIcon = KIND_ICON[n.kind]
  const { look } = nodeLook(n.id)
  const r = R!.nodeResults[n.id]
  const isStatus = look !== 'running' && look !== 'waiting'
  const dim = look === 'not-reached'
  const line = look === 'running' ? 'var(--pf-running)' : look === 'waiting' ? 'var(--pf-border-strong)'
    : `var(--pf-status-${STATUS[look].css}-line)`
  return (
    <div className="w-[216px] overflow-hidden rounded-[var(--pf-radius-node)] bg-raised"
      style={{ border: `1px ${dim ? 'dashed' : 'solid'} ${line}`, boxShadow: selected ? 'var(--xy-node-boxshadow-selected)' : undefined }}>
      {(data.targets ?? [{ id: 't', position: Position.Left, top: HANDLE_Y }]).map((h) => (
        <Handle key={h.id} id={h.id} type="target" position={h.position} className="!opacity-0" style={h.top ? { top: h.top } : undefined} />
      ))}
      <div className={`flex h-[22px] items-center justify-between px-2 ${bandLabel}`}
        style={{ background: `var(--pf-phase-${P.css}-wash)`, color: `var(--pf-phase-${P.css})`, borderBottom: `1px solid var(--pf-phase-${P.css}-line)` }}>
        <span>{P.short}</span>
        <span className="font-mono font-medium normal-case tracking-normal text-ink-3">{data.code}</span>
      </div>
      <div className="px-2 pt-1.5 pb-2">
        <div className="flex items-start gap-1.5">
          <KindIcon size={15} strokeWidth={1.75} className="mt-[2px] shrink-0 text-ink-2" aria-hidden />
          <span className="text-md leading-[18px] font-semibold text-ink">{n.label}</span>
          <span className="ml-auto shrink-0 pt-px font-mono text-2xs text-ink-3">{effectiveDuration(n)}m</span>
        </div>
        {data.marker && (
          <div className="mt-1.5 flex items-center gap-1.5">
            <span className={`inline-flex h-[18px] items-center gap-1 rounded-[var(--pf-radius-cell)] border border-line-strong px-1.5 text-ink ${bandLabel}`}>
              {data.marker === 'human' ? <UserRoundCheck size={12} aria-hidden /> : <Info size={12} aria-hidden />}
              {data.marker === 'human' ? 'Human gate' : 'Advisory'}
            </span>
            {data.extra && <span className="font-mono text-2xs text-ink-2">{data.extra}</span>}
          </div>
        )}
        {!data.branches && <div className="mt-1 text-xs text-ink-2">{data.summary}</div>}
        {n.attackTags.length > 0 && (
          <div className="mt-1.5 flex gap-0.5">
            {n.attackTags.map((tag) => (
              <span key={tag} className="rounded-[var(--pf-radius-cell)] bg-overlay px-1 font-mono text-2xs text-ink-3">{tag}</span>
            ))}
          </div>
        )}
        {data.branches && (
          <div className="mt-1.5 flex flex-col gap-px">
            {data.branches.map((b) => (
              <div key={b.id} className={`relative flex h-[19px] items-center justify-between rounded-[var(--pf-radius-cell)] px-1.5 text-xs ${b.taken && isStatus ? 'bg-overlay font-semibold text-ink' : 'text-ink-3'}`}>
                <span>{b.label}</span>
                <span className="font-mono text-2xs">{b.taken && isStatus ? 'taken' : ''}</span>
                <Handle id={b.id} type="source" position={Position.Right} className="!opacity-0" style={{ right: -9 }} />
              </div>
            ))}
          </div>
        )}
      </div>
      <Footer look={look} endMin={r.endMin} />
      {!data.branches && <Handle id="s" type="source" position={Position.Right} className="!opacity-0" style={{ top: HANDLE_Y }} />}
    </div>
  )
}

function Footer({ look, endMin }: { look: NodeLook; endMin: number | null }) {
  if (look === 'running') {
    return (
      <div className="flex h-[24px] items-center gap-1.5 border-t border-running bg-running-wash px-2 text-running">
        <Timer size={13} strokeWidth={2} aria-hidden />
        <span className={`${bandLabel} font-bold`}>Running</span>
        <span className="ml-auto font-mono text-2xs">until {t(endMin!)}</span>
      </div>
    )
  }
  if (look === 'waiting') {
    return (
      <div className="flex h-[24px] items-center gap-1.5 border-t border-line px-2 text-ink-3">
        <Hourglass size={13} strokeWidth={2} aria-hidden />
        <span className={bandLabel}>Waiting</span>
      </div>
    )
  }
  const S = STATUS[look]
  const dim = look === 'not-reached'
  return (
    <div className="flex h-[24px] items-center gap-1.5 px-2"
      style={{ background: `var(--pf-status-${S.css}-wash)`, borderTop: `1px ${dim ? 'dashed' : 'solid'} var(--pf-status-${S.css}-line)`, color: `var(--pf-status-${S.css})` }}>
      <Glyph status={look} />
      <span className={`${bandLabel} font-bold`}>{S.label}</span>
      {endMin !== null && !dim && <span className="ml-auto font-mono text-2xs">{t(endMin)}</span>}
    </div>
  )
}

/* ---------------- edges: arrowheads in the line colour ---------------- */

type EdgeLook = 'idle' | 'traversed' | 'active' | 'not-taken'
type FlowEdgeData = { look: EdgeLook; offset?: number; label?: string }
const EDGE_STYLE: Record<EdgeLook, { stroke: string; width: number; dash?: string }> = {
  idle: { stroke: 'var(--pf-edge-idle)', width: 1.5 },
  traversed: { stroke: 'var(--pf-edge-traversed)', width: 1.5 },
  active: { stroke: 'var(--pf-edge-active)', width: 2 },
  'not-taken': { stroke: 'var(--pf-edge-not-reached)', width: 1.5, dash: '4 4' },
}

function arrow(x: number, y: number, pos: Position, a = 8) {
  const h = a * 0.55
  switch (pos) {
    case Position.Left: return `${x},${y} ${x - a},${y - h} ${x - a},${y + h}`
    case Position.Right: return `${x},${y} ${x + a},${y - h} ${x + a},${y + h}`
    case Position.Top: return `${x},${y} ${x - h},${y - a} ${x + h},${y - a}`
    default: return `${x},${y} ${x - h},${y + a} ${x + h},${y + a}`
  }
}

function FlowEdge(p: EdgeProps<Edge<FlowEdgeData>>) {
  const look = p.data?.look ?? 'idle'
  const s = EDGE_STYLE[look]
  const [path, lx, ly] = getSmoothStepPath({ ...p, borderRadius: 8, offset: p.data?.offset ?? 20 })
  return (
    <>
      <BaseEdge id={p.id} path={path} style={{ stroke: s.stroke, strokeWidth: s.width, strokeDasharray: s.dash }} />
      <polygon points={arrow(p.targetX, p.targetY, p.targetPosition)} style={{ fill: s.stroke }} />
      {look === 'active' && (
        <rect x={lx - 5} y={ly - 5} width={10} height={10} rx={1.5} style={{ fill: 'var(--pf-accent)', stroke: 'var(--pf-surface-canvas)', strokeWidth: 2 }} />
      )}
      {p.data?.label && (
        <EdgeLabelRenderer>
          <div className="nodrag nopan absolute rounded-[var(--pf-radius-cell)] border border-line bg-canvas px-1 text-2xs whitespace-nowrap text-ink-2"
            style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly - 14}px)` }}>
            {p.data.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

/* ---------------- graph from the playbook + simulate() ---------------- */

const codeOf = (() => {
  const counters: Record<string, number> = {}
  const out: Record<string, string> = {}
  for (const id of ORDER) {
    const n = PLAYBOOK.nodes.find((x) => x.id === id)!
    const c = PHASE[NODE_TYPES[n.kind].phase].code
    counters[c] = (counters[c] ?? 0) + 1
    out[id] = `${c}-${String(counters[c]).padStart(2, '0')}`
  }
  return out
})()

function buildGraph(): { nodes: Node<FlowData>[]; edges: Edge<FlowEdgeData>[] } {
  const verdict = R!.nodeResults.decision ? R!.nodeResults.verdict.verdict : undefined
  const nodes: Node<FlowData>[] = PLAYBOOK.nodes.map((n) => {
    const data: FlowData = { pnode: n, code: codeOf[n.id], summary: SUMMARY[n.id] ?? n.label }
    if (n.kind === 'humanVerdict') data.marker = 'human'
    if (n.kind === 'aiTriage') { data.marker = 'advisory'; data.extra = `${CASE.cachedAi!.label} ${CASE.cachedAi!.score.toFixed(2)}` }
    if (n.kind === 'decision') {
      data.branches = (['malicious', 'suspicious', 'benign'] as const).map((b) => ({
        id: b, label: b[0].toUpperCase() + b.slice(1), taken: verdict === b,
      }))
    }
    if (n.id === 'lessons') data.targets = [{ id: 't', position: Position.Left, top: HANDLE_Y }, { id: 't-benign', position: Position.Top }]
    return { id: n.id, type: 'flow', position: { x: POS[n.id][0], y: POS[n.id][1] }, data, selected: n.id === 'contain' }
  })
  const onPath = new Map(R!.path.filter((s) => s.viaEdgeId).map((s) => [s.viaEdgeId!, s.nodeId]))
  const edges: Edge<FlowEdgeData>[] = PLAYBOOK.edges.map((e) => {
    let look: EdgeLook
    const target = onPath.get(e.id)
    if (target) {
      const l = nodeLook(target).look
      look = l === 'running' ? 'active' : l === 'waiting' ? 'idle' : 'traversed'
    } else {
      const src = nodeLook(e.source).look
      look = src === 'running' || src === 'waiting' ? 'idle' : 'not-taken'
    }
    const edge: Edge<FlowEdgeData> = { id: e.id, source: e.source, target: e.target, type: 'flow', data: { look } }
    if (e.branch) edge.sourceHandle = e.branch
    if (e.source === 'decision' && e.target === 'contain') edge.data!.offset = e.branch === 'malicious' ? 16 : 28
    if (e.id === 'e-decision-lessons-benign') { edge.targetHandle = 't-benign'; edge.data!.offset = 44 }
    if (e.source === 'ai' && e.target === 'verdict') edge.data!.label = 'Advisory input'
    return edge
  })
  // Draw quiet edges first so the travelled path sits on top where routes share a segment.
  const rank: Record<EdgeLook, number> = { 'not-taken': 0, idle: 1, traversed: 2, active: 3 }
  edges.sort((a, b) => rank[a.data!.look] - rank[b.data!.look])
  return { nodes, edges }
}

/* ---------------- top bar (A8) ---------------- */

function StateChip() {
  const state = isComplete ? 'Complete' : 'Running'
  return (
    <span className={`inline-flex h-6 items-center gap-1.5 rounded-[var(--pf-radius-control)] border px-2 ${bandLabel} ${isComplete ? 'border-line-strong text-ink' : 'border-running text-running'}`}>
      <span className={`size-1.5 rounded-[1px] ${isComplete ? 'bg-ink' : 'bg-running'}`} />{state}
    </span>
  )
}

function FauxSelect({ children, w }: { children: ReactNode; w: string }) {
  return (
    <span className={`inline-flex h-7 ${w} items-center justify-between gap-1 rounded-[var(--pf-radius-control)] border border-line-strong bg-raised px-2 text-xs text-ink`}>
      {children}<ChevronDown size={13} className="text-ink-3" aria-hidden />
    </span>
  )
}

function TopBar() {
  const clock = isComplete ? LAST_EVENT : CLOCK
  return (
    <header className="flex h-[var(--pf-topbar-h)] shrink-0 items-center gap-4 border-b border-line px-3">
      <div className="flex shrink-0 items-center gap-3">
        <span className="text-lg font-bold tracking-[-0.01em] [font-stretch:var(--pf-stretch-condensed)]">PhishFlow</span>
        <span className="h-5 w-px bg-line" />
        <span className="flex flex-col leading-none">
          <span className="text-2xs text-ink-3">Case · {CASE.title}</span>
          <span className="mt-0.5 text-sm font-semibold text-ink">{PLAYBOOK.name}</span>
        </span>
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5">
        {isComplete ? <Button size="sm"><RotateCcw />Replay again</Button> : <Button size="sm"><Pause />Pause</Button>}
        <Button size="sm" variant="secondary"><StepForward />Step</Button>
        <Button size="sm" variant="ghost"><RotateCcw />Reset</Button>
        <FauxSelect w="w-[58px]"><span className="font-mono">1×</span></FauxSelect>
        <span className="mx-1.5 w-[64px] text-center font-mono text-lg font-medium text-signal">{t3(clock)}</span>
        <StateChip />
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <span className="mr-1 flex h-7 items-center gap-1.5 rounded-[var(--pf-radius-control)] border border-line px-2 text-xs text-ink-2">
          <span className="size-1.5 rounded-full bg-neutral" />AI · Cached
        </span>
        <FauxSelect w="w-[132px]"><span>Assume breach</span></FauxSelect>
        <Button size="sm" variant="ghost" className="text-ink-2"><Columns2 />Compare</Button>
        <span className="mx-1 h-5 w-px bg-line" />
        <Button size="icon-sm" variant="ghost" aria-label="Save playbook" className="text-ink-2"><Save /></Button>
        <Button size="icon-sm" variant="ghost" aria-label="Load playbook" className="text-ink-2"><FolderOpen /></Button>
        <Button size="sm" variant="ghost" className="text-ink-2"><FileDown />Export SOP</Button>
      </div>
    </header>
  )
}

/* ---------------- attack-chain strip (A6) ---------------- */

const STEP_SHORT: Record<string, string> = {
  delivered: 'Email delivered', click: 'User clicks link', credentialsEntered: 'Credentials entered',
  attackerLogin: 'Attacker logs in', mailboxCollection: 'Mailbox collected',
}
const STEP_NOUN: Record<string, string> = {
  delivered: 'Delivery', click: 'Link click', credentialsEntered: 'Credential entry',
  attackerLogin: 'Attacker login', mailboxCollection: 'Mailbox collection',
}

function controlTime(k: ControlId): number | null {
  const times = Object.values(R!.nodeResults).filter((r) => r.controls.includes(k) && r.endMin !== null).map((r) => r.endMin!)
  return times.length ? Math.min(...times) : null
}

function OutcomeCell() {
  if (isComplete && R!.outcome.kind === 'stopped' && preventedEvent) {
    const step = CASE.attackChain.find((s) => s.id === preventedEvent.stepId)!
    const hit = step.preventedBy.filter((k) => (controlTime(k) ?? Infinity) <= preventedEvent.tMin)
    const at = Math.min(...hit.map((k) => controlTime(k)!))
    return (
      <div className="flex w-[340px] shrink-0 items-center gap-3 bg-caught-wash px-3" style={{ boxShadow: 'inset 0 -2px 0 var(--pf-status-caught-line)' }}>
        <span className="text-xl font-bold uppercase tracking-[0.02em] text-caught [font-stretch:var(--pf-stretch-wide)]">Stopped</span>
        <span className="flex min-w-0 flex-col text-xs leading-4">
          <span className="text-ink">{hit.map((k) => CONTROL_LABEL[k]).join(' + ')} <span className="font-mono text-ink-2">{t(at)}</span></span>
          <span className="text-ink-2">{STEP_NOUN[step.id]} blocked <span className="font-mono">{t(preventedEvent.tMin)}</span></span>
        </span>
      </div>
    )
  }
  if (isComplete) {
    return (
      <div className="flex w-[340px] shrink-0 items-center gap-3 bg-missed-wash px-3" style={{ boxShadow: 'inset 0 -2px 0 var(--pf-status-missed-line)' }}>
        <span className="text-xl font-bold uppercase text-missed [font-stretch:var(--pf-stretch-wide)]">Breach</span>
        <span className="text-xs text-ink">{R!.outcome.reason}</span>
      </div>
    )
  }
  const next = CASE.attackChain.find((s) => STEP_AT[s.id] > CLOCK)
  // Controls already in place that could stop the next step (facts up to the clock, no spoiler).
  const live = (next?.preventedBy ?? []).map((k) => [k, controlTime(k)] as const)
    .filter(([, v]) => v !== null && v <= CLOCK)
  return (
    <div className="flex w-[340px] shrink-0 flex-col justify-center bg-shell px-3" style={{ boxShadow: 'inset 0 -2px 0 var(--pf-running)' }}>
      <span className={`${bandLabel} text-running`}>In play · next attack step</span>
      <span className="text-xs font-semibold text-ink">
        {next ? <>{STEP_NOUN[next.id]} due <span className="font-mono font-normal">{t(STEP_AT[next.id])}</span></> : 'No further attack steps'}
      </span>
      {live.length > 0 && (
        <span className="text-xs text-ink-2">
          {live.map(([k]) => CONTROL_LABEL[k]).join(' + ')} in place since <span className="font-mono">{t(Math.min(...live.map(([, v]) => v!)))}</span>
        </span>
      )}
    </div>
  )
}

function AttackStrip() {
  return (
    <div className="flex h-[var(--pf-strip-h)] shrink-0 items-stretch gap-px border-b border-line bg-line">
      <div className="flex w-[124px] shrink-0 flex-col justify-center bg-shell px-3">
        <span className={`${bandLabel} text-ink-2`}>Attack chain</span>
        <span className="text-xs text-ink-3">{scenario.id === 'assume-breach' ? 'Assume breach' : 'Historical'}</span>
      </div>
      {CASE.attackChain.map((s) => {
        const look = stepLook(s.id)
        const pending = look === 'pending'
        const css = pending ? null : STATUS[look].css
        const dim = look === 'not-reached' || pending
        return (
          <div key={s.id} className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-2.5"
            style={{ background: dim ? 'var(--pf-surface-shell)' : `var(--pf-status-${css}-wash)`, boxShadow: `inset 0 -2px 0 ${pending ? 'var(--pf-border-strong)' : `var(--pf-status-${css}-line)`}` }}>
            <div className="flex items-center gap-1.5">
              {pending ? <Hourglass size={13} className="text-ink-3" aria-hidden /> : <Glyph status={look} />}
              <span className="font-mono text-2xs" style={{ color: pending ? 'var(--pf-text-tertiary)' : `var(--pf-status-${css})` }}>{s.attackId}</span>
              <span className="ml-auto font-mono text-2xs text-ink-2">{pending ? `due ${t(STEP_AT[s.id])}` : t(STEP_AT[s.id])}</span>
            </div>
            <span className={`truncate text-xs font-semibold ${dim ? 'text-ink-3' : 'text-ink'}`}>{STEP_SHORT[s.id] ?? s.label}</span>
          </div>
        )
      })}
      <OutcomeCell />
    </div>
  )
}

/* ---------------- palette (A2) ---------------- */

const PHASE_ORDER: NistPhase[] = ['detection-analysis', 'containment-eradication-recovery', 'post-incident']
const KINDS_BY_PHASE = PHASE_ORDER.map((ph) => ({ ph, kinds: Object.values(NODE_TYPES).filter((d) => d.phase === ph) }))

function Palette() {
  if (!PALETTE_OPEN) {
    return (
      <aside className="flex w-[var(--pf-palette-w-collapsed)] shrink-0 flex-col items-center gap-1 border-r border-line py-2">
        <Button size="icon-sm" variant="ghost" aria-label="Expand step palette" className="text-ink-2"><PanelLeftOpen /></Button>
        {KINDS_BY_PHASE.map(({ ph, kinds }) => (
          <div key={ph} className="mt-2 flex w-full flex-col items-center gap-0.5 border-t pt-1.5" style={{ borderColor: `var(--pf-phase-${PHASE[ph].css}-line)` }}>
            <span className="font-mono text-2xs font-semibold" style={{ color: `var(--pf-phase-${PHASE[ph].css})` }}>{PHASE[ph].code}</span>
            {kinds.map((d) => {
              const I = KIND_ICON[d.kind]
              return <Button key={d.kind} size="icon-sm" variant="ghost" aria-label={d.title} className="text-ink-2"><I /></Button>
            })}
          </div>
        ))}
      </aside>
    )
  }
  return (
    <aside className="flex w-[var(--pf-palette-w)] shrink-0 flex-col border-r border-line">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-line pr-1 pl-3">
        <span className="text-sm font-semibold">Steps</span>
        <Button size="icon-sm" variant="ghost" aria-label="Collapse step palette" className="text-ink-2"><PanelLeftClose /></Button>
      </div>
      <div className="flex flex-col gap-3 p-2">
        {KINDS_BY_PHASE.map(({ ph, kinds }) => (
          <section key={ph}>
            <h3 className={`mb-1 flex h-[22px] items-center rounded-[var(--pf-radius-cell)] px-2 ${bandLabel}`}
              style={{ background: `var(--pf-phase-${PHASE[ph].css}-wash)`, color: `var(--pf-phase-${PHASE[ph].css})`, borderBottom: `1px solid var(--pf-phase-${PHASE[ph].css}-line)` }}>
              {PHASE[ph].short}
            </h3>
            <div className="flex flex-col gap-0.5">
              {kinds.map((d) => {
                const I = KIND_ICON[d.kind]
                return (
                  <div key={d.kind} className="flex h-8 items-center gap-2 rounded-[var(--pf-radius-control)] border border-line bg-raised px-2 text-sm hover:bg-hover">
                    <I size={15} strokeWidth={1.75} className="text-ink-2" aria-hidden />
                    <span className="text-ink">{d.title}</span>
                    <span className="ml-auto font-mono text-2xs text-ink-3">{d.defaultDurationMin}m</span>
                  </div>
                )
              })}
            </div>
          </section>
        ))}
        <p className="px-1 text-xs text-ink-3">Drag a step onto the canvas.</p>
      </div>
    </aside>
  )
}

/* ---------------- inspector (A7): the Containment node ---------------- */

function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="border-b border-line px-3 py-2.5">
      <h3 className={`mb-1.5 flex items-center justify-between ${bandLabel} text-ink-2`}>{title}{right}</h3>
      {children}
    </section>
  )
}

function Inspector() {
  const node = PLAYBOOK.nodes.find((n) => n.id === 'contain')!
  const res = R!.nodeResults.contain
  const def = NODE_TYPES[node.kind]
  const P = PHASE[def.phase]
  const { look, pendingDecision } = nodeLook('contain')
  const controls = ([['resetCredentials', 'credentialsReset'], ['revokeSessions', 'sessionsRevoked'], ['enforceMfa', 'mfaEnforced'],
    ['blockDomain', 'domainBlocked'], ['purgeEmail', 'emailPurged']] as const)
  const raced = CASE.attackChain.filter((s) => s.preventedBy.some((k) => res.controls.includes(k)))
  const upstream = ['headers', 'urls', 'ai'].flatMap((id) => R!.nodeResults[id].evidence)
  const source = CASE.sources.find((s) => s.url.includes('p3isys'))
  const done = res.endMin!
  return (
    <aside className="flex w-[var(--pf-inspector-w)] shrink-0 flex-col overflow-hidden border-l border-line">
      <div className={`flex h-[22px] shrink-0 items-center justify-between px-3 ${bandLabel}`}
        style={{ background: `var(--pf-phase-${P.css}-wash)`, color: `var(--pf-phase-${P.css})`, borderBottom: `1px solid var(--pf-phase-${P.css}-line)` }}>
        <span>{P.full}</span><span className="font-mono font-medium normal-case tracking-normal text-ink-3">{codeOf.contain}</span>
      </div>
      <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
        <LockKeyhole size={18} strokeWidth={1.75} className="text-ink-2" aria-hidden />
        <div className="flex flex-col">
          <span className="text-lg font-semibold">{node.label}</span>
          <span className="text-xs text-ink-3">{def.description}</span>
        </div>
      </div>

      <Section title="Config" right={<span className="font-mono text-2xs font-normal normal-case tracking-normal text-ink-3">{node.durationMin} min</span>}>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1">
          {controls.map(([cfg, id]) => (
            <label key={cfg} className="flex h-6 items-center gap-2 text-xs text-ink">
              <Switch size="sm" checked={node.config[cfg] === true} aria-label={CONTROL_LABEL[id]} />{CONTROL_LABEL[id]}
            </label>
          ))}
        </div>
      </Section>

      <Section title="Result">
        {look === 'running' || look === 'waiting'
          ? <span className="text-xs text-ink-3">No result yet</span>
          : (
            <div className="flex flex-col gap-1">
              <span className={`inline-flex w-fit items-center gap-1.5 rounded-[var(--pf-radius-cell)] px-1.5 py-0.5 ${bandLabel} font-bold`}
                style={{ background: `var(--pf-status-${STATUS[look].css}-wash)`, color: `var(--pf-status-${STATUS[look].css})`, border: `1px solid var(--pf-status-${STATUS[look].css}-line)` }}>
                <Glyph status={look} size={12} />{STATUS[look].label}
              </span>
              <span className="text-xs text-ink-2">
                {pendingDecision !== null
                  ? <>Controls are live. The result is decided when the attacker tries to log in at <span className="font-mono">{t(pendingDecision)}</span>.</>
                  : <>{controlText(res.note)}. {R!.outcome.reason}.</>}
              </span>
            </div>
          )}
      </Section>

      <Section title="Timing">
        <div className="mb-1.5 flex items-center gap-2 font-mono text-xs text-ink">
          <span>Start {t(res.startMin!)}</span><span className="text-ink-3">→</span><span>Done {t(done)}</span>
          <span className="ml-auto text-ink-3">{effectiveDuration(node)} min</span>
        </div>
        <div className="flex flex-col">
          {raced.map((s) => {
            const at = STEP_AT[s.id]
            const ev = stepEvent(s.id)
            const margin = at - done
            const future = at > CLOCK
            const neverRan = !ev && isComplete
            const tone = future || neverRan ? 'var(--pf-text-secondary)' : margin >= 0 ? 'var(--pf-status-caught)' : 'var(--pf-status-too-late)'
            return (
              <div key={s.id} className="grid h-[22px] grid-cols-[1fr_auto] items-center gap-2 border-t border-line/60 text-xs">
                <span className="truncate text-ink-2">{s.label} <span className="font-mono text-ink-3">{future ? `due ${t(at)}` : t(at)}</span></span>
                <span className="flex items-center gap-1 font-mono text-2xs" style={{ color: tone }}>
                  {!future && !neverRan && (margin >= 0 ? <ShieldCheck size={12} aria-hidden /> : <ClockAlert size={12} aria-hidden />)}
                  {margin >= 0 ? `${margin} min to spare` : `${-margin} min too late`}{neverRan ? ' · never ran' : ''}
                </span>
              </div>
            )
          })}
        </div>
      </Section>

      <Section title="Evidence behind the verdict" right={<span className="font-mono text-2xs font-normal normal-case tracking-normal text-ink-3">strength 1.00</span>}>
        <ul className="flex flex-col gap-1">
          {upstream.map((e, i) => (
            <li key={i} className="grid grid-cols-[1fr_auto] items-start gap-2 text-xs">
              <span className="break-words text-ink">{controlText(e.text)}</span>
              <span className="flex items-center gap-1.5">
                <span className="font-mono text-2xs text-ink-2">{e.weight.toFixed(2)}</span>
                <span className={`rounded-[var(--pf-radius-cell)] border px-1 text-2xs ${e.provenance === 'sourced' ? 'border-phase-da-line text-phase-da' : 'border-line-strong text-ink-3'}`}>
                  {e.provenance === 'sourced' ? 'sourced' : 'recon.'}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Provenance">
        <p className="text-xs text-ink-2">
          <span className="text-phase-da">Sourced</span> facts cite public reporting: {source?.title.replace(/:.*/, '')} ({new URL(source!.url).hostname}).
          {' '}<span className="text-ink">Reconstructed for simulation</span> values fill gaps in the record.
        </p>
      </Section>
    </aside>
  )
}

/* ---------------- timeline (A9) ---------------- */

function Timeline() {
  const shown = R!.events.filter((e) => e.tMin <= CLOCK)
  const rows = shown.slice(-(isComplete ? 8 : 7))
  const running = !isComplete ? Object.entries(R!.nodeResults).find(([id]) => nodeLook(id).look === 'running') : undefined
  return (
    <section className="flex h-[var(--pf-timeline-h)] shrink-0 flex-col border-t border-line bg-shell">
      <header className="flex h-8 shrink-0 items-center gap-2 border-b border-line px-3">
        <ChevronDown size={14} className="text-ink-3" aria-hidden />
        <h2 className="text-xs font-semibold text-ink">Incident timeline</h2>
        <span className="text-xs text-ink-3">{shown.length} events · case clock, minutes from delivery</span>
        <span className="ml-auto text-xs text-ink-3">Following latest</span>
      </header>
      <ol className="min-h-0 flex-1 overflow-hidden">
        {rows.map((e, i) => {
          const node = e.nodeId ? PLAYBOOK.nodes.find((n) => n.id === e.nodeId) : undefined
          const phase = node ? NODE_TYPES[node.kind].phase : undefined
          const step = e.stepId ? CASE.attackChain.find((s) => s.id === e.stepId) : undefined
          const status: NodeStatus = e.side === 'defence' ? e.status as NodeStatus
            : e.status === 'prevented' ? 'caught' : step && step.preventedBy.length === 0 ? 'neutral' : 'missed'
          const selected = e.nodeId === 'contain'
          return (
            <li key={i} className={`grid h-[var(--pf-timeline-row-h)] grid-cols-[56px_92px_1fr_80px_100px] items-center gap-2 border-b border-line/60 px-3 text-xs`}
              style={selected ? { background: 'var(--pf-accent-wash)' } : undefined}>
              <span className="font-mono text-ink-2">{t3(e.tMin)}</span>
              <span className={`flex items-center gap-1.5 ${bandLabel}`} style={{ color: phase ? `var(--pf-phase-${PHASE[phase].css})` : 'var(--pf-text-secondary)' }}>
                {e.side === 'attack' ? <Crosshair size={12} aria-hidden /> : <span className="size-2 rounded-[1px]" style={{ background: `var(--pf-phase-${PHASE[phase!].css})` }} />}
                {e.side === 'attack' ? 'Attack' : `Defence ${PHASE[phase!].code}`}
              </span>
              <span className="truncate text-ink">{controlText(e.text)}</span>
              <span className="font-mono text-2xs text-ink-3">{e.attackId ?? (node ? codeOf[node.id] : '')}</span>
              <span className={`flex items-center gap-1 ${bandLabel}`} style={{ color: `var(--pf-status-${STATUS[status].css})` }}>
                <Glyph status={status} size={12} />{STATUS[status].label}
              </span>
            </li>
          )
        })}
        {running && (
          <li className="grid h-[var(--pf-timeline-row-h)] grid-cols-[56px_92px_1fr_80px_100px] items-center gap-2 px-3 text-xs text-running">
            <span className="font-mono">{t3(CLOCK)}</span>
            <span className={`flex items-center gap-1.5 ${bandLabel}`}><Timer size={12} aria-hidden />Now</span>
            <span className="truncate">{PLAYBOOK.nodes.find((n) => n.id === running[0])!.label} running until {t(running[1].endMin!)}</span>
            <span className="font-mono text-2xs">{codeOf[running[0]]}</span>
            <span />
          </li>
        )}
      </ol>
    </section>
  )
}

/* ---------------- page ---------------- */

const nodeTypes = { flow: FlowNode }
const edgeTypes = { flow: FlowEdge }

export function LayoutPreview() {
  if (!R) return <pre className="p-6 text-missed">{JSON.stringify((SIM as Exclude<typeof SIM, ReplayResult>).issues, null, 2)}</pre>
  const { nodes, edges } = buildGraph()
  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-shell text-ink">
      <TopBar />
      <AttackStrip />
      <div className="flex min-h-0 flex-1">
        <Palette />
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <ReactFlow
              defaultNodes={nodes} defaultEdges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} colorMode="dark"
              fitView fitViewOptions={{ minZoom: 1, maxZoom: 1, padding: { top: '28px', bottom: '72px', left: '16px', right: '16px' } }}
              minZoom={0.85} nodesConnectable={false} attributionPosition="top-right"
            >
              <Background variant={BackgroundVariant.Dots} gap={16} size={1.25} />
              <Controls orientation="horizontal" showInteractive={false} />
              <MiniMap pannable zoomable nodeBorderRadius={2} style={{ width: 120, height: 60 }}
                nodeColor={(n) => {
                  const l = nodeLook(n.id).look
                  const v = l === 'running' ? '--pf-running' : l === 'waiting' ? '--pf-border-strong' : `--pf-status-${STATUS[l].css}-line`
                  return getComputedStyle(document.documentElement).getPropertyValue(v).trim()
                }} nodeStrokeColor="transparent" />
            </ReactFlow>
          </div>
          <Timeline />
        </main>
        <Inspector />
      </div>
    </div>
  )
}
