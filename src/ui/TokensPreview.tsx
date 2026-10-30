// TEMPORARY design-token preview (Task 9). Open with `?tokens`. Kept as a reference for Tasks 10-12 (ruling R20); removed in Task 14.
import { useMemo, type ComponentType } from 'react'
import {
  Background, BackgroundVariant, BaseEdge, Controls, Handle, MiniMap, Position, ReactFlow,
  getSmoothStepPath, type Edge, type EdgeProps, type Node, type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  ChevronDown, CircleDashed, CircleMinus, ClockAlert, Crosshair, FileSearch, Gauge, Hourglass, Inbox, Link2,
  LockKeyhole, Megaphone, NotebookPen, Play, RotateCcw, ShieldCheck, ShieldX, StepForward, Timer, UserCheck,
  type LucideProps,
} from 'lucide-react'
import { Button } from '@/ui/components/ui/button'
import type { NistPhase, NodeStatus } from '@/domain/types'

/* ---------------- contrast maths (reads the live tokens) ---------------- */

function oklchToSrgb(L: number, C: number, H: number): [number, number, number] {
  const h = (H * Math.PI) / 180, a = C * Math.cos(h), b = C * Math.sin(h)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((x) => Math.min(1, Math.max(0, x)))
  return lin.map((c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)) as [number, number, number]
}
function tokenValue(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}
function luminance(token: string) {
  const m = tokenValue(token).match(/oklch\(([\d.]+) ([\d.]+) ([\d.]+)/)
  if (!m) return NaN
  const [r, g, b] = oklchToSrgb(+m[1], +m[2], +m[3]).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(fg: string, bg: string) {
  const a = luminance(fg), b = luminance(bg)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/* ---------------- domain → visual vocabulary ---------------- */

type Icon = ComponentType<LucideProps>

const PHASES: Record<NistPhase, { short: string; code: string; css: string }> = {
  'detection-analysis': { short: 'Detection & Analysis', code: 'DA', css: 'da' },
  'containment-eradication-recovery': { short: 'Containment & Recovery', code: 'CER', css: 'cer' },
  'post-incident': { short: 'Post-Incident', code: 'PI', css: 'pi' },
}

const STATUSES: Record<NodeStatus, { label: string; icon: Icon; css: string }> = {
  caught: { label: 'Caught', icon: ShieldCheck, css: 'caught' },
  neutral: { label: 'Neutral', icon: CircleMinus, css: 'neutral' },
  missed: { label: 'Missed', icon: ShieldX, css: 'missed' },
  'too-late': { label: 'Too late', icon: ClockAlert, css: 'too-late' },
  'not-reached': { label: 'Not reached', icon: CircleDashed, css: 'not-reached' },
}
const STATUS_ORDER: NodeStatus[] = ['caught', 'neutral', 'missed', 'too-late', 'not-reached']

function StatusGlyph({ status, size = 14 }: { status: NodeStatus; size?: number }) {
  const S = STATUSES[status]
  return <S.icon size={size} strokeWidth={2} style={{ color: `var(--pf-status-${S.css})` }} aria-hidden />
}

/* ---------------- sample node ---------------- */

type SampleData = {
  phase: NistPhase; status: NodeStatus; title: string; icon: Icon; code: string
  minutes: number; tags: string[]; detail: string; at?: string
}

function SampleNode({ data, selected }: NodeProps<Node<SampleData>>) {
  const P = PHASES[data.phase], S = STATUSES[data.status]
  const dim = data.status === 'not-reached'
  return (
    <div
      className="w-[216px] overflow-hidden rounded-[var(--pf-radius-node)] bg-raised"
      style={{
        border: `1px ${dim ? 'dashed' : 'solid'} var(--pf-status-${S.css}-line)`,
        boxShadow: selected ? 'var(--xy-node-boxshadow-selected)' : undefined,
      }}
    >
      <Handle type="target" position={Position.Top} />
      <div
        className="flex h-[22px] items-center justify-between px-2 text-2xs font-semibold uppercase tracking-[var(--pf-tracking-label)] [font-stretch:var(--pf-stretch-condensed)]"
        style={{
          background: dim ? 'transparent' : `var(--pf-phase-${P.css}-wash)`,
          color: `var(--pf-phase-${P.css})`,
          borderBottom: `1px solid ${dim ? 'var(--pf-border-subtle)' : `var(--pf-phase-${P.css}-line)`}`,
        }}
      >
        <span>{P.short}</span>
        <span className="font-mono font-medium normal-case tracking-normal text-ink-3">{data.code}</span>
      </div>
      <div className={`px-2 pt-1.5 pb-2 ${dim ? 'text-ink-3' : 'text-ink'}`}>
        <div className="flex items-center gap-1.5">
          <data.icon size={15} strokeWidth={1.75} className={dim ? 'text-ink-3' : 'text-ink-2'} aria-hidden />
          <span className="text-md font-semibold">{data.title}</span>
          <span className="ml-auto font-mono text-2xs text-ink-3">{data.minutes}m</span>
        </div>
        <div className="mt-0.5 truncate text-xs text-ink-3">{data.detail}</div>
        {data.tags.length > 0 && (
          <div className="mt-1.5 flex gap-0.5">
            {data.tags.map((t) => (
              <span key={t} className="rounded-[var(--pf-radius-cell)] bg-overlay px-1 font-mono text-2xs text-ink-2">{t}</span>
            ))}
          </div>
        )}
      </div>
      <div
        className="flex h-[24px] items-center gap-1.5 px-2"
        style={{
          background: `var(--pf-status-${S.css}-wash)`,
          borderTop: `1px ${dim ? 'dashed' : 'solid'} var(--pf-status-${S.css}-line)`,
        }}
      >
        <StatusGlyph status={data.status} size={13} />
        <span
          className="text-2xs font-bold uppercase tracking-[var(--pf-tracking-label)] [font-stretch:var(--pf-stretch-condensed)]"
          style={{ color: `var(--pf-status-${S.css})` }}
        >
          {S.label}
        </span>
        {data.at && <span className="ml-auto font-mono text-2xs" style={{ color: `var(--pf-status-${S.css})` }}>{data.at}</span>}
      </div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  )
}

/* ---------------- replay edge: state carried by line form, not hue alone ---------------- */

type EdgeState = 'idle' | 'traversed' | 'active' | 'not-reached'

function ReplayEdge(props: EdgeProps<Edge<{ state: EdgeState }>>) {
  const [path] = getSmoothStepPath({ ...props, borderRadius: 8 })
  const state = props.data?.state ?? 'idle'
  const style =
    state === 'active' ? { stroke: 'var(--pf-edge-active)', strokeWidth: 2 }
    : state === 'traversed' ? { stroke: 'var(--pf-text-tertiary)', strokeWidth: 1.5 }
    : state === 'not-reached' ? { stroke: 'var(--pf-status-not-reached-line)', strokeWidth: 1.5, strokeDasharray: '4 4' }
    : { stroke: 'var(--pf-edge-idle)', strokeWidth: 1.5 }
  return (
    <>
      <BaseEdge id={props.id} path={path} style={style} />
      {state === 'active' && (
        <rect width={8} height={8} x={-4} y={-4} rx={1} fill="var(--pf-accent)" stroke="var(--pf-surface-canvas)" strokeWidth={2}>
          <animateMotion dur="1.4s" repeatCount="indefinite" path={path} />
        </rect>
      )}
    </>
  )
}

/* ---------------- matrix of samples: columns = phases, rows = statuses ---------------- */

const COLUMNS: Array<{ phase: NistPhase; rows: Array<Omit<SampleData, 'phase' | 'status' | 'code'>> }> = [
  { phase: 'detection-analysis', rows: [
    { title: 'Header analysis', icon: FileSearch, minutes: 5, tags: ['T1566.002'], detail: 'SPF fail · DMARC fail · display-name spoof', at: 'T+45' },
    { title: 'Report intake', icon: Inbox, minutes: 5, tags: [], detail: 'Forwarded to IT helpdesk', at: 'T+40' },
    { title: 'Human verdict', icon: UserCheck, minutes: 15, tags: [], detail: 'Free text · single approver: “legitimate”', at: 'T+65' },
    { title: 'URL analysis', icon: Link2, minutes: 10, tags: ['T1566.002', 'T1204.001'], detail: 'bit.ly → google.com-securitysettingpage.tk', at: 'T+75' },
    { title: 'AI triage', icon: Gauge, minutes: 2, tags: [], detail: 'Heuristic (offline) · threshold 0.70' },
  ] },
  { phase: 'containment-eradication-recovery', rows: [
    { title: 'Enforce MFA', icon: LockKeyhole, minutes: 15, tags: ['T1078'], detail: 'Reset creds · revoke sessions · MFA', at: 'T+110' },
    { title: 'Notify reporter', icon: Megaphone, minutes: 5, tags: [], detail: 'Reply to reporter only', at: 'T+115' },
    { title: 'Block domain', icon: LockKeyhole, minutes: 15, tags: ['T1056.003'], detail: 'Domain blocked after credential entry', at: 'T+80' },
    { title: 'Revoke sessions', icon: LockKeyhole, minutes: 15, tags: ['T1114.002'], detail: 'Done at T+190 · login at T+180', at: 'T+190' },
    { title: 'Org-wide warning', icon: Megaphone, minutes: 5, tags: [], detail: 'Warn all staff' },
  ] },
  { phase: 'post-incident', rows: [
    { title: 'Lessons learned', icon: NotebookPen, minutes: 0, tags: [], detail: 'Forced-choice verdicts from now on', at: 'T+200' },
    { title: 'Update SOP', icon: NotebookPen, minutes: 0, tags: [], detail: 'Feeds the exported SOP', at: 'T+200' },
    { title: 'Tune detections', icon: NotebookPen, minutes: 0, tags: [], detail: 'Lookalike-domain rule never added', at: 'T+200' },
    { title: 'Awareness follow-up', icon: NotebookPen, minutes: 0, tags: [], detail: 'Ran after mailbox loss', at: 'T+260' },
    { title: 'Post-incident review', icon: NotebookPen, minutes: 0, tags: [], detail: 'Never reached' },
  ] },
]

const ROW_H = 132, COL_W = 236
function buildGraph() {
  const nodes: Node<SampleData>[] = []
  const edges: Edge<{ state: EdgeState }>[] = []
  COLUMNS.forEach((col, c) => {
    col.rows.forEach((row, r) => {
      const status = STATUS_ORDER[r]
      nodes.push({
        id: `${c}-${r}`, type: 'sample', position: { x: c * COL_W, y: r * ROW_H },
        selected: c === 0 && r === 2,
        data: { ...row, phase: col.phase, status, code: `${PHASES[col.phase].code}-0${r + 1}` },
      })
      if (r > 0) {
        const state: EdgeState = r === 4 ? 'not-reached' : c === 0 && r === 3 ? 'active' : 'traversed'
        edges.push({ id: `e${c}-${r}`, source: `${c}-${r - 1}`, target: `${c}-${r}`, type: 'replay', data: { state: c === 2 && r === 2 ? 'idle' : state } })
      }
    })
  })
  return { nodes, edges }
}

/* ---------------- token rail ---------------- */

function Swatch({ token, role, ring }: { token: string; role: string; ring?: boolean }) {
  return (
    <div className="flex h-[22px] items-center gap-2">
      <span
        className="size-3.5 shrink-0 rounded-[var(--pf-radius-cell)]"
        style={{ background: `var(${token})`, boxShadow: ring ? 'inset 0 0 0 1px var(--pf-border-strong)' : undefined }}
      />
      <span className="w-[136px] shrink-0 truncate font-mono text-2xs text-ink-2">{token.replace('--pf-', '')}</span>
      <span className="truncate text-2xs text-ink-3">{role}</span>
    </div>
  )
}

function RailHeading({ children }: { children: string }) {
  return (
    <h2 className="mt-4 mb-1 border-b border-line pb-1 text-2xs font-semibold uppercase tracking-[var(--pf-tracking-label)] text-ink-2 [font-stretch:var(--pf-stretch-condensed)] first:mt-0">
      {children}
    </h2>
  )
}

const ratio = (n: number) => n.toFixed(1)

/* ---------------- race strip (signature) ---------------- */

const STRIP: Array<{ id: string; label: string; at: string; status: NodeStatus }> = [
  { id: 'T1566.002', label: 'Email delivered', at: 'T+0', status: 'neutral' },
  { id: 'T1204.001', label: 'Link clicked', at: 'T+10', status: 'missed' },
  { id: 'T1056.003', label: 'Creds entered', at: 'T+12', status: 'missed' },
  { id: 'T1078', label: 'Login blocked', at: 'T+120', status: 'caught' },
  { id: 'T1114.002', label: 'Mailbox collection', at: 'T+140', status: 'not-reached' },
]

function RaceStrip() {
  return (
    <div className="flex h-[52px] items-stretch gap-px border-b border-line bg-line">
      <div className="flex w-[108px] shrink-0 flex-col justify-center bg-shell px-2.5">
        <span className="text-2xs font-semibold uppercase tracking-[var(--pf-tracking-label)] text-ink-2 [font-stretch:var(--pf-stretch-condensed)]">Attack chain</span>
        <span className="text-2xs text-ink-3">Assume breach</span>
      </div>
      {STRIP.map((s) => {
        const css = STATUSES[s.status].css
        const dim = s.status === 'not-reached'
        return (
          <div key={s.id} className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-2"
            style={{ background: dim ? 'var(--pf-surface-shell)' : `var(--pf-status-${css}-wash)`, boxShadow: `inset 0 -2px 0 var(--pf-status-${css}-line)` }}>
            <div className="flex items-center gap-1.5">
              <StatusGlyph status={s.status} size={13} />
              <span className="font-mono text-2xs" style={{ color: `var(--pf-status-${css})` }}>{s.id}</span>
              <span className="ml-auto font-mono text-2xs text-ink-2">{s.at}</span>
            </div>
            <span className={`truncate text-xs font-semibold ${dim ? 'text-ink-3' : 'text-ink'}`}>{s.label}</span>
          </div>
        )
      })}
      <div className="flex w-[124px] shrink-0 flex-col justify-center bg-caught-wash px-2.5" style={{ boxShadow: 'inset 0 -2px 0 var(--pf-status-caught-line)' }}>
        <span className="text-lg font-bold uppercase leading-none tracking-[0.02em] text-caught [font-stretch:var(--pf-stretch-wide)]">Stopped</span>
        <span className="mt-1 text-2xs text-ink-2">at T1078 login</span>
      </div>
    </div>
  )
}

/* ---------------- timeline sample ---------------- */

const TIMELINE: Array<{ at: string; lane: 'attack' | 'defence'; text: string; tag?: string; status: NodeStatus; phase?: NistPhase }> = [
  { at: 'T+010', lane: 'attack', text: 'User clicks the bit.ly link', tag: 'T1204.001', status: 'missed' },
  { at: 'T+045', lane: 'defence', text: 'Header analysis: SPF fail, display-name spoof', tag: 'T1566.002', status: 'caught', phase: 'detection-analysis' },
  { at: 'T+110', lane: 'defence', text: 'Containment: MFA enforced, sessions revoked', status: 'caught', phase: 'containment-eradication-recovery' },
  { at: 'T+120', lane: 'attack', text: 'Attacker login blocked by MFA', tag: 'T1078', status: 'caught' },
]

function TimelineSample() {
  return (
    <section className="flex h-[124px] shrink-0 flex-col border-t border-line bg-shell">
      <header className="flex h-8 shrink-0 items-center gap-2 border-b border-line px-3">
        <ChevronDown size={14} className="text-ink-3" aria-hidden />
        <h2 className="text-xs font-semibold text-ink">Incident timeline</h2>
        <span className="font-mono text-2xs text-ink-3">case clock · minutes from delivery</span>
        <span className="ml-auto font-mono text-xs text-signal">T+120</span>
      </header>
      <ol className="min-h-0 flex-1 overflow-hidden">
        {TIMELINE.map((e) => (
          <li key={e.at} className="grid h-[23px] grid-cols-[56px_88px_1fr_88px_96px] items-center gap-2 border-b border-line/60 px-3 text-xs hover:bg-hover">
            <span className="font-mono text-ink-2">{e.at}</span>
            <span className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-[var(--pf-tracking-label)] [font-stretch:var(--pf-stretch-condensed)]"
              style={{ color: e.phase ? `var(--pf-phase-${PHASES[e.phase].css})` : 'var(--pf-text-secondary)' }}>
              {e.lane === 'attack'
                ? <Crosshair size={12} aria-hidden />
                : <span className="size-2 rounded-[1px]" style={{ background: `var(--pf-phase-${PHASES[e.phase!].css})` }} />}
              {e.lane === 'attack' ? 'Attack' : PHASES[e.phase!].code}
            </span>
            <span className="truncate text-ink">{e.text}</span>
            <span className="font-mono text-2xs text-ink-3">{e.tag ?? ''}</span>
            <span className="flex items-center gap-1 text-2xs font-semibold uppercase tracking-[var(--pf-tracking-label)] [font-stretch:var(--pf-stretch-condensed)]"
              style={{ color: `var(--pf-status-${STATUSES[e.status].css})` }}>
              <StatusGlyph status={e.status} size={12} />{STATUSES[e.status].label}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

/* ---------------- page ---------------- */

const nodeTypes = { sample: SampleNode }
const edgeTypes = { replay: ReplayEdge }

const TYPE_STEPS = [
  ['2xs', 'T1566.002 · technique cell'], ['xs', 'Timeline row, field meta'], ['sm', 'Body UI default'],
  ['md', 'Node title · Human verdict'], ['lg', 'Improved credential-phish'], ['xl', 'Outcome reason'], ['2xl', 'BREACH'],
] as const

export function TokensPreview() {
  const { nodes, edges } = useMemo(buildGraph, [])
  const rows = useMemo(() => STATUS_ORDER.map((s) => {
    const css = STATUSES[s].css
    return {
      s,
      raised: contrast(`--pf-status-${css}`, '--pf-surface-raised'),
      canvas: contrast(`--pf-status-${css}`, '--pf-surface-canvas'),
      wash: s === 'not-reached' ? contrast(`--pf-status-${css}`, '--pf-surface-shell') : contrast(`--pf-status-${css}`, `--pf-status-${css}-wash`),
      line: contrast(`--pf-status-${css}-line`, '--pf-surface-canvas'),
    }
  }), [])

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-shell text-ink">
      {/* top bar */}
      <header className="flex h-[var(--pf-topbar-h)] shrink-0 items-center gap-3 border-b border-line px-3">
        <span className="text-lg font-bold tracking-[-0.01em] [font-stretch:var(--pf-stretch-condensed)]">
          PhishFlow
        </span>
        <span className="h-5 w-px bg-line" />
        <span className="text-sm font-medium">Improved credential-phish playbook</span>
        <span className="rounded-[var(--pf-radius-cell)] border border-line px-1.5 py-px font-mono text-2xs text-ink-3">tokens preview</span>
        <div className="ml-auto flex items-center gap-1.5">
          <span className="mr-2 flex items-center gap-1.5 rounded-[var(--pf-radius-control)] border border-line px-2 py-1 text-xs text-ink-2">
            <span className="size-1.5 rounded-full bg-neutral" />Heuristic (offline)
          </span>
          <span className="mr-2 font-mono text-md text-signal">T+120</span>
          <Button size="sm"><Play />Replay</Button>
          <Button size="sm" variant="secondary"><StepForward />Step</Button>
          <Button size="sm" variant="ghost"><RotateCcw />Reset</Button>
          <Button size="sm" variant="outline">Export SOP</Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* left rail: colour tokens */}
        <aside className="w-[268px] shrink-0 overflow-hidden border-r border-line px-3 py-3">
          <RailHeading>Surfaces</RailHeading>
          <Swatch token="--pf-surface-sunken" role="evidence wells" ring />
          <Swatch token="--pf-surface-canvas" role="canvas ground" ring />
          <Swatch token="--pf-surface-shell" role="bars, rails" ring />
          <Swatch token="--pf-surface-raised" role="nodes, inputs" ring />
          <Swatch token="--pf-surface-overlay" role="popovers" ring />
          <Swatch token="--pf-surface-hover" role="hover fill" ring />
          <RailHeading>Lines</RailHeading>
          <Swatch token="--pf-border-subtle" role="dividers" />
          <Swatch token="--pf-border-strong" role="outlines 3.4:1" />
          <Swatch token="--pf-grid-dot" role="snap grid 16px" />
          <Swatch token="--pf-edge-idle" role="idle edge" />
          <RailHeading>Ink</RailHeading>
          <Swatch token="--pf-text-primary" role={`${ratio(contrast('--pf-text-primary', '--pf-surface-raised'))}:1`} />
          <Swatch token="--pf-text-secondary" role={`${ratio(contrast('--pf-text-secondary', '--pf-surface-raised'))}:1`} />
          <Swatch token="--pf-text-tertiary" role={`${ratio(contrast('--pf-text-tertiary', '--pf-surface-overlay'))}:1 worst`} />
          <RailHeading>Signal</RailHeading>
          <Swatch token="--pf-accent" role="action · focus" />
          <Swatch token="--pf-accent-wash" role="selected row" />
          <RailHeading>NIST 800-61 phases</RailHeading>
          {(Object.keys(PHASES) as NistPhase[]).map((p) => {
            const P = PHASES[p]
            return (
              <div key={p} className="mb-1.5 flex h-[26px] items-center gap-2 rounded-[var(--pf-radius-cell)] px-2"
                style={{ background: `var(--pf-phase-${P.css}-wash)`, borderBottom: `1px solid var(--pf-phase-${P.css}-line)` }}>
                <span className="w-7 font-mono text-2xs font-semibold" style={{ color: `var(--pf-phase-${P.css})` }}>{P.code}</span>
                <span className="truncate text-xs font-medium" style={{ color: `var(--pf-phase-${P.css})` }}>{P.short}</span>
                <span className="ml-auto font-mono text-2xs text-ink-2">{ratio(contrast(`--pf-phase-${P.css}`, `--pf-phase-${P.css}-wash`))}:1</span>
              </div>
            )
          })}
          <RailHeading>Radii · elevation</RailHeading>
          <div className="flex items-end gap-3">
            {[['cell', '2'], ['control', '4'], ['node', '4'], ['panel', '6']].map(([n, v]) => (
              <div key={n} className="flex flex-col items-center gap-1">
                <span className="size-7 border border-line-strong bg-raised" style={{ borderRadius: `var(--pf-radius-${n})` }} />
                <span className="font-mono text-2xs text-ink-3">{n} {v}</span>
              </div>
            ))}
            <div className="ml-auto flex flex-col items-center gap-1">
              <span className="h-7 w-12 rounded-[var(--pf-radius-panel)] border border-line bg-overlay" style={{ boxShadow: 'var(--pf-shadow-overlay)' }} />
              <span className="font-mono text-2xs text-ink-3">overlay</span>
            </div>
          </div>
        </aside>

        {/* centre: race strip, canvas, timeline */}
        <main className="flex min-w-0 flex-1 flex-col">
          <RaceStrip />
          <div className="min-h-0 flex-1">
            <ReactFlow
              defaultNodes={nodes} defaultEdges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} colorMode="dark"
              fitView fitViewOptions={{ padding: { top: '12px', bottom: '12px', left: '60px', right: '136px' } }} snapToGrid snapGrid={[16, 16]}
              nodesConnectable={false}
            >
              <Background variant={BackgroundVariant.Dots} gap={16} size={1.25} />
              <MiniMap pannable zoomable nodeBorderRadius={2} nodeColor={(n) => tokenValue(`--pf-status-${STATUSES[(n.data as SampleData).status].css}-line`)} nodeStrokeColor="transparent" style={{ width: 120, height: 88 }} />
              <Controls showInteractive={false} />
            </ReactFlow>
          </div>
          <TimelineSample />
        </main>

        {/* right rail: status, type, spacing, motion */}
        <aside className="w-[328px] shrink-0 overflow-hidden border-l border-line px-3 py-3">
          <RailHeading>Result states · contrast</RailHeading>
          <div className="grid grid-cols-[1fr_44px_44px_44px_40px] items-center gap-x-1 font-mono text-2xs text-ink-3">
            <span /> <span>raised</span><span>canvas</span><span>wash</span><span>line</span>
          </div>
          {rows.map((r) => {
            const css = STATUSES[r.s].css
            return (
              <div key={r.s} className="mt-1 grid h-[24px] grid-cols-[1fr_44px_44px_44px_40px] items-center gap-x-1 rounded-[var(--pf-radius-cell)] pl-1.5"
                style={{ background: r.s === 'not-reached' ? 'transparent' : `var(--pf-status-${css}-wash)`, border: `1px ${r.s === 'not-reached' ? 'dashed' : 'solid'} var(--pf-status-${css}-line)` }}>
                <span className="flex items-center gap-1.5 text-2xs font-bold uppercase tracking-[var(--pf-tracking-label)] [font-stretch:var(--pf-stretch-condensed)]" style={{ color: `var(--pf-status-${css})` }}>
                  <StatusGlyph status={r.s} size={13} />{STATUSES[r.s].label}
                </span>
                {[r.raised, r.canvas, r.wash, r.line].map((v, i) => (
                  <span key={i} className="font-mono text-2xs text-ink-2">{ratio(v)}</span>
                ))}
              </div>
            )
          })}

          <RailHeading>Execution states · not results</RailHeading>
          <div className="flex flex-col gap-1">
            <div className="flex h-[24px] items-center gap-1.5 rounded-[var(--pf-radius-cell)] border border-running bg-running-wash px-1.5 text-running">
              <Timer size={13} strokeWidth={2} aria-hidden />
              <span className="text-2xs font-bold uppercase tracking-[var(--pf-tracking-label)] [font-stretch:var(--pf-stretch-condensed)]">Running</span>
              <span className="ml-auto font-mono text-2xs">until T+107</span>
            </div>
            <div className="flex h-[24px] items-center gap-1.5 rounded-[var(--pf-radius-cell)] border border-pending-line bg-pending-wash px-1.5 text-pending">
              <Hourglass size={13} strokeWidth={2} aria-hidden />
              <span className="text-2xs font-semibold [font-stretch:var(--pf-stretch-condensed)]">Controls applied · outcome pending</span>
              <span className="ml-auto font-mono text-2xs">{ratio(contrast('--pf-pending', '--pf-pending-wash'))}:1</span>
            </div>
          </div>

          <RailHeading>Type · Archivo + Red Hat Mono</RailHeading>
          {TYPE_STEPS.map(([k, sample]) => (
            <div key={k} className="flex items-baseline gap-2 overflow-hidden whitespace-nowrap">
              <span className="w-7 shrink-0 font-mono text-2xs text-ink-3">{k}</span>
              <span
                className={k === '2xl' ? 'font-bold uppercase text-missed [font-stretch:var(--pf-stretch-wide)]' : k === '2xs' ? 'font-mono text-ink-2' : k === 'md' || k === 'lg' ? 'font-semibold' : ''}
                style={{ fontSize: `var(--pf-text-${k})`, lineHeight: `var(--pf-leading-${k})` }}
              >{sample}</span>
            </div>
          ))}
          <div className="mt-1 flex items-baseline gap-2">
            <span className="w-7 shrink-0 font-mono text-2xs text-ink-3">mono</span>
            <span className="font-mono text-xs text-ink-2">T+072 · 0.70 · myaccount.google.com-securitysettingpage.tk</span>
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="w-7 shrink-0 font-mono text-2xs text-ink-3">band</span>
            <span className="text-2xs font-semibold uppercase tracking-[var(--pf-tracking-label)] text-ink-2 [font-stretch:var(--pf-stretch-condensed)]">Containment &amp; Recovery · condensed 84%</span>
          </div>

          <RailHeading>Spacing · 4px base</RailHeading>
          <div className="flex items-end gap-2">
            {[['0-5', 2], ['1', 4], ['1-5', 6], ['2', 8], ['3', 12], ['4', 16], ['5', 20], ['6', 24], ['8', 32], ['10', 40]].map(([k, v]) => (
              <div key={k} className="flex flex-col items-center gap-1">
                <span className="w-2.5 bg-ink-3" style={{ height: `var(--pf-space-${k})` }} />
                <span className="font-mono text-2xs text-ink-3">{v}</span>
              </div>
            ))}
          </div>

          <RailHeading>Motion</RailHeading>
          {[['instant', 90, 'press'], ['fast', 140, 'hover, focus'], ['base', 200, 'status change'], ['slow', 280, 'panel collapse'], ['resolve', 600, 'node resolves'], ['token', 700, 'token per edge @1x']].map(([k, ms, use]) => (
            <div key={k} className="flex h-[18px] items-center gap-2">
              <span className="w-14 shrink-0 font-mono text-2xs text-ink-2">{k}</span>
              <span className="h-1 rounded-[1px] bg-signal" style={{ width: `${(ms as number) / 9}px` }} />
              <span className="font-mono text-2xs text-ink-3">{ms}ms</span>
              <span className="ml-auto truncate text-2xs text-ink-3">{use}</span>
            </div>
          ))}
          <div className="mt-1 font-mono text-2xs text-ink-3">ease-out (0.16,1,0.3,1) · reduced motion → 0ms, token steps</div>
        </aside>
      </div>
    </div>
  )
}
