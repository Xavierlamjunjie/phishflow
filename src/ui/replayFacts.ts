// Replay facts derived from the engine result and gated by the case clock (DESIGN.md: execution state is not a
// result; the reveal rule; lead time vs countdown). Shared by the inspector and the ?layout preview, so both read
// one set of rules. Pure: no React, no store.
import { CONTROL_LABEL, type ReplayResult, type TimelineEvent } from '@/domain/replay'
import type { AttackStep, CaseFile, ControlId, NodeStatus } from '@/domain/types'
import type { NodeLook } from '@/ui/PlaybookNodeView'

/* ---------- attack-step vocabulary (shipped case ids; any other step falls back to its label) ---------- */

/** Short names for the strip and lists. */
export const STEP_SHORT: Record<string, string> = {
  delivered: 'Email delivered', click: 'User clicks link', credentialsEntered: 'Credentials entered',
  attackerLogin: 'Attacker logs in', mailboxCollection: 'Mailbox collected',
}
/** Past-tense label for a step the defence prevented (strip, resolved state). */
export const STEP_BLOCKED: Record<string, string> = {
  delivered: 'Delivery blocked', click: 'Click prevented', credentialsEntered: 'Entry blocked',
  attackerLogin: 'Login blocked', mailboxCollection: 'Collection blocked',
}
/** The step as an event noun, for countdowns ("Login attempt in 15 min"). */
export const STEP_EVENT: Record<string, string> = {
  delivered: 'Delivery', click: 'Link click', credentialsEntered: 'Credential entry',
  attackerLogin: 'Login attempt', mailboxCollection: 'Mailbox collection',
}
export const stepShort = (s: AttackStep) => STEP_SHORT[s.id] ?? s.label
export const stepEventName = (s: AttackStep) => STEP_EVENT[s.id] ?? s.label
/** The step as the actor's action, for "User click · waiting on verdict". */
export const stepWaitName = (s: AttackStep) => (s.id === 'click' ? 'User click' : stepShort(s))

/* ---------- control names (ruling R22: never show a raw control id) ---------- */

export const mins = (m: number) => `${m} min`
export const controlLabels = (ks: ControlId[]) => ks.map((k) => CONTROL_LABEL[k]).join(', ')
const CONTROL_ID = new RegExp(`\\b(${Object.keys(CONTROL_LABEL).join('|')})\\b`, 'g')
/** Domain text (notes, event text) with every known control id replaced by its label. */
export const controlText = (s: string) => s.replace(CONTROL_ID, (k) => CONTROL_LABEL[k as ControlId])

/* ---------- facts ---------- */

export type Decider = { at: number; stepId: string | null }
export type StepLook = NodeStatus | 'scheduled'

export interface ReplayFacts {
  result: ReplayResult
  /** Case clock in minutes from delivery; -1 = Ready (nothing has happened on screen yet). */
  clock: number
  /** The replay has reached its last engine event. */
  complete: boolean
  lastEvent: number
  attackEvents: TimelineEvent[]
  /** The attack event that stopped the chain, if any. */
  stopEvent: TimelineEvent | undefined
  stepById(id: string): AttackStep
  stepEvent(id: string): TimelineEvent | undefined
  stepAt(id: string): number | null
  /**
   * The step's time as far as the clock may show it (I6, R26): null while it still depends on something that has
   * not happened yet (a click that waits on the verdict), and for a step that can never run.
   */
  stepTime(id: string): number | null
  shown(tMin: number): boolean
  chainOver(): boolean
  racedSteps(controls: ControlId[]): AttackStep[]
  decider(nodeId: string): Decider
  nodeLook(nodeId: string): NodeLook
  stepLook(s: AttackStep): StepLook
  nextStep(): NextStep | null
  tooLateFacts(nodeId: string): {
    end: number; missed: TimelineEvent[]; alsoDone: TimelineEvent[]; still: { s: AttackStep; at: number | null } | undefined
  }
}

/** The next attack step: its time, or null with waiting:'verdict' when the click still waits on the verdict. */
export type NextStep = { step: AttackStep; at: number; waiting?: undefined } | { step: AttackStep; at: null; waiting: 'verdict' }

/** The last engine event's case time: the clock value at which a replay is complete. */
export const lastEventOf = (r: ReplayResult) => (r.events.length ? Math.max(...r.events.map((e) => e.tMin)) : 0)

/**
 * scenarioId: the scenario the result was simulated for. When its click waits on the verdict (onBenignVerdict),
 * the click and every step timed after it have no time on screen until a verdict has reached the user (R26).
 * Omitted: the click time is treated as fixed.
 */
