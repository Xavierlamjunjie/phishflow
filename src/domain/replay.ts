import { EVALUATORS, analysisKind, verifiedChecks, effectiveDuration, type AiReading, type EvalContext, type Reply } from './evaluators'
import { findEntry, validatePlaybook, type GraphIssue } from './graph'
import type {
  CaseFile, ControlId, Evidence, NodeStatus, Playbook, TriageResult, Verdict,
} from './types'

export interface NodeResult { status: NodeStatus; startMin: number | null; endMin: number | null; note: string;
  evidence: Evidence[]; controls: ControlId[]; verdict?: Verdict;
  /** AI triage only: the label, the thresholded weight and the agreement with the case, kept apart (Fix 2). */
  aiReading?: AiReading }
export interface TimelineEvent { tMin: number; side: 'attack' | 'defence'; text: string;
  status: NodeStatus | 'happened' | 'prevented'; nodeId?: string; stepId?: string; attackId?: string }
/** A message that reached the user: when, what it said, and which step sent it. */
export interface DeliveredReply { tMin: number; kind: Reply; nodeId: string }
/** breach: the whole chain happened. contained: it was stopped, but only after the attacker had used the account.
 * stopped: it was stopped before that. */
export type OutcomeKind = 'breach' | 'contained' | 'stopped'
export interface ReplayResult { ok: true;
  /** warnedAt: set when the chain stopped because a warning reached a user who waits on the reply, and the click
   * never happened. It is the time that warning was delivered. */
  outcome: { kind: OutcomeKind; reason: string; stoppedAtStepId: string | null; warnedAt?: number };
  nodeResults: Record<string, NodeResult>; path: Array<{ nodeId: string; viaEdgeId: string | null }>;
  events: TimelineEvent[]; warnings: GraphIssue[];
  /** Replies delivered to the user, in case-time order. The analyst's verdict alone is not one. */
  replies: DeliveredReply[] }
export type ReplayOutput = ReplayResult | { ok: false; issues: GraphIssue[] }

/** The first time the attacker used the account (ATT&CK T1078, Valid Accounts), or undefined if they never did. */
export function accountAccess(events: TimelineEvent[]): TimelineEvent | undefined {
  return events.find((e) => e.side === 'attack' && e.status === 'happened' && /^T1078(\.|$)/.test(e.attackId ?? ''))
}

/** The case time a replay completes at: its last engine event (0 for no events or no result). */
export function replayEnd(output: ReplayOutput | null | undefined): number {
  if (!output?.ok || output.events.length === 0) return 0
  return Math.max(...output.events.map((e) => e.tMin))
}

/** A triage input for a probe run; no step reads it unless the probe reaches an AI triage step. */
const PROBE_AI: TriageResult = { label: 'benign', score: 0, reasons: [], attackTags: [], provider: 'heuristic' }

/**
 * Whether replaying this playbook reaches an AI triage step (false for a graph that cannot replay). Exact, not a
 * guess: until a replay reaches an AI step, no AI evidence has entered the walk, so the route it takes cannot depend
 * on the AI. A probe with any triage input therefore reaches an AI step exactly when the real replay does.
 */
export function replayReachesAi(p: Playbook, c: CaseFile, scenarioId: string): boolean {
  const ai = p.nodes.filter((n) => n.kind === 'aiTriage')
  if (ai.length === 0) return false
  const probe = simulate(p, c, scenarioId, PROBE_AI)
  return probe.ok && ai.some((n) => probe.nodeResults[n.id].startMin !== null)
}

const BLOCKING = new Set<GraphIssue['code']>(['no-entry', 'multiple-entries', 'cycle', 'dangling-edge'])

export const CONTROL_LABEL: Record<ControlId, string> = {
  userWarned: 'User warned',
  credentialsReset: 'Credentials reset',
  sessionsRevoked: 'Sessions revoked',
  mfaEnforced: 'MFA enforced',
  domainBlocked: 'Domain blocked',
  emailPurged: 'Email purged',
}
const labels = (ks: ControlId[]) => ks.map((k) => CONTROL_LABEL[k]).join(', ')

interface Prevented { stepId: string; t: number; controls: ControlId[]; neverClicked: boolean }

