// TEMPORARY static layout preview of the finished dashboard (Task 9 refinements, rounds 1 and 2).
// Kept as the visual reference for Tasks 10-12 (ruling R20); removed in Task 14. Query params (all optional):
//   ?layout                       running, case clock T+105, palette collapsed, Containment selected
//   &clock=<min>|complete         case clock (complete = the last engine event)
//   &state=ready|running|paused|complete
//   &palette=open                 expanded step palette
//   &name=long                    long playbook name (truncation check)
//   &select=<nodeId>              inspector subject (contain, notify, verdict, urls, headers, ai, ...)
//   &evidence=open                expand the collapsible evidence section in the inspector
// Every time, status, lead time and countdown below is derived from the real simulate() result for the
// improved playbook in the assume-breach scenario, gated by the preview's case clock.
import type { ComponentType, CSSProperties, ReactNode } from 'react'
import {
  BaseEdge, Background, BackgroundVariant, Controls, EdgeLabelRenderer, Handle, MiniMap, Position, ReactFlow,
  type Edge, type EdgeProps, type Node, type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  Check, ChevronDown, ChevronRight, CircleDashed, CircleMinus, ClockAlert, Columns2, Crosshair, FileSearch, FileText, Gauge,
  Hourglass, Inbox, Info, Link2, LockKeyhole, Megaphone, NotebookPen, PanelLeftClose, PanelLeftOpen, Pause, Play,
  RotateCcw, ShieldCheck, ShieldX, Split, StepForward, Timer, UserCheck, UserRoundCheck, type LucideProps,
} from 'lucide-react'
import { Button } from '@/ui/components/ui/button'
import { Switch } from '@/ui/components/ui/switch'
import { simulate, CONTROL_LABEL, type ReplayResult, type TimelineEvent } from '@/domain/replay'
import { NODE_TYPES } from '@/domain/nodeTypes'
import { effectiveDuration } from '@/domain/evaluators'
import { combineEvidence } from '@/domain/evidence'
import type { AttackStep, CaseFile, ControlId, NistPhase, NodeKind, NodeStatus, Playbook, PlaybookNode } from '@/domain/types'
import caseJson from '@/cases/podesta-2016.json'
import playbookJson from '@/playbooks/improved-credential-phish.json'

type Icon = ComponentType<LucideProps>

/* ================= inputs ================= */

const q = new URLSearchParams(window.location.search)
const SCENARIO = 'assume-breach'
const CASE = caseJson as unknown as CaseFile
const PLAYBOOK = playbookJson as unknown as Playbook
const SIM = simulate(PLAYBOOK, CASE, SCENARIO, CASE.cachedAi!)
const R = SIM.ok ? SIM : null

const LAST_EVENT = R ? Math.max(...R.events.map((e) => e.tMin)) : 0
type RunState = 'ready' | 'running' | 'paused' | 'complete'
const RUN: RunState = (() => {
  const s = q.get('state')
  if (s === 'ready' || s === 'running' || s === 'paused' || s === 'complete') return s
  const c = q.get('clock')
  return c === 'complete' || (c !== null && Number(c) >= LAST_EVENT) ? 'complete' : 'running'
})()
/** The case clock. Ready = nothing has happened on screen yet. */
const CLOCK = RUN === 'complete' ? LAST_EVENT : RUN === 'ready' ? -1 : Number(q.get('clock') ?? 105)
const isComplete = RUN === 'complete'
const PALETTE_OPEN = q.get('palette') === 'open'
const SELECT = PLAYBOOK.nodes.some((n) => n.id === q.get('select')) ? q.get('select')! : 'contain'
const EVIDENCE_OPEN = q.get('evidence') === 'open'
const PLAYBOOK_NAME = q.get('name') === 'long'
  ? 'Improved credential-phish playbook (assume-breach drill, revised after the Q3 tabletop review)'
  : PLAYBOOK.name

/* ================= vocabulary ================= */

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
/** Attack-step names for the strip (short) and for countdowns (the event as a noun). */
const STEP_SHORT: Record<string, string> = {
  delivered: 'Email delivered', click: 'User clicks link', credentialsEntered: 'Credentials entered',
  attackerLogin: 'Attacker logs in', mailboxCollection: 'Mailbox collected',
}
/** Past-tense label for a step the defence prevented (strip, resolved state). */
const STEP_BLOCKED: Record<string, string> = {
  delivered: 'Delivery blocked', click: 'Click prevented', credentialsEntered: 'Entry blocked',
  attackerLogin: 'Login blocked', mailboxCollection: 'Collection blocked',
}
const STEP_EVENT: Record<string, string> = {
  delivered: 'Delivery', click: 'Link click', credentialsEntered: 'Credential entry',
  attackerLogin: 'Login attempt', mailboxCollection: 'Mailbox collection',
}
const t = (m: number) => `T+${m}`
const t3 = (m: number) => `T+${String(Math.max(0, m)).padStart(3, '0')}`
const mins = (m: number) => `${m} min`
const labels = (ks: ControlId[]) => ks.map((k) => CONTROL_LABEL[k]).join(', ')
const controlText = (s: string) =>
  s.replace(/\b(userWarned|credentialsReset|sessionsRevoked|mfaEnforced|domainBlocked|emailPurged)\b/g,
    (k) => CONTROL_LABEL[k as ControlId])
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

const bandLabel = 'text-2xs font-semibold uppercase tracking-[var(--pf-tracking-label)] [font-stretch:var(--pf-stretch-condensed)]'

/* ================= replay facts, derived from the engine and gated by the clock ================= */

const nodeById = (id: string) => PLAYBOOK.nodes.find((n) => n.id === id)!
const stepById = (id: string) => CASE.attackChain.find((s) => s.id === id)!
const attackEvents = R ? R.events.filter((e) => e.side === 'attack') : []
const stepEvent = (id: string) => attackEvents.find((e) => e.stepId === id)
/** The event that stopped the chain, if any (engine output). */
const stopEvent = attackEvents.find((e) => e.status === 'prevented')

/**
 * When an attack step runs on the case clock. Uses the engine's event time; a step the engine never reached
 * (the chain stopped earlier) falls back to the case schedule, the same rule the engine applies
 * (click time + afterClickMin). Null if it can never run (the click never happened).
 */
function stepAt(id: string): number | null {
  const ev = stepEvent(id)
  if (ev) return ev.tMin
  const click = stepEvent('click')
  if (!click || click.status !== 'happened') return null
  return click.tMin + (stepById(id).afterClickMin ?? 0)
}
const shown = (tMin: number) => tMin <= CLOCK
/** Once the clock passes the event that stopped the chain, no later attack step can still come. */
const chainOver = () => isComplete || (stopEvent !== undefined && shown(stopEvent.tMin))

/** Steps whose preventedBy list includes one of these controls. */
const racedSteps = (controls: ControlId[]) =>
  CASE.attackChain.filter((s) => s.preventedBy.some((k) => controls.includes(k)))

type Decider = { at: number; stepId: string | null }
/**
 * When a node's result becomes known on the case clock (rule 2: execution state != result state).
 * - no controls: when the node finishes
 * - caught: when the attack step it blocked is attempted
 * - too late: the step it needed to beat already happened, so when the node finishes
 * - anything else with controls: once the attack side has settled
 */