export function replayFacts(caseFile: CaseFile, result: ReplayResult, clock: number, complete = clock >= lastEventOf(result), scenarioId?: string): ReplayFacts {
  const R = result
  const lastEvent = lastEventOf(R)
  const stepById = (id: string) => caseFile.attackChain.find((s) => s.id === id)!
  const attackEvents = R.events.filter((e) => e.side === 'attack')
  const stepEvent = (id: string) => attackEvents.find((e) => e.stepId === id)
  const stopEvent = attackEvents.find((e) => e.status === 'prevented')
  const shown = (tMin: number) => tMin <= clock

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
  /**
   * When the click's time becomes known on the case clock. A fixed click is known from the start. A click that
   * waits on the verdict is known once the first human verdict reaches the user, or, if no verdict ever does,
   * once the defence walk ends (the engine's rule, R12).
   */
  const chain = caseFile.attackChain
  const clickIdx = chain.findIndex((s) => s.id === 'click')
  const scenario = scenarioId ? caseFile.scenarios.find((s) => s.id === scenarioId) : undefined
  const clickKnownAt = (() => {
    if (scenario?.click.mode !== 'onBenignVerdict') return Number.NEGATIVE_INFINITY
    const ends = Object.values(R.nodeResults)
    const verdicts = ends.filter((r) => r.verdict !== undefined && r.endMin !== null).map((r) => r.endMin!)
    if (verdicts.length) return Math.min(...verdicts)
    const walk = ends.filter((r) => r.endMin !== null).map((r) => r.endMin!)
    return walk.length ? Math.max(...walk) : 0
  })()
  const timeKnown = (id: string) => {
    const i = chain.findIndex((s) => s.id === id)
    return i < clickIdx || clock >= clickKnownAt
  }
  const stepTime = (id: string) => (timeKnown(id) ? stepAt(id) : null)

  /** Once the clock passes the event that stopped the chain, no later attack step can still come. */
  const chainOver = () => complete || (stopEvent !== undefined && shown(stopEvent.tMin))

  /** Steps whose preventedBy list includes one of these controls. */
  const racedSteps = (controls: ControlId[]) =>
    caseFile.attackChain.filter((s) => s.preventedBy.some((k) => controls.includes(k)))

  /**
   * When a node's result becomes known on the case clock (execution state != result state).
   * - no controls: when the node finishes
   * - caught: when the attack step it blocked is attempted
   * - too late: the step it needed to beat already happened, so when the node finishes
   * - anything else with controls: once the attack side has settled
   */
  function decider(id: string): Decider {
    const r = R.nodeResults[id]
    const end = r.endMin ?? Number.POSITIVE_INFINITY
    if (r.controls.length === 0) return { at: end, stepId: null }
    if (r.status === 'caught' && stopEvent) return { at: Math.max(end, stopEvent.tMin), stepId: stopEvent.stepId! }
    if (r.status === 'too-late') {
      const h = attackEvents.find((e) => e.status === 'happened' && e.tMin < end
        && stepById(e.stepId!).preventedBy.some((k) => r.controls.includes(k)))
      return { at: end, stepId: h?.stepId ?? null }
    }
    return { at: Math.max(end, lastEvent), stepId: null }
  }

  function nodeLook(id: string): NodeLook {
    const r = R.nodeResults[id]
    if (r.startMin === null || r.endMin === null) return complete ? 'not-reached' : 'waiting'
    if (clock < r.startMin) return 'waiting'
    if (clock < r.endMin) return 'running'
    if (clock < decider(id).at) return 'pending'
    return r.status
  }

  function stepLook(s: AttackStep): StepLook {
    const ev = stepEvent(s.id)
    if (!ev) return complete ? 'not-reached' : 'scheduled'
    if (!shown(ev.tMin)) return 'scheduled'
    if (ev.status === 'prevented') return 'caught'
    return s.preventedBy.length === 0 ? 'neutral' : 'missed'
  }

  /** The first attack step still ahead of the clock (the strip's next-attack box). */
  function nextStep(): NextStep | null {
    if (chainOver()) return null
    for (const s of chain) {
      const ev = stepEvent(s.id)
      if (ev && shown(ev.tMin)) continue // already happened (or prevented) on the clock
      // Its time still depends on the verdict: say so instead of counting down to a time that is not known yet.
      if (!timeKnown(s.id)) return { step: chain[clickIdx], at: null, waiting: 'verdict' }
      const at = stepAt(s.id)
      if (at !== null && at > clock) return { step: s, at }
    }
    return null
  }

  /** Too-late explanation for a node, from the engine's preventedBy lists and step times. */
  function tooLateFacts(id: string) {
    const r = R.nodeResults[id]
    const end = r.endMin!
    const past = attackEvents.filter((e) => e.status === 'happened' && e.tMin < end)
    const missed = past.filter((e) => stepById(e.stepId!).preventedBy.some((k) => r.controls.includes(k)))
    const alsoDone = past.filter((e) => !missed.includes(e) && stepById(e.stepId!).preventedBy.length > 0)
    const still = caseFile.attackChain
      .map((s) => ({ s, at: stepAt(s.id) }))
      .find(({ s, at }) => at !== null && at >= end && s.preventedBy.length > 0)
    return { end, missed, alsoDone, still }
  }

  return {
    result: R, clock, complete, lastEvent, attackEvents, stopEvent, stepById, stepEvent, stepAt, stepTime, shown, chainOver,
    racedSteps, decider, nodeLook, stepLook, nextStep, tooLateFacts,
  }
}