export function simulate(p: Playbook, c: CaseFile, scenarioId: string, ai: TriageResult): ReplayOutput {
  const all = validatePlaybook(p)
  const blocking = all.filter((i) => BLOCKING.has(i.code))
  if (blocking.length) return { ok: false, issues: blocking }
  const warnings = all.filter((i) => !BLOCKING.has(i.code))
  const scenario = c.scenarios.find((s) => s.id === scenarioId)
  if (!scenario) throw new Error(`Unknown scenario '${scenarioId}'`)

  const nodeResults: Record<string, NodeResult> = {}
  for (const n of p.nodes) {
    nodeResults[n.id] = { status: 'not-reached', startMin: null, endMin: null, note: '', evidence: [], controls: [] }
  }
  const path: ReplayResult['path'] = []
  const events: TimelineEvent[] = []
  const controlTimes: Partial<Record<ControlId, number>> = {}
  const nodeById = new Map(p.nodes.map((n) => [n.id, n]))
  let walkEnd = 0
  const replies: DeliveredReply[] = []

  // 2. Defence walk
  if (scenario.reportedAtMin === null) {
    for (const n of p.nodes) nodeResults[n.id].note = 'Never reported'
  } else {
    const ctx: EvalContext = { caseFile: c, evidence: [], verdict: null, ai, analysesRun: 0, cleanAnalyses: 0,
      intakeChannel: null }
    // One replay has one AI input. Only the first AI triage step whose reading counts adds that reading's evidence
    // and analysis; a later AI step reusing the same reading is shown but not counted again.
    let aiCountedBy: string | null = null
    // Checks that already came back clean. A clean step counts toward Benign only if it adds a check not seen clean
    // before: the same check twice inspects the same signal, so it is one analysis, not two.
    const cleanChecks = new Set<string>()
    // Checks that already produced a finding, and the step that found it. The same check finding the same thing
    // again is one piece of evidence, not two: a repeat is shown but adds 0.
    const foundBy = new Map<string, string>()
    let t = scenario.reportedAtMin
    walkEnd = t
    const visited = new Set<string>()
    const walk = (id: string, via: string | null) => {
      if (visited.has(id)) return
      visited.add(id)
      const node = nodeById.get(id)!
      const startMin = t
      if (node.kind === 'reportIntake' && typeof node.config.channel === 'string') ctx.intakeChannel = node.config.channel
      let res = EVALUATORS[node.kind](node, ctx)
      const endMin = t + effectiveDuration(node)
      t = endMin
      walkEnd = Math.max(walkEnd, endMin)
      const countedAi = node.kind === 'aiTriage' && res.aiReading?.counted === true
      const repeatAi = countedAi && aiCountedBy !== null
      if (countedAi && aiCountedBy === null) aiCountedBy = id
      // A repeat stores its effective contribution (weight 0) in the result, so everything that reads the result
      // (the verdict's evidence list and combined strength in the inspector) agrees with the engine.
      if (repeatAi) {
        res = { ...res, note: `${res.note} · same AI reading as an earlier step, counted once`,
          evidence: res.evidence.map((e) => ({ ...e, text: `${e.text} · already counted, adds 0`, weight: 0 })),
          aiReading: { ...res.aiReading!, weight: 0, alreadyCountedBy: aiCountedBy! } }
      }
      const kind = repeatAi ? 'none' : analysisKind(node, res)
      if (kind !== 'none') ctx.analysesRun++
      if (kind === 'clean') {
        const fresh = verifiedChecks(node, res).filter((k) => !cleanChecks.has(k))
        for (const k of fresh) cleanChecks.add(k)
        if (fresh.length > 0) ctx.cleanAnalyses = (ctx.cleanAnalyses ?? 0) + 1
      }
      // After the analysis kind is decided: a step that found something again is still a step that found something.
      if (res.evidence.some((e) => e.check !== undefined && e.weight > 0 && foundBy.has(e.check))) {
        res = { ...res, evidence: res.evidence.map((e) => {
          const first = e.check !== undefined && e.weight > 0 ? foundBy.get(e.check) : undefined
          return first === undefined ? e
            : { ...e, text: `${e.text} · already found by ${nodeById.get(first)!.label}, adds 0`, weight: 0 }
        }) }
      }
      for (const e of res.evidence) if (e.check !== undefined && e.weight > 0 && !foundBy.has(e.check)) foundBy.set(e.check, id)
      ctx.evidence.push(...res.evidence)
      for (const k of res.controls) controlTimes[k] = Math.min(controlTimes[k] ?? Infinity, endMin)
      if (res.verdict) ctx.verdict = res.verdict
      if (res.reply) replies.push({ tMin: endMin, kind: res.reply, nodeId: id })
      nodeResults[id] = { status: res.status, startMin, endMin, note: res.note, evidence: res.evidence,
        controls: res.controls, verdict: res.verdict, ...(res.aiReading ? { aiReading: res.aiReading } : {}) }
      path.push({ nodeId: id, viaEdgeId: via })
      const out = p.edges.filter((e) => e.source === id)
      if (node.kind === 'decision') {
        const edge = out.find((e) => e.branch !== undefined && e.branch === ctx.verdict)
        nodeResults[id].note = edge ? `Routed: ${ctx.verdict}` : `No route for '${ctx.verdict ?? 'none'}'`
        events.push({ tMin: endMin, side: 'defence', text: `${node.label}: ${nodeResults[id].note}`,
          status: res.status, nodeId: id })
        if (edge) walk(edge.target, edge.id)
        return
      }
      events.push({ tMin: endMin, side: 'defence', text: `${node.label}: ${res.note}`, status: res.status,
        nodeId: id })
      for (const e of out) walk(e.target, e.id)
    }
    walk(findEntry(p)!, null)
  }

  // 3. Attack timeline
  const chain = c.attackChain
  const clickIdx = chain.findIndex((s) => s.id === 'click')
  // A user who waits on the reply (onBenignVerdict) acts on the first one that reaches them: an all-clear leads to
  // the click, a warning means they never click. No reply at all: they click once the defence walk is over.
  replies.sort((a, b) => a.tMin - b.tMin)
  const firstReply = replies[0] as DeliveredReply | undefined
  let clickTime: number | null
  let neverClickTime = 0
  if (scenario.click.mode === 'fixed') clickTime = scenario.click.atMin
  else if (firstReply?.kind === 'all-clear') clickTime = firstReply.tMin + scenario.click.delayMin
  else if (firstReply?.kind === 'warning') { clickTime = null; neverClickTime = firstReply.tMin }
  else clickTime = walkEnd + scenario.click.delayMin   // no reply ever reached the user: clicks unwarned

  const happened: Array<{ stepId: string; t: number }> = []
  let prevented: Prevented | null = null
  for (let i = 0; i < chain.length && !prevented; i++) {
    const s = chain[i]
    if (i >= clickIdx && clickTime === null) {
      events.push({ tMin: neverClickTime, side: 'attack', status: 'prevented', stepId: s.id, attackId: s.attackId,
        text: `${s.label}: never happens, a warning reached the user` })
      // Only the warning stopped this: the user never tried the click, so no other control was tested against it.
      prevented = { stepId: s.id, t: neverClickTime, neverClicked: true,
        controls: (['userWarned'] as ControlId[]).filter((k) => (controlTimes[k] ?? Infinity) <= neverClickTime) }
      break
    }
    const ts = i < clickIdx ? 0 : s.id === 'click' ? clickTime! : clickTime! + (s.afterClickMin ?? 0)
    const hit = s.preventedBy.filter((k) => (controlTimes[k] ?? Infinity) <= ts)
    if (hit.length) {
      events.push({ tMin: ts, side: 'attack', text: `${s.label}: prevented by ${labels(hit)}`,
        status: 'prevented', stepId: s.id, attackId: s.attackId })
      prevented = { stepId: s.id, t: ts, controls: hit, neverClicked: false }
    } else {
      happened.push({ stepId: s.id, t: ts })
      events.push({ tMin: ts, side: 'attack', text: s.label, status: 'happened', stepId: s.id, attackId: s.attackId })
    }
  }

  // 4. Outcome
  let outcome: ReplayResult['outcome']
  const pv = prevented as Prevented | null
  if (!pv) {
    outcome = { kind: 'breach', stoppedAtStepId: null,
      reason: `${chain[chain.length - 1].label} at T+${happened[happened.length - 1].t}` }
  } else {
    const label = chain.find((x) => x.id === pv.stepId)!.label
    const access = accountAccess(events)
    const verb = access ? 'Contained' : 'Stopped'
    const reason = pv.neverClicked
      ? `Stopped at ${label}: a warning reached the user (T+${pv.t})`
      : `${verb} at ${label}: ${labels(pv.controls)} ${Math.min(...pv.controls.map((k) => controlTimes[k]!)) < pv.t ? 'before' : 'by'} T+${pv.t}${access ? `, after ${access.text} at T+${access.tMin}` : ''}`
    outcome = { kind: access ? 'contained' : 'stopped', stoppedAtStepId: pv.stepId, reason, ...(pv.neverClicked ? { warnedAt: pv.t } : {}) }
  }

  // 5. Status upgrades
  for (const r of Object.values(nodeResults)) {
    if (r.endMin === null || r.controls.length === 0) continue
    const end = r.endMin
    if (pv && r.controls.some((k) => pv.controls.includes(k) && end <= pv.t)) { r.status = 'caught'; continue }
    const late = r.controls.some((k) => happened.some((h) =>
      chain.find((x) => x.id === h.stepId)!.preventedBy.includes(k) && h.t < end))
    if (late) r.status = 'too-late'
  }

  // Defence events carry each node's final status (after the upgrades above)
  for (const e of events) if (e.side === 'defence' && e.nodeId) e.status = nodeResults[e.nodeId].status

  // 6. Sort: defence before attack at equal times (sort is stable)
  events.sort((a, b) => a.tMin - b.tMin || (a.side === b.side ? 0 : a.side === 'defence' ? -1 : 1))
  return { ok: true, outcome, nodeResults, path, events, warnings, replies }
}