function decider(id: string): Decider {
  const r = R!.nodeResults[id]
  const end = r.endMin ?? Number.POSITIVE_INFINITY
  if (r.controls.length === 0) return { at: end, stepId: null }
  if (r.status === 'caught' && stopEvent) return { at: Math.max(end, stopEvent.tMin), stepId: stopEvent.stepId! }
  if (r.status === 'too-late') {
    const h = attackEvents.find((e) => e.status === 'happened' && e.tMin < end
      && stepById(e.stepId!).preventedBy.some((k) => r.controls.includes(k)))
    return { at: end, stepId: h?.stepId ?? null }
  }
  return { at: Math.max(end, LAST_EVENT), stepId: null }
}

type NodeLook = NodeStatus | 'waiting' | 'running' | 'pending'
function nodeLook(id: string): NodeLook {
  const r = R!.nodeResults[id]
  if (r.startMin === null || r.endMin === null) return isComplete ? 'not-reached' : 'waiting'
  if (CLOCK < r.startMin) return 'waiting'
  if (CLOCK < r.endMin) return 'running'
  if (CLOCK < decider(id).at) return 'pending'
  return r.status
}
const resolved = (l: NodeLook) => l !== 'waiting' && l !== 'running' && l !== 'pending'

type StepLook = NodeStatus | 'scheduled'
function stepLook(s: AttackStep): StepLook {
  const ev = stepEvent(s.id)
  if (!ev) return isComplete ? 'not-reached' : 'scheduled'
  if (!shown(ev.tMin)) return 'scheduled'
  if (ev.status === 'prevented') return 'caught'
  return s.preventedBy.length === 0 ? 'neutral' : 'missed'
}

/** The first attack step still ahead of the clock (the strip's next-attack box). */
function nextStep(): { step: AttackStep; at: number } | null {
  if (chainOver()) return null
  for (const s of CASE.attackChain) {
    const at = stepAt(s.id)
    if (at !== null && at > CLOCK) return { step: s, at }
  }
  return null
}

/** Too-late explanation for a node (rule 3), from the engine's preventedBy and step times. */
function tooLateFacts(id: string) {
  const r = R!.nodeResults[id]
  const end = r.endMin!
  const past = attackEvents.filter((e) => e.status === 'happened' && e.tMin < end)
  const missed = past.filter((e) => stepById(e.stepId!).preventedBy.some((k) => r.controls.includes(k)))
  const alsoDone = past.filter((e) => !missed.includes(e) && stepById(e.stepId!).preventedBy.length > 0)
  const still = CASE.attackChain
    .map((s) => ({ s, at: stepAt(s.id) }))
    .find(({ s, at }) => at !== null && at >= end && s.preventedBy.length > 0)
  return { end, missed, alsoDone, still }
}

/* ================= canvas layout (3 columns x 3 rows, wrap edges between rows) ================= */

const NODE_W = 216
const NODE_H = 124
const COLS = [0, 320, 640]
const ROWS = [0, 180, 368]
const GRAPH_W = COLS[2] + NODE_W
/** Side handles sit level with the title row, so edges along a row run straight. */
const HANDLE_Y = 38
/** Decision ports: Malicious and Benign leave from the bottom, Suspicious from the right. */
const PORT_X = { malicious: 40, benign: 176 }
const POS: Record<string, [number, number]> = {
  intake: [COLS[0], ROWS[0]], headers: [COLS[1], ROWS[0]], urls: [COLS[2], ROWS[0]],
  ai: [COLS[0], ROWS[1]], verdict: [COLS[1], ROWS[1]], decision: [COLS[2], ROWS[1]],
  contain: [COLS[0], ROWS[2]], notify: [COLS[1], ROWS[2]], lessons: [COLS[2], ROWS[2]],
}
const ORDER = ['intake', 'headers', 'urls', 'ai', 'verdict', 'decision', 'contain', 'notify', 'lessons']

const codeOf = (() => {
  const counters: Record<string, number> = {}
  const out: Record<string, string> = {}
  for (const id of ORDER) {
    const c = PHASE[NODE_TYPES[nodeById(id).kind].phase].code
    counters[c] = (counters[c] ?? 0) + 1
    out[id] = `${c}-${String(counters[c]).padStart(2, '0')}`
  }
  return out
})()

/* ================= node summaries (<= 34 chars, what the node checks or decided) ================= */

const verdictMode = (n: PlaybookNode) =>
  `${n.config.verdictInput === 'free-text' ? 'Free text' : 'Forced choice'} · ${n.config.twoPersonApproval === true ? '2 approvers' : '1 approver'}`

function summary(n: PlaybookNode, look: NodeLook): string {
  const r = R!.nodeResults[n.id]
  const done = resolved(look) || look === 'pending'
  switch (n.kind) {
    case 'reportIntake': return n.config.channel === 'report-button' ? 'User report via report button' : 'Forwarded to IT'
    case 'headerAnalysis': {
      if (!done) return 'Checks SPF · DKIM · DMARC · spoof'
      const auth = r.evidence.map((e) => /^(SPF|DKIM|DMARC) fail$/.exec(e.text)?.[1]).filter(Boolean)
      const spoof = r.evidence.some((e) => e.text.startsWith('Display name')) ? ' · name spoof' : ''
      return auth.length ? `${auth.join(' + ')} fail${spoof}` : 'No header findings'
    }
    case 'urlAnalysis': {
      if (!done) return 'Expand · lookalike · sandbox'
      const look2 = r.evidence.find((e) => e.text.startsWith('Lookalike domain'))
      const tld = look2 ? look2.text.slice(look2.text.lastIndexOf('.')) : ''
      return r.evidence.length ? `bit.ly → lookalike ${tld} domain` : 'No URL findings'
    }
    case 'aiTriage': {
      const ai = CASE.cachedAi!
      return `${ai.provider === 'cached' ? 'Cached' : ai.provider === 'heuristic' ? 'Heuristic' : 'Claude Code'}${ai.model ? ` · ${ai.model}` : ''}`
    }
    case 'humanVerdict': return verdictMode(n)
    case 'decision': {
      if (!done) return 'Routes on the human verdict'
      const via = R!.path.find((p) => p.nodeId !== n.id && PLAYBOOK.edges.find((e) => e.id === p.viaEdgeId)?.source === n.id)
      return via ? `${r.note} → ${nodeById(via.nodeId).label}` : r.note
    }
    case 'containment': {
      const short: Record<string, string> = { resetCredentials: 'reset', revokeSessions: 'revoke', enforceMfa: 'MFA', blockDomain: 'block', purgeEmail: 'purge' }
      const on = Object.keys(short).filter((k) => n.config[k] === true).map((k) => short[k])
      return on.length ? cap(on.join(', ')) : 'No controls enabled'
    }
    case 'userNotification':
      return `${n.config.notifyReporter === true ? 'Notify reporter' : 'No reporter notice'} · ${n.config.orgWideWarning === true ? 'org warning' : 'no org warning'}`
    case 'lessonsLearned': return 'Notes feed the SOP export'
  }
}

/* ================= node ================= */

type Port = { id: string; type: 'source' | 'target'; position: Position; style?: CSSProperties; visible?: boolean; color?: string }
type FlowData = { pnode: PlaybookNode; ports: Port[] }

function Glyph({ status, size = 13 }: { status: NodeStatus; size?: number }) {
  const S = STATUS[status]
  return <S.icon size={size} strokeWidth={2} className="shrink-0" style={{ color: `var(--pf-status-${S.css})` }} aria-hidden />
}

function lineFor(look: NodeLook) {
  if (look === 'running') return 'var(--pf-running)'
  if (look === 'waiting') return 'var(--pf-border-strong)'
  if (look === 'pending') return 'var(--pf-pending-line)'
  return `var(--pf-status-${STATUS[look].css}-line)`
}

