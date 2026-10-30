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
// The node, edge, palette, top bar (frame, identity, replay controls, AI pill), attack strip, outcome banner,
// timeline, canvas chrome and inspector are the editor's own shared components, and the node and edge looks come
// from the shared replayView rules, so the preview and the app render from one source.
import { Position, ReactFlow, type Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { ChevronDown, Columns2, FileText } from 'lucide-react'
import { Button } from '@/ui/components/ui/button'
import { simulate, type ReplayResult } from '@/domain/replay'
import type { CaseFile, Playbook, PlaybookNode } from '@/domain/types'
import caseJson from '@/cases/podesta-2016.json'
import playbookJson from '@/playbooks/improved-credential-phish.json'
import { HANDLE_Y, NODE_H, NODE_W, PORT_X, cap, nodeCodes, scenarioShort } from '@/ui/vocab'
import { nodeTypes, type NodeLook, type PlaybookFlowNode, type Port } from '@/ui/PlaybookNodeView'
import { EDGE_STYLE, edgeTypes, type EdgeLook, type FlowEdgeData, type PlaybookFlowEdge } from '@/ui/FlowEdge'
import { Palette } from '@/ui/Palette'
import { AiPill, FauxSelect, ReplayControls, TopBarFrame, TopBarIdentity } from '@/ui/TopBar'
import { CanvasChrome, MAX_ZOOM, MINIMAP_W, MIN_ZOOM } from '@/ui/Canvas'
import { Inspector } from '@/ui/Inspector'
import { AttackStrip } from '@/ui/AttackStrip'
import { OutcomeBanner } from '@/ui/OutcomeBanner'
import { Timeline, timelineRows } from '@/ui/Timeline'
import { EDGE_RANK, edgeLooker, nodeReplayView } from '@/ui/replayView'
import { replayFacts, type RunState } from '@/ui/replayFacts'

/* ================= inputs ================= */

const q = new URLSearchParams(window.location.search)
const SCENARIO = 'assume-breach'
const CASE = caseJson as unknown as CaseFile
const PLAYBOOK = playbookJson as unknown as Playbook
const SIM = simulate(PLAYBOOK, CASE, SCENARIO, CASE.cachedAi!)
const R = SIM.ok ? SIM : null

const LAST_EVENT = R ? Math.max(...R.events.map((e) => e.tMin)) : 0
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

/* ================= replay facts, derived from the engine and gated by the clock (shared rules) ================= */

const F = R ? replayFacts(CASE, R, CLOCK, isComplete, SCENARIO) : null
const nodeLook = (id: string): NodeLook => F!.nodeLook(id)

/* ================= canvas layout (3 columns x 3 rows, wrap edges between rows) ================= */

const COLS = [0, 320, 640]
const ROWS = [0, 180, 368]
const GRAPH_W = COLS[2] + NODE_W
const POS: Record<string, [number, number]> = {
  intake: [COLS[0], ROWS[0]], headers: [COLS[1], ROWS[0]], urls: [COLS[2], ROWS[0]],
  ai: [COLS[0], ROWS[1]], verdict: [COLS[1], ROWS[1]], decision: [COLS[2], ROWS[1]],
  contain: [COLS[0], ROWS[2]], notify: [COLS[1], ROWS[2]], lessons: [COLS[2], ROWS[2]],
}
/** Node codes (DA-03): numbered per phase in playbook order, which is the grid's row-major order. */
const codeOf = nodeCodes(PLAYBOOK.nodes)

/* ================= graph from the playbook + simulate() ================= */

/** What the shared node draws, derived from the engine result and gated by the preview's case clock. */
function nodeData(n: PlaybookNode, ports: Port[]): PlaybookFlowNode['data'] {
  return { pnode: n, ports, clipPorts: true, code: codeOf[n.id], ...nodeReplayView(PLAYBOOK, F!, CASE.cachedAi, n) }
}

function buildGraph(): { nodes: PlaybookFlowNode[]; edges: PlaybookFlowEdge[] } {
  const lookOf: (e: Playbook['edges'][number]) => EdgeLook = edgeLooker(F!)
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
  const nodes: PlaybookFlowNode[] = PLAYBOOK.nodes.map((n) => ({
    id: n.id, type: 'playbook', position: { x: POS[n.id][0], y: POS[n.id][1] },
    data: nodeData(n, PORTS[n.id]), selected: n.id === SELECT,
  }))
  const edges: PlaybookFlowEdge[] = PLAYBOOK.edges.map((e) => {
    const data: FlowEdgeData = { look: lookOf(e), route: 'row' }
    const edge: PlaybookFlowEdge = { id: e.id, source: e.source, target: e.target, type: 'playbook', data, sourceHandle: 's', targetHandle: 't' }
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
  edges.sort((a, b) => EDGE_RANK[a.data!.look] - EDGE_RANK[b.data!.look])
  return { nodes, edges }
}

/* ================= top bar (rule 1: one row, reserved widths; shared frame, identity, controls and AI pill) ================= */

function TopBar() {
  const scenario = CASE.scenarios.find((s) => s.id === SCENARIO)!
  return (
    <TopBarFrame
      // Left: identity · case · playbook · scenario
      left={
        <TopBarIdentity caseTitle={CASE.title} name={PLAYBOOK_NAME} scenario={
          <span title={scenario.label} className="shrink-0">
            <FauxSelect className="w-[var(--pf-scenario-w)]"><span className="truncate">{scenarioShort(scenario.id, scenario.label)}</span></FauxSelect>
          </span>
        } />
      }
      // Centre: replay controls · case clock · state chip
      centre={<ReplayControls run={RUN} clock={CLOCK} speed={1} />}
      // Right, quieter: AI provenance · Compare · File menu
      right={
        <>
          <AiPill ai={CASE.cachedAi!} />
          <Button size="sm" variant="ghost" className="text-ink-2"><Columns2 />Compare</Button>
          <Button size="sm" variant="ghost" className="text-ink-2" aria-haspopup="menu" title="Save, Load, Export SOP"><FileText />File<ChevronDown className="text-ink-3" /></Button>
        </>
      }
    />
  )
}

/* ================= timeline (rule 2: control time and result time are separate rows; shared rows and component) ================= */

function PreviewTimeline() {
  const running = !isComplete ? PLAYBOOK.nodes.find((n) => nodeLook(n.id) === 'running') : undefined
  return (
    <Timeline rows={timelineRows(PLAYBOOK, F!, CASE.cachedAi, codeOf)} clock={CLOCK} run={RUN} selectedNodeId={SELECT}
      running={running && { label: running.label, until: R!.nodeResults[running.id].endMin!, code: codeOf[running.id] }} />
  )
}

/* ================= page ================= */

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
      <AttackStrip caseFile={CASE} scenarioId={SCENARIO} facts={F!} run={RUN} clock={CLOCK}
        outcome={isComplete ? <OutcomeBanner result={R} facts={F!} /> : undefined} />
      <div className="flex min-h-0 flex-1">
        <Palette open={PALETTE_OPEN} />
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <ReactFlow<PlaybookFlowNode, PlaybookFlowEdge>
              defaultNodes={nodes} defaultEdges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} colorMode="dark"
              defaultViewport={{ x, y: 16, zoom: 1 }} minZoom={MIN_ZOOM} maxZoom={MAX_ZOOM}
              nodesConnectable={false} attributionPosition="top-right" panOnScroll
            >
              <CanvasChrome showMinimap={showMinimap} lookOf={(n: Node) => nodeLook(n.id)} />
            </ReactFlow>
          </div>
          <PreviewTimeline />
        </main>
        <Inspector playbook={PLAYBOOK} caseFile={CASE} selectedNodeId={SELECT} output={R} clock={CLOCK} complete={isComplete} scenarioId={SCENARIO} evidenceOpen={EVIDENCE_OPEN} />
      </div>
    </div>
  )
}