/**
 * Evidence a human verdict weighed: everything produced by the steps the token passed before the given node
 * (for Containment / User notification: before the human verdict that routed to it). Engine order.
 */
export function evidenceBefore(result: ReplayResult, nodeKindOf: (id: string) => string | undefined, nodeId: string) {
  const order = result.path.map((p) => p.nodeId)
  const at = order.indexOf(nodeId)
  if (at < 0) return []
  let upto = at
  if (nodeKindOf(nodeId) !== 'humanVerdict') {
    for (let i = at - 1; i >= 0; i--) if (nodeKindOf(order[i]) === 'humanVerdict') { upto = i; break }
  }
  return order.slice(0, upto).flatMap((id) => result.nodeResults[id]?.evidence ?? [])
}

/**
 * The evidence a human verdict weighed, as far as the case clock has got (reveal rule): only items from steps
 * that have finished (endMin <= clock). Until the replay completes, a step the token has not reached reads like
 * one it will reach (the evidence so far on the path), so the evidence count never gives the route away early.
 */
export function evidenceAt(F: Pick<ReplayFacts, 'result' | 'clock' | 'complete'>, nodeKindOf: (id: string) => string | undefined, nodeId: string) {
  const R = F.result
  const done = (id: string) => { const end = R.nodeResults[id]?.endMin; return end !== null && end !== undefined && end <= F.clock }
  const onPath = R.path.some((p) => p.nodeId === nodeId)
  if (onPath) {
    const order = R.path.map((p) => p.nodeId)
    const at = order.indexOf(nodeId)
    let upto = at
    if (nodeKindOf(nodeId) !== 'humanVerdict') {
      for (let i = at - 1; i >= 0; i--) if (nodeKindOf(order[i]) === 'humanVerdict') { upto = i; break }
    }
    return order.slice(0, upto).filter(done).flatMap((id) => R.nodeResults[id]?.evidence ?? [])
  }
  if (F.complete) return []
  // Not on the path, but the replay has not said so yet: the evidence the path has produced so far, up to its
  // first human verdict.
  const order = R.path.map((p) => p.nodeId)
  const verdictAt = order.findIndex((id) => nodeKindOf(id) === 'humanVerdict')
  return order.slice(0, verdictAt < 0 ? order.length : verdictAt).filter(done).flatMap((id) => R.nodeResults[id]?.evidence ?? [])
}

/* ---------- run state and the pre-replay schedule (shared by the top bar, strip and timeline) ---------- */

/** The player's state as the top bar's state chip names it (defined with the clock, in the store). */
export type { RunState } from '@/state/store'

/** What the attack strip reads: one look and one time per step, and the next step ahead of the clock. */
export type StripFacts = Pick<ReplayFacts, 'stepLook' | 'stepTime' | 'nextStep'>

/**
 * The strip before any replay exists: every step scheduled. Times come from the scenario where the case fixes
 * them (delivery at T+0, a fixed click and the steps timed after it); a click that waits on the verdict has no
 * time yet.
 */
export function scheduleFacts(caseFile: CaseFile, scenarioId: string): StripFacts {
  const chain = caseFile.attackChain
  const scenario = caseFile.scenarios.find((s) => s.id === scenarioId)
  const click = scenario?.click.mode === 'fixed' ? scenario.click.atMin : null
  const clickIdx = chain.findIndex((s) => s.id === 'click')
  const stepAt = (id: string): number | null => {
    const i = chain.findIndex((s) => s.id === id)
    if (i < 0) return null
    if (i < clickIdx) return 0
    if (click === null) return null
    return id === 'click' ? click : click + (chain[i].afterClickMin ?? 0)
  }
  return {
    stepLook: () => 'scheduled',
    stepTime: stepAt,
    nextStep: () => {
      for (const s of chain) {
        const at = stepAt(s.id)
        if (at !== null) return { step: s, at }
        if (s.id === 'click') return { step: s, at: null, waiting: 'verdict' }
      }
      return null
    },
  }
}