function FlowNode({ data, selected }: NodeProps<Node<FlowData>>) {
  const n = data.pnode
  const P = PHASE[NODE_TYPES[n.kind].phase]
  const KindIcon = KIND_ICON[n.kind]
  const look = nodeLook(n.id)
  const r = R!.nodeResults[n.id]
  const ai = CASE.cachedAi!
  return (
    <div className="relative flex flex-col overflow-hidden rounded-[var(--pf-radius-node)] bg-raised"
      style={{ width: NODE_W, height: NODE_H, border: `1px ${look === 'not-reached' ? 'dashed' : 'solid'} ${lineFor(look)}`,
        boxShadow: selected ? 'var(--xy-node-boxshadow-selected)' : undefined }}>
      <div className={`flex h-[22px] shrink-0 items-center justify-between px-2 ${bandLabel}`}
        style={{ background: `var(--pf-phase-${P.css}-wash)`, color: `var(--pf-phase-${P.css})`, borderBottom: `1px solid var(--pf-phase-${P.css}-line)` }}>
        <span>{P.short}</span>
        <span className="font-mono font-medium normal-case tracking-normal text-ink-3">{codeOf[n.id]}</span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col px-2 pt-1.5">
        <div className="flex items-center gap-1.5">
          <KindIcon size={15} strokeWidth={1.75} className="shrink-0 text-ink-2" aria-hidden />
          <span data-measure="node-title" className="text-md font-semibold text-ink">{n.label}</span>
          <span className="ml-auto shrink-0 font-mono text-2xs text-ink-3">{effectiveDuration(n)}m</span>
        </div>
        {(n.kind === 'humanVerdict' || n.kind === 'aiTriage') && (
          <div className="mt-1.5 flex items-center gap-1.5">
            <span className={`inline-flex h-[18px] items-center gap-1 rounded-[var(--pf-radius-cell)] border border-line-strong px-1.5 text-ink ${bandLabel}`}>
              {n.kind === 'humanVerdict' ? <UserRoundCheck size={12} aria-hidden /> : <Info size={12} aria-hidden />}
              {n.kind === 'humanVerdict' ? 'Human gate' : 'Advisory'}
            </span>
            {n.kind === 'aiTriage' && resolved(look) && <span className="font-mono text-2xs text-ink-2">{ai.label} {ai.score.toFixed(2)}</span>}
            {n.kind === 'humanVerdict' && resolved(look) && r.verdict && <span className="text-xs font-semibold text-ink">→ {cap(r.verdict)}</span>}
          </div>
        )}
        <div className="mt-1 text-xs whitespace-nowrap text-ink-2">{summary(n, look)}</div>
        {n.attackTags.length > 0 && (
          <div className="mt-1.5 flex gap-0.5">
            {n.attackTags.map((tag) => (
              <span key={tag} className="rounded-[var(--pf-radius-cell)] bg-overlay px-1 font-mono text-2xs text-ink-3">{tag}</span>
            ))}
          </div>
        )}
      </div>
      <Footer look={look} id={n.id} />
      {data.ports.map((h) => (
        <Handle key={h.id} id={h.id} type={h.type} position={h.position}
          className={h.visible ? '' : '!opacity-0'}
          style={{ ...h.style, ...(h.visible ? { borderColor: h.color, background: 'var(--pf-surface-canvas)' } : {}) }} />
      ))}
    </div>
  )
}

function Footer({ look, id }: { look: NodeLook; id: string }) {
  const r = R!.nodeResults[id]
  if (look === 'running') {
    return (
      <div className="flex h-[24px] shrink-0 items-center gap-1.5 border-t border-running bg-running-wash px-2 text-running">
        <Timer size={13} strokeWidth={2} className="shrink-0" aria-hidden />
        <span className={`${bandLabel} font-bold`}>Running</span>
        <span className="ml-auto font-mono text-2xs">until {t(r.endMin!)}</span>
      </div>
    )
  }
  if (look === 'waiting') {
    return (
      <div className="flex h-[24px] shrink-0 items-center gap-1.5 border-t border-line px-2 text-ink-3">
        <Hourglass size={13} strokeWidth={2} className="shrink-0" aria-hidden />
        <span className={bandLabel}>Waiting</span>
      </div>
    )
  }
  if (look === 'pending') {
    // Rule 2: controls are live, the result waits for the attack step that decides it.
    return (
      <div className="flex h-[24px] shrink-0 items-center gap-1.5 border-t border-pending-line bg-pending-wash px-2 text-pending">
        <Hourglass size={13} strokeWidth={2} className="shrink-0" aria-hidden />
        <span className="text-2xs font-semibold whitespace-nowrap [font-stretch:var(--pf-stretch-condensed)]">Applied · outcome pending</span>
      </div>
    )
  }
  const S = STATUS[look]
  const dim = look === 'not-reached'
  const d = decider(id)
  return (
    <div className="flex h-[24px] shrink-0 items-center gap-1.5 px-2"
      style={{ background: `var(--pf-status-${S.css}-wash)`, borderTop: `1px ${dim ? 'dashed' : 'solid'} var(--pf-status-${S.css}-line)`, color: `var(--pf-status-${S.css})` }}>
      <Glyph status={look} />
      <span className={`${bandLabel} font-bold`}>{S.label}</span>
      {/* Case time of the result: when it became known, never backdated to the control time. */}
      {!dim && r.endMin !== null && <span className="ml-auto font-mono text-2xs">{t(Math.max(r.endMin, d.at))}</span>}
    </div>
  )
}

/* ================= edges: orthogonal routes, arrowheads in the line colour ================= */

type EdgeLook = 'idle' | 'traversed' | 'active' | 'taken' | 'not-taken'
type Route = 'row' | 'wrap' | 'detour'
type FlowEdgeData = { look: EdgeLook; route: Route; label?: string; labelAt?: (pts: Pt[]) => Pt; chip?: 'branch' | 'note' }
type Pt = [number, number]
const EDGE_STYLE: Record<EdgeLook, { stroke: string; width: number; dash?: string }> = {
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

function routePoints(route: Route, s: Pt, tg: Pt): Pt[] {
  if (route === 'row') return [s, tg]
  if (route === 'wrap') {
    const midY = (s[1] + tg[1]) / 2
    return [s, [s[0], midY], [tg[0], midY], tg]
  }
  // detour: leave right, drop below the target row, come back under it and enter from below.
  const out = s[0] + 12, below = tg[1] + 20
  return [s, [out, s[1]], [out, below], [tg[0], below], tg]
}

function FlowEdge(p: EdgeProps<Edge<FlowEdgeData>>) {
  const d = p.data!
  const s = EDGE_STYLE[d.look]
  const pts = routePoints(d.route, [p.sourceX, p.sourceY], [p.targetX, p.targetY])
  const [mx, my] = midpoint(pts)
  const lab = d.labelAt ? d.labelAt(pts) : [mx, my]
  const taken = d.look === 'taken' || d.look === 'active'
  return (
    <>
      <BaseEdge id={p.id} path={roundedPath(pts)} style={{ stroke: s.stroke, strokeWidth: s.width, strokeDasharray: s.dash }} />
      <polygon points={arrow([p.targetX, p.targetY], p.targetPosition)} style={{ fill: s.stroke }} />
      {d.look === 'active' && (
        <rect x={mx - 5} y={my - 5} width={10} height={10} rx={1.5} style={{ fill: 'var(--pf-accent)', stroke: 'var(--pf-surface-canvas)', strokeWidth: 2 }} />
      )}
      {d.label && (
        <EdgeLabelRenderer>
          <div data-measure="edge-label"
            className={`nodrag nopan absolute flex h-[18px] items-center gap-1 rounded-[var(--pf-radius-cell)] bg-canvas px-1.5 text-2xs whitespace-nowrap ${
              d.chip === 'branch' ? (taken ? 'font-semibold text-signal' : 'text-ink-3') : 'text-ink-2'}`}
            style={{ transform: `translate(-50%, -50%) translate(${lab[0]}px, ${lab[1]}px)`,
              border: `1px ${d.look === 'not-taken' ? 'dashed' : 'solid'} ${d.chip === 'branch' ? s.stroke : 'var(--pf-border-subtle)'}` }}>
            {d.chip === 'note' && <Info size={11} aria-hidden />}
            {d.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

/* ================= graph from the playbook + simulate() ================= */

function buildGraph(): { nodes: Node<FlowData>[]; edges: Edge<FlowEdgeData>[] } {
  const onPath = new Map(R!.path.filter((s) => s.viaEdgeId).map((s) => [s.viaEdgeId!, s.nodeId]))
  const lookOf = (e: Playbook['edges'][number]): EdgeLook => {
    const target = onPath.get(e.id)
    if (target) {
      const l = nodeLook(target)
      if (l === 'running') return 'active'
      if (l === 'waiting') return 'idle'
      return e.branch ? 'taken' : 'traversed'
    }
    const src = nodeLook(e.source)
    return src === 'running' || src === 'waiting' ? 'idle' : 'not-taken'
  }
  const portColor = (b: string) => {
    const e = PLAYBOOK.edges.find((x) => x.source === 'decision' && x.branch === b)
    return e ? EDGE_STYLE[lookOf(e)].stroke : 'var(--pf-border-strong)'
  }
  const side = (id: string, type: 'source' | 'target'): Port =>
    ({ id, type, position: type === 'source' ? Position.Right : Position.Left, style: { top: HANDLE_Y } })
  const PORTS: Record<string, Port[]> = {
    intake: [side('s', 'source')],
    headers: [side('t', 'target'), side('s', 'source')],
    urls: [side('t', 'target'), { id: 'sb', type: 'source', position: Position.Bottom }],
    ai: [{ id: 'tt', type: 'target', position: Position.Top }, side('s', 'source')],
    verdict: [side('t', 'target'), side('s', 'source')],
    decision: [side('t', 'target'),
      { id: 'malicious', type: 'source', position: Position.Bottom, style: { left: PORT_X.malicious }, visible: true, color: portColor('malicious') },
      { id: 'suspicious', type: 'source', position: Position.Right, style: { top: NODE_H / 2 }, visible: true, color: portColor('suspicious') },
      { id: 'benign', type: 'source', position: Position.Bottom, style: { left: PORT_X.benign }, visible: true, color: portColor('benign') }],
    contain: [{ id: 'tt', type: 'target', position: Position.Top }, { id: 'tb', type: 'target', position: Position.Bottom }, side('s', 'source')],
    notify: [side('t', 'target'), side('s', 'source')],
    lessons: [side('t', 'target'), { id: 'tt', type: 'target', position: Position.Top, style: { left: PORT_X.benign } }],
  }
  const nodes: Node<FlowData>[] = PLAYBOOK.nodes.map((n) => ({
    id: n.id, type: 'flow', position: { x: POS[n.id][0], y: POS[n.id][1] },
    data: { pnode: n, ports: PORTS[n.id] }, selected: n.id === SELECT,
  }))
  const edges: Edge<FlowEdgeData>[] = PLAYBOOK.edges.map((e) => {
    const data: FlowEdgeData = { look: lookOf(e), route: 'row' }
    const edge: Edge<FlowEdgeData> = { id: e.id, source: e.source, target: e.target, type: 'flow', data, sourceHandle: 's', targetHandle: 't' }
    if (e.source === 'urls' && e.target === 'ai') { edge.sourceHandle = 'sb'; edge.targetHandle = 'tt'; data.route = 'wrap' }
    if (e.source === 'ai' && e.target === 'verdict') Object.assign(data, { label: 'Advisory input', chip: 'note' })
    if (e.branch) {
      edge.sourceHandle = e.branch
      data.chip = 'branch'
      data.label = cap(e.branch)
      if (e.branch === 'malicious') {
        edge.targetHandle = 'tt'; data.route = 'wrap'
        // chip on the gutter run, left of the turn, clear of both rows and of the column gap's nodes
        data.labelAt = (pts) => [pts[1][0] - 60, pts[1][1]]
      } else if (e.branch === 'suspicious') {
        edge.targetHandle = 'tb'; data.route = 'detour'
        // chip on the run under the bottom row, below the middle column
        data.labelAt = (pts) => [COLS[1] + NODE_W / 2, pts[3][1]]
      } else {
        edge.targetHandle = 'tt'; data.route = 'row'
      }
    }
    return edge
  })
  // Quiet edges first so the travelled path draws on top.
  const rank: Record<EdgeLook, number> = { 'not-taken': 0, idle: 1, traversed: 2, taken: 3, active: 4 }
  edges.sort((a, b) => rank[a.data!.look] - rank[b.data!.look])
  return { nodes, edges }
}

/* ================= top bar (rule 1: one row, reserved widths) ================= */

function StateChip() {
  const S = {
    ready: { label: 'Ready', cls: 'border-line-strong text-ink-2', dot: 'bg-ink-3' },
    running: { label: 'Running', cls: 'border-running text-running', dot: 'bg-running' },
    paused: { label: 'Paused', cls: 'border-line-strong text-ink', dot: 'bg-ink' },
    complete: { label: 'Complete', cls: 'border-line-strong text-ink', dot: 'bg-ink' },
  }[RUN]
  return (
    <span data-measure="state-chip" className={`inline-flex h-6 w-[var(--pf-state-chip-w)] shrink-0 items-center justify-center gap-1.5 rounded-[var(--pf-radius-control)] border ${bandLabel} ${S.cls}`}>
      <span className={`size-1.5 rounded-[1px] ${S.dot}`} />{S.label}
    </span>
  )
}

function FauxSelect({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex h-7 items-center justify-between gap-1 rounded-[var(--pf-radius-control)] border border-line-strong bg-raised px-2 text-xs text-ink ${className}`}>
      {children}<ChevronDown size={13} className="shrink-0 text-ink-3" aria-hidden />
    </span>
  )
}

function TopBar() {
  const ai = CASE.cachedAi!
  const provider = ai.provider === 'cached' ? 'Cached' : ai.provider === 'heuristic' ? 'Heuristic' : 'Claude Code'
  const pill = `AI · ${provider}${ai.model ? ` · ${ai.model}` : ''}`
  const scenario = CASE.scenarios.find((s) => s.id === SCENARIO)!
  return (
    <header className="grid h-[var(--pf-topbar-h)] shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 border-b border-line px-3">
      {/* Left: identity · case · playbook · scenario */}
      <div className="flex min-w-0 items-center gap-3">
        <span className="shrink-0 text-lg font-bold tracking-[-0.01em] [font-stretch:var(--pf-stretch-condensed)]">PhishFlow</span>
        <span className="h-5 w-px shrink-0 bg-line" />
        <span className="flex min-w-0 flex-1 flex-col leading-none" title={`${CASE.title} · ${PLAYBOOK_NAME}`}>
          <span className="text-2xs text-ink-3">Case · {CASE.title}</span>
          <span data-measure="playbook-name" className="mt-0.5 truncate text-sm font-semibold text-ink">{PLAYBOOK_NAME}</span>
        </span>
        <span title={scenario.label} className="shrink-0">
          <FauxSelect className="w-[var(--pf-scenario-w)]"><span className="truncate">{scenario.id === 'assume-breach' ? 'Assume breach' : 'Historical'}</span></FauxSelect>
        </span>
      </div>
      {/* Centre: replay controls · case clock · state chip */}
      <div className="flex items-center gap-1.5">
        {RUN === 'running' && <Button size="sm" className="w-[var(--pf-replay-btn-w)]"><Pause />Pause</Button>}
        {RUN === 'paused' && <Button size="sm" className="w-[var(--pf-replay-btn-w)]"><Play />Resume</Button>}
        {RUN === 'ready' && <Button size="sm" className="w-[var(--pf-replay-btn-w)]"><Play />Replay</Button>}
        {RUN === 'complete' && <Button size="sm" className="w-[var(--pf-replay-btn-w)]"><RotateCcw />Replay</Button>}
        <Button size="sm" variant="secondary"><StepForward />Step</Button>
        <Button size="sm" variant="ghost"><RotateCcw />Reset</Button>
        <FauxSelect className="w-[56px]"><span className="font-mono">1×</span></FauxSelect>
        <span data-measure="clock" className="w-[var(--pf-clock-w)] shrink-0 text-center font-mono text-lg font-medium text-signal">{t3(CLOCK)}</span>
        <StateChip />
      </div>
      {/* Right, quieter: AI provenance · Compare · File menu */}
      <div className="flex min-w-0 items-center justify-end gap-1">
        <span title={`AI triage source: ${provider}${ai.model ? ` (${ai.model})` : ''}. Advisory only; a person decides.`}
          className="flex h-7 max-w-[var(--pf-ai-pill-max-w)] min-w-0 items-center gap-1.5 rounded-[var(--pf-radius-control)] border border-line px-2 text-xs text-ink-2">
          <span className="size-1.5 shrink-0 rounded-full bg-neutral" />
          <span data-measure="ai-pill" className="truncate">{pill}</span>
        </span>
        <Button size="sm" variant="ghost" className="text-ink-2"><Columns2 />Compare</Button>
        <Button size="sm" variant="ghost" className="text-ink-2" aria-haspopup="menu" title="Save, Load, Export SOP"><FileText />File<ChevronDown className="text-ink-3" /></Button>
      </div>
    </header>
  )
}

/* ================= attack-chain strip ================= */

/** Controls that stopped the chain and when the first of them went live (for the outcome cell). */
function stopFacts() {
  if (!stopEvent) return null
  const step = stepById(stopEvent.stepId!)
  const live = (k: ControlId) => {
    const times = Object.values(R!.nodeResults).filter((r) => r.controls.includes(k) && r.endMin !== null).map((r) => r.endMin!)
    return times.length ? Math.min(...times) : null
  }
  const hit = step.preventedBy.filter((k) => (live(k) ?? Infinity) <= stopEvent.tMin)
  const at = Math.min(...hit.map((k) => live(k)!))
  return { step, hit, at, lead: stopEvent.tMin - at }
}

function OutcomeCell() {
  if (isComplete) {
    const stopped = R!.outcome.kind === 'stopped'
    const f = stopFacts()
    const css = stopped ? 'caught' : 'missed'
    const I = stopped ? ShieldCheck : ShieldX
    // The outcome banner: at completion the strip's last cell widens and takes the outcome type.
    return (
      <div data-measure="outcome-banner" className="flex w-[var(--pf-strip-outcome-w)] shrink-0 items-center gap-2.5 px-3"
        style={{ background: `var(--pf-status-${css}-wash)`, boxShadow: `inset 0 -2px 0 var(--pf-status-${css}-line)` }} title={R!.outcome.reason}>
        <I size={24} strokeWidth={2} style={{ color: `var(--pf-status-${css})` }} aria-hidden />
        <span className="text-2xl font-bold uppercase tracking-[0.02em] [font-stretch:var(--pf-stretch-wide)]" style={{ color: `var(--pf-status-${css})` }}>
          {stopped ? 'Stopped' : 'Breach'}
        </span>
        <span className="ml-1 flex min-w-0 flex-col text-xs leading-4 whitespace-nowrap">
          {stopped && f ? (
            <>
              <span className="text-ink">{STEP_EVENT[f.step.id]} blocked <span className="font-mono">{t(stopEvent!.tMin)}</span></span>
              <span className="text-ink-2">{f.hit.map((k) => CONTROL_LABEL[k]).join(' + ')} <span className="font-mono">{t(f.at)}</span></span>
            </>
          ) : <span className="text-ink">{R!.outcome.reason}</span>}
        </span>
      </div>
    )
  }
  const next = nextStep()
  // Rule 4: event name, scheduled time and countdown. Nothing else.
  return (
    <div data-measure="next-attack" className="flex w-[var(--pf-strip-next-w)] shrink-0 flex-col justify-center gap-0.5 bg-shell px-3" style={{ boxShadow: 'inset 0 -2px 0 var(--pf-border-strong)' }}>
      <span className={`${bandLabel} text-ink-2`}>Next attack</span>
      {next ? (
        <span className="flex items-baseline gap-2 text-xs whitespace-nowrap">
          <span className="font-semibold text-ink">{STEP_SHORT[next.step.id]}</span>
          <span className="font-mono text-ink-2">{t(next.at)}</span>
          {RUN !== 'ready' && <span className="ml-auto font-mono text-signal">in {mins(next.at - Math.max(0, CLOCK))}</span>}
        </span>
      ) : <span className="text-xs text-ink-2">No further attack steps</span>}
    </div>
  )
}

function AttackStrip() {
  return (
    <div className="flex h-[var(--pf-strip-h)] shrink-0 items-stretch gap-px border-b border-line bg-line">
      <div className="flex w-[var(--pf-strip-label-w)] shrink-0 flex-col justify-center bg-shell px-3">
        <span className={`${bandLabel} text-ink-2`}>Attack chain</span>
        <span className="text-xs text-ink-3">{SCENARIO === 'assume-breach' ? 'Assume breach' : 'Historical'}</span>
      </div>
      {CASE.attackChain.map((s) => {
        const look = stepLook(s)
        const sched = look === 'scheduled'
        const css = sched ? null : STATUS[look].css
        const dim = look === 'not-reached' || sched
        const at = stepAt(s.id)
        return (
          <div key={s.id} data-measure="strip-cell" className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-2.5"
            style={{ background: dim ? 'var(--pf-surface-shell)' : `var(--pf-status-${css}-wash)`, boxShadow: `inset 0 -2px 0 ${sched ? 'var(--pf-border-strong)' : `var(--pf-status-${css}-line)`}` }}>
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              {sched ? <Hourglass size={13} className="shrink-0 text-ink-3" aria-hidden /> : <Glyph status={look} />}
              <span className="font-mono text-2xs" style={{ color: sched ? 'var(--pf-text-tertiary)' : `var(--pf-status-${css})` }}>{s.attackId}</span>
              <span className="ml-auto font-mono text-2xs text-ink-2">{look === 'not-reached' || at === null ? '' : t(at)}</span>
            </div>
            <span data-measure="strip-label" title={s.label} className={`truncate text-xs font-semibold ${dim ? 'text-ink-3' : 'text-ink'}`}>
              {look === 'not-reached' ? 'Not reached' : look === 'caught' ? STEP_BLOCKED[s.id] ?? `${s.label}: prevented` : STEP_SHORT[s.id] ?? s.label}
            </span>
          </div>
        )
      })}
      <OutcomeCell />
    </div>
  )
}

/* ================= palette ================= */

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
              return <Button key={d.kind} size="icon-sm" variant="ghost" aria-label={d.title} title={d.title} className="text-ink-2"><I /></Button>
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

/* ================= inspector (rule 6: follows the selected node's job) ================= */

function Section({ title, children, right, quiet }: { title: string; children: ReactNode; right?: ReactNode; quiet?: boolean }) {
  return (
    <section className="border-b border-line px-3 py-2.5">
      <h3 className={`mb-1.5 flex items-center justify-between gap-2 ${bandLabel} ${quiet ? 'text-ink-3' : 'text-ink-2'}`}>{title}{right}</h3>
      {children}
    </section>
  )
}
const Meta = ({ children }: { children: ReactNode }) =>
  <span className="font-mono text-2xs font-normal normal-case tracking-normal text-ink-3">{children}</span>

function LookChip({ look, id }: { look: NodeLook; id: string }) {
  const r = R!.nodeResults[id]
  const base = `inline-flex h-[22px] w-fit items-center gap-1.5 rounded-[var(--pf-radius-cell)] px-1.5 ${bandLabel} font-bold`
  if (look === 'running') return <span className={`${base} border border-running bg-running-wash text-running`}><Timer size={12} aria-hidden />Running · until <span className="font-mono">{t(r.endMin!)}</span></span>
  if (look === 'waiting') return <span className={`${base} border border-line-strong text-ink-3`}><Hourglass size={12} aria-hidden />Waiting</span>
  if (look === 'pending') {
    return (
      <span className={`${base} border border-pending-line bg-pending-wash text-pending`}>
        <Hourglass size={12} aria-hidden /><span className="normal-case tracking-normal">Controls applied · outcome pending</span>
      </span>
    )
  }
  const S = STATUS[look]
  return (
    <span className={base} style={{ background: `var(--pf-status-${S.css}-wash)`, color: `var(--pf-status-${S.css})`, border: `1px solid var(--pf-status-${S.css}-line)` }}>
      <Glyph status={look} size={12} />{S.label}
    </span>
  )
}

function Provenance({ p }: { p: 'sourced' | 'reconstructed' }) {
  return p === 'sourced'
    ? <span className="rounded-[var(--pf-radius-cell)] border border-phase-da-line px-1 text-2xs text-phase-da">Sourced</span>
    : <span className="rounded-[var(--pf-radius-cell)] border border-line-strong px-1 text-2xs text-ink-3">Reconstructed</span>
}

function EvidenceList({ items }: { items: ReplayResult['nodeResults'][string]['evidence'] }) {
  return (
    <ul className="flex flex-col gap-1.5">
      {items.map((e, i) => (
        <li key={i} className="grid grid-cols-[1fr_auto] items-start gap-2 text-xs">
          <span className="break-words text-ink">{controlText(e.text)}</span>
          <span className="flex items-center gap-1.5">
            <span className="font-mono text-2xs text-ink-2">{e.weight.toFixed(2)}</span>
            <Provenance p={e.provenance} />
          </span>
        </li>
      ))}
    </ul>
  )
}

function ProvenanceNote() {
  const source = CASE.sources.find((s) => s.url.includes('p3isys'))
  return (
    <Section title="Provenance" quiet>
      <p className="text-xs text-ink-2">
        <Provenance p="sourced" /> facts cite public reporting, e.g. {source?.title.replace(/:.*/, '')} ({new URL(source!.url).hostname}).{' '}
        <Provenance p="reconstructed" /> values fill gaps for the simulation, including the scenario's attack times.
      </p>
    </Section>
  )
}

function InspectorHeader({ n }: { n: PlaybookNode }) {
  const def = NODE_TYPES[n.kind]
  const P = PHASE[def.phase]
  const KindIcon = KIND_ICON[n.kind]
  return (
    <>
      <div className={`flex h-[22px] shrink-0 items-center justify-between px-3 ${bandLabel}`}
        style={{ background: `var(--pf-phase-${P.css}-wash)`, color: `var(--pf-phase-${P.css})`, borderBottom: `1px solid var(--pf-phase-${P.css}-line)` }}>
        <span>{P.full}</span><span className="font-mono font-medium normal-case tracking-normal text-ink-3">{codeOf[n.id]}</span>
      </div>
      <div className="flex items-start gap-2 border-b border-line px-3 py-2">
        <KindIcon size={18} strokeWidth={1.75} className="mt-0.5 shrink-0 text-ink-2" aria-hidden />
        <div className="flex min-w-0 flex-col">
          <span className="text-lg font-semibold">{n.label}</span>
          <span className="text-xs text-ink-3">{def.description}</span>
        </div>
      </div>
    </>
  )
}

/** Inline time with optional emphasis. */
const T = ({ m, strong }: { m: number; strong?: boolean }) =>
  <span className={`font-mono ${strong ? 'text-ink' : ''}`}>{t(m)}</span>

const UPSTREAM = ['headers', 'urls', 'ai']
function VerdictEvidence({ title }: { title: string }) {
  const items = UPSTREAM.flatMap((id) => R!.nodeResults[id].evidence)
  const strength = combineEvidence(items.map((e) => e.weight))
  const C = EVIDENCE_OPEN ? ChevronDown : ChevronRight
  return (
    <section className="border-b border-line px-3 py-2">
      <h3 className={`flex items-center gap-1.5 ${bandLabel} text-ink-2`}>
        <C size={13} className="shrink-0 text-ink-3" aria-hidden />{title}
      </h3>
      <p className="mt-0.5 pl-[19px] text-xs text-ink-3">{items.length} items · combined strength <span className="font-mono">{strength.toFixed(2)}</span> · {EVIDENCE_OPEN ? 'collapse' : 'expand'} to read</p>
      {EVIDENCE_OPEN && <div className="mt-2"><EvidenceList items={items} /></div>}
    </section>
  )
}

const CONTROL_CONFIG: Record<string, Array<[string, string]>> = {
  containment: [['resetCredentials', 'Credentials reset'], ['revokeSessions', 'Sessions revoked'], ['enforceMfa', 'MFA enforced'],
    ['blockDomain', 'Domain blocked'], ['purgeEmail', 'Email purged']],
  userNotification: [['notifyReporter', 'Notify reporter'], ['orgWideWarning', 'Org-wide warning']],
}

/** Containment and notification: execution → next attack → timing and outcome → past steps → evidence. */
function ResponseInspector({ n }: { n: PlaybookNode }) {
  const r = R!.nodeResults[n.id]
  const look = nodeLook(n.id)
  const started = look !== 'waiting'
  const live = started && look !== 'running'
  const raced = racedSteps(r.controls).map((s) => ({ s, at: stepAt(s.id) })).filter((x): x is { s: AttackStep; at: number } => x.at !== null)
  const upcoming = chainOver() ? [] : raced.filter((x) => x.at > CLOCK && x.at >= (r.endMin ?? 0))
  const next = upcoming[0]
  const ahead = raced.filter((x) => r.endMin !== null && x.at >= r.endMin)
  const before = raced.filter((x) => r.endMin !== null && x.at < r.endMin && shown(x.at))
  const d = decider(n.id)
  const blockedBy = (s: AttackStep) => s.preventedBy.filter((k) => r.controls.includes(k))
  return (
    <>
      <Section title="Execution" right={r.startMin !== null ? <Meta>{t(r.startMin)} → {t(r.endMin!)} · {mins(effectiveDuration(n))}</Meta> : undefined}>
        <LookChip look={look} id={n.id} />
        <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5">
          {(CONTROL_CONFIG[n.kind] ?? []).map(([cfg, label]) => (
            <label key={cfg} className="flex h-6 items-center gap-2 text-xs text-ink">
              <Switch size="sm" checked={n.config[cfg] === true} aria-label={label} />{label}
            </label>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-ink-2">
          {live ? <>Live since <T m={r.endMin!} strong />: {labels(r.controls)}.</>
            : started ? <>Takes effect at <T m={r.endMin!} strong />: {labels(r.controls)}.</>
              : <>Applies {labels(r.controls)} when the step finishes.</>}
        </p>
      </Section>

      <Section title="Next relevant attack">
        {next ? (
          <div className="flex flex-col gap-0.5">
            <span data-measure="countdown" className="text-sm text-ink">
              {STEP_EVENT[next.s.id]} in <span className="font-mono font-semibold text-signal">{mins(next.at - Math.max(0, CLOCK))}</span> · <T m={next.at} strong />
            </span>
            <span className="text-xs text-ink-2">{next.s.label} ({next.s.attackId}). {stepEvent(next.s.id)?.status === 'prevented' && shown(next.at) ? 'Prevented by' : 'Controls applied:'} {labels(blockedBy(next.s))}.</span>
          </div>
        ) : <span className="text-xs text-ink-2">{chainOver() && stopEvent ? <>None. The attack chain stopped at <T m={stopEvent.tMin} />.</> : <>No attack step raced by these controls is still ahead of the clock.</>}</span>}
      </Section>

      <Section title="Timing and outcome">
        <div className="flex flex-col gap-1">
          {r.endMin !== null && ahead.map(({ s, at }) => {
            const ran = stepEvent(s.id)
            const neverRan = isComplete && !ran
            return (
              <div key={s.id} className="flex flex-col text-xs">
                <span data-measure="lead-time" className="text-sm text-ink">Control lead time: <span className="font-mono font-semibold">{mins(at - r.endMin!)}</span></span>
                <span className="text-ink-2">Live <T m={r.endMin!} />, before the {STEP_EVENT[s.id].toLowerCase()} at <T m={at} />{neverRan ? ' (never ran: the chain stopped earlier)' : ''}</span>
              </div>
            )
          })}
          <p className="mt-1 text-xs text-ink-2">
            {look === 'pending' && d.stepId && <>The outcome is decided at <T m={d.at} strong />, when the {STEP_EVENT[d.stepId].toLowerCase()} is made. It is not credited before then.</>}
            {look === 'caught' && stopEvent && <>Caught at <T m={stopEvent.tMin} strong />: {controlText(stopEvent.text)}.</>}
            {look === 'too-late' && d.stepId && <>Too late to prevent {stepById(d.stepId).label} (<T m={stepAt(d.stepId)!} />). {labels(r.controls)} went live at <T m={r.endMin!} />, {mins(r.endMin! - stepAt(d.stepId)!)} after it.</>}
            {(look === 'running' || look === 'waiting') && <>No outcome until the controls are live and the attack step they race is attempted.</>}
          </p>
        </div>
      </Section>

      {before.length > 0 && (
        <Section title="Earlier attack steps" quiet>
          <ul className="flex flex-col gap-0.5">
            {before.map(({ s, at }) => (
              <li key={s.id} className="grid grid-cols-[1fr_auto] items-baseline gap-2 text-xs text-ink-3">
                <span className="truncate">{STEP_SHORT[s.id]} <T m={at} /></span>
                <span>{mins(r.endMin! - at)} before these controls</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <VerdictEvidence title="Evidence supporting the human verdict" />
      <ProvenanceNote />
    </>
  )
}

/** Human verdict: approval requirements → verdict → too-late explanation. */
function VerdictInspector({ n }: { n: PlaybookNode }) {
  const r = R!.nodeResults[n.id]
  const look = nodeLook(n.id)
  const extra = effectiveDuration(n) - n.durationMin
  const facts = r.endMin !== null && r.status === 'too-late' ? tooLateFacts(n.id) : null
  return (
    <>
      <Section title="Approval requirements" right={<Meta>{mins(effectiveDuration(n))}</Meta>}>
        <ul className="flex flex-col gap-0.5 text-xs text-ink">
          <li>{n.config.verdictInput === 'free-text' ? 'Free-text verdict' : 'Forced choice: Malicious / Suspicious / Benign'}</li>
          <li>{n.config.twoPersonApproval === true ? '2 approvers' : '1 approver'}{extra > 0 && <span className="text-ink-2"> · second approval adds {mins(extra)}</span>}</li>
          <li className="text-ink-2">Human gate: the AI score is advisory input only.</li>
        </ul>
      </Section>
      <Section title="Verdict" right={r.startMin !== null ? <Meta>{t(r.startMin)} → {t(r.endMin!)}</Meta> : undefined}>
        <div className="flex flex-col gap-1">
          <LookChip look={look} id={n.id} />
          {resolved(look) && <span className="text-sm text-ink">{cap(r.verdict ?? 'none')} <span className="text-xs text-ink-2">· {r.note}</span></span>}
        </div>
      </Section>
      {facts && resolved(look) && (
        <Section title="Why too late">
          <ul className="flex flex-col gap-1 text-xs text-ink">
            {facts.missed.map((e) => (
              <li key={e.stepId} data-measure="too-late">Too late to prevent {stepById(e.stepId!).label} (<T m={e.tMin} />). Verdict completed and reached the user at <T m={facts.end} strong />, {mins(facts.end - e.tMin)} after the {STEP_EVENT[e.stepId!].toLowerCase()} (<T m={e.tMin} />).</li>
            ))}
            {(facts.alsoDone.length > 0 || facts.still) && (
              <li className="text-ink-2">
                {facts.alsoDone.map((e) => `${STEP_SHORT[e.stepId!]} already at ${t(e.tMin)}`).join('; ')}
                {facts.still && <>{facts.alsoDone.length ? '; ' : ''}{STEP_EVENT[facts.still.s.id].toLowerCase()} at <T m={facts.still.at!} /> can still be stopped.</>}
              </li>
            )}
          </ul>
        </Section>
      )}
      <VerdictEvidence title="Evidence considered" />
      <ProvenanceNote />
    </>
  )
}

/** Analysis nodes: evidence first, then checks, then result and timing. */
function AnalysisInspector({ n }: { n: PlaybookNode }) {
  const r = R!.nodeResults[n.id]
  const look = nodeLook(n.id)
  const checks = Object.entries(n.config).filter(([, v]) => typeof v === 'boolean') as Array<[string, boolean]>
  const nice = (k: string) => cap(k.replace(/^check/, '').replace(/([A-Z])/g, ' $1').trim().toLowerCase())
    .replace(/\b(spf|dkim|dmarc|url)\b/gi, (m) => m.toUpperCase())
  return (
    <>
      <Section title="Evidence" right={resolved(look) && r.evidence.length ? <Meta>{r.evidence.length} items</Meta> : undefined}>
        {resolved(look)
          ? r.evidence.length ? <EvidenceList items={r.evidence} /> : <span className="text-xs text-ink-2">{r.note}</span>
          : <span className="text-xs text-ink-3">No evidence until the step finishes.</span>}
      </Section>
      {checks.length > 0 && (
        <Section title="Checks">
          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
            {checks.map(([k, v]) => (
              <label key={k} className="flex h-6 items-center gap-2 text-xs text-ink"><Switch size="sm" checked={v} aria-label={nice(k)} />{nice(k)}</label>
            ))}
          </div>
        </Section>
      )}
      <Section title="Result and timing" right={r.startMin !== null ? <Meta>{t(r.startMin)} → {t(r.endMin!)} · {mins(effectiveDuration(n))}</Meta> : undefined}>
        <LookChip look={look} id={n.id} />
      </Section>
      <ProvenanceNote />
    </>
  )
}

function Inspector() {
  const n = nodeById(SELECT)
  const body = n.kind === 'containment' || n.kind === 'userNotification' ? <ResponseInspector n={n} />
    : n.kind === 'humanVerdict' ? <VerdictInspector n={n} /> : <AnalysisInspector n={n} />
  return (
    <aside data-measure="inspector" className="flex w-[var(--pf-inspector-w)] shrink-0 flex-col overflow-hidden border-l border-line">
      <InspectorHeader n={n} />
      <div className="min-h-0 flex-1 overflow-y-auto">{body}</div>
    </aside>
  )
}

/* ================= timeline (rule 2: control time and result time are separate rows) ================= */

type Row = { tMin: number; lane: 'attack' | NistPhase | 'now'; text: string; code: string; status: NodeStatus | 'pending' | 'applied' | null; nodeId?: string; order: number }

function timelineRows(): Row[] {
  const rows: Row[] = []
  R!.events.forEach((e: TimelineEvent, i) => {
    if (e.side === 'attack') {
      const step = stepById(e.stepId!)
      rows.push({ tMin: e.tMin, lane: 'attack', text: controlText(e.text), code: e.attackId ?? '', order: i * 3 + 1,
        status: e.status === 'prevented' ? 'caught' : step.preventedBy.length === 0 ? 'neutral' : 'missed' })
      return
    }
    const n = nodeById(e.nodeId!)
    const r = R!.nodeResults[n.id]
    const d = decider(n.id)
    const phase = NODE_TYPES[n.kind].phase
    if (r.controls.length > 0 && d.at > e.tMin) {
      rows.push({ tMin: e.tMin, lane: phase, nodeId: n.id, code: codeOf[n.id], status: shown(d.at) ? 'applied' : 'pending', order: i * 3,
        text: `${n.label}: controls applied · ${summary(n, 'pending')}` })
      const how = r.status === 'caught' && stopEvent
        ? `${STEP_EVENT[stopEvent.stepId!]} prevented · control lead time ${mins(stopEvent.tMin - r.endMin!)}`
        : r.note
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
    if (r.status === 'too-late' && d.stepId) text += ` · too late for ${STEP_EVENT[d.stepId].toLowerCase()} (${t(stepAt(d.stepId)!)})`
    rows.push({ tMin: e.tMin, lane: phase, nodeId: n.id, code: codeOf[n.id], status: r.status, order: i * 3, text })
  })
  return rows.filter((r) => shown(r.tMin)).sort((a, b) => a.tMin - b.tMin || a.order - b.order)
}

function Timeline() {
  const all = timelineRows()
  const running = !isComplete ? PLAYBOOK.nodes.find((n) => nodeLook(n.id) === 'running') : undefined
  const visible = all.slice(-(running ? 7 : 8))
  const lane = (r: Row) => {
    if (r.lane === 'attack') return <><Crosshair size={12} aria-hidden />Attack</>
    if (r.lane === 'now') return <><Timer size={12} aria-hidden />Now</>
    const P = PHASE[r.lane]
    return <><span className="size-2 shrink-0 rounded-[1px]" style={{ background: `var(--pf-phase-${P.css})` }} />Defence {P.code}</>
  }
  const statusCell = (s: Row['status']) => {
    if (!s) return <span />
    if (s === 'applied') return <span className={`flex items-center gap-1 ${bandLabel} text-pending`}><Check size={12} aria-hidden />Applied</span>
    if (s === 'pending') return <span className={`flex items-center gap-1 ${bandLabel} text-pending`}><Hourglass size={12} aria-hidden />Pending</span>
    return <span className={`flex items-center gap-1 ${bandLabel}`} style={{ color: `var(--pf-status-${STATUS[s].css})` }}><Glyph status={s} size={12} />{STATUS[s].label}</span>
  }
  const grid = 'grid h-[var(--pf-timeline-row-h)] grid-cols-[52px_96px_minmax(0,1fr)_72px_92px] items-center gap-2 px-3 text-xs'
  return (
    <section className="flex h-[var(--pf-timeline-h)] shrink-0 flex-col border-t border-line bg-shell">
      <header className="flex h-8 shrink-0 items-center gap-2 border-b border-line px-3">
        <ChevronDown size={14} className="text-ink-3" aria-hidden />
        <h2 className="text-xs font-semibold text-ink">Incident timeline</h2>
        <span className="text-xs text-ink-3">{all.length} events · case clock, minutes from delivery</span>
        <span className="ml-auto text-xs text-ink-3">{RUN === 'running' ? 'Following latest' : RUN === 'paused' ? 'Paused' : ''}</span>
      </header>
      <ol className="min-h-0 flex-1 overflow-hidden">
        {visible.map((r, i) => (
          <li key={i} className={`${grid} border-b border-line/60`}
            style={r.nodeId === SELECT ? { background: 'var(--pf-accent-wash)' } : undefined}>
            <span className="font-mono text-ink-2">{t3(r.tMin)}</span>
            <span className={`flex items-center gap-1.5 ${bandLabel}`}
              style={{ color: r.lane === 'attack' ? 'var(--pf-text-secondary)' : `var(--pf-phase-${PHASE[r.lane as NistPhase].css})` }}>{lane(r)}</span>
            <span data-measure="timeline-text" className="truncate text-ink" title={r.text}>{r.text}</span>
            <span className="font-mono text-2xs text-ink-3">{r.code}</span>
            {statusCell(r.status)}
          </li>
        ))}
        {running && (
          <li className={`${grid} text-running`}>
            <span className="font-mono">{t3(CLOCK)}</span>
            <span className={`flex items-center gap-1.5 ${bandLabel}`}>{lane({ lane: 'now' } as Row)}</span>
            <span className="truncate">{running.label} running until {t(R!.nodeResults[running.id].endMin!)}</span>
            <span className="font-mono text-2xs">{codeOf[running.id]}</span>
            <span />
          </li>
        )}
      </ol>
    </section>
  )
}

/* ================= page ================= */

const nodeTypes = { flow: FlowNode }
const edgeTypes = { flow: FlowEdge }
const MINIMAP_W = 120

export function LayoutPreview() {
  if (!R) return <pre className="p-6 text-missed">{JSON.stringify((SIM as Exclude<typeof SIM, ReplayResult>).issues, null, 2)}</pre>
  const { nodes, edges } = buildGraph()
  // Viewport rule: demo states run at zoom 1. Centre the graph; when there is room for the minimap
  // beside it, left-align instead so the minimap never covers a node or a route.
  const canvasW = window.innerWidth - (PALETTE_OPEN ? 232 : 40) - 320
  const showMinimap = canvasW >= GRAPH_W + 12 + 24 + 16 + MINIMAP_W + 16
  const x = showMinimap ? 24 : Math.max(8, Math.round((canvasW - GRAPH_W - 12) / 2))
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
              defaultViewport={{ x, y: 16, zoom: 1 }} minZoom={0.85} maxZoom={1.5}
              nodesConnectable={false} attributionPosition="top-right" panOnScroll
            >
              <Background variant={BackgroundVariant.Dots} gap={16} size={1.25} />
              <Controls orientation="horizontal" showInteractive={false} />
              {showMinimap && (
                <MiniMap pannable zoomable nodeBorderRadius={2} style={{ width: MINIMAP_W, height: 72 }}
                  nodeColor={(n) => getComputedStyle(document.documentElement).getPropertyValue(lineFor(nodeLook(n.id)).slice(4, -1)).trim()}
                  nodeStrokeColor="transparent" />
              )}
            </ReactFlow>
          </div>
          <Timeline />
        </main>
        <Inspector />
      </div>
    </div>
  )
}
