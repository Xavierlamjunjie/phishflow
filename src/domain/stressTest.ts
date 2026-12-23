import { NODE_TYPES } from './nodeTypes'
import type { ReplayResult, TimelineEvent } from './replay'
import type { CaseFile, ControlId, NodeKind, Playbook, PlaybookNode } from './types'

/** A replay event a proposal is based on. id is the event's nodeId (defence) or stepId (attack). */
export interface EventRef { side: 'attack' | 'defence'; id: string; tMin: number }
/** One change to one approved setting, to be tried on a copy of the playbook. It never decides a result. */
export interface StressTestProposal { nodeId: string; setting: string; value: number | boolean | string;
  citedEvents: EventRef[]; rationale: string; expectedFurthestStepId: string }
export type ProposalCheck = { ok: true; proposal: StressTestProposal } | { ok: false; error: string }

export interface StepAt { stepId: string; tMin: number }
export interface RunSummary { outcome: 'breach' | 'stopped'; stoppedAtStepId: string | null;
  /** The last attack step that happened, in attack-chain order (null when none did). */
  furthest: StepAt | null;
  happened: StepAt[]; prevented: Array<StepAt & { controls: ControlId[] }> }
export interface RunComparison { baseline: RunSummary; modified: RunSummary;
  /** Attack steps that happened in the modified run but not in the baseline. */
  newlyReached: string[];
  /** Whether the modified run's furthest step is the one the proposal expected. */
  expectationMet: boolean }

const PROPOSAL_KEYS = ['nodeId', 'setting', 'value', 'citedEvents', 'rationale', 'expectedFurthestStepId']
const EVENT_KEYS = ['side', 'id', 'tMin']
const SWITCH_KINDS: readonly NodeKind[] = ['headerAnalysis', 'urlAnalysis', 'containment', 'userNotification', 'humanVerdict']
const VERDICT_INPUTS = ['forced-choice', 'free-text']
const MAX_DURATION_MIN = 10080 // same bound as parsePlaybook, which does not export it; a test keeps them equal
const MAX_RATIONALE = 400
const MAX_CITED = 5

class Bad extends Error {}
const bad = (m: string): never => { throw new Bad(m) }
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
/** A rejected value, quoted and cut short for an error message. */
const show = (v: unknown) => (typeof v === 'string' ? JSON.stringify(v.slice(0, 80)) : String(v))

function exactKeys(x: Record<string, unknown>, keys: string[], what: string) {
  const extra = Object.keys(x).find((k) => !keys.includes(k))
  if (extra !== undefined) bad(`${what} has an unknown key ${show(extra)}`)
  const missing = keys.find((k) => !Object.hasOwn(x, k))
  if (missing !== undefined) bad(`${what} is missing ${missing}`)
}

/** Checks the value for an approved setting and returns it. Missing playbook settings compare as the engine reads
 * them (a missing switch is off, a missing verdict input is forced choice), so spelling one out is not a change. */
function checkValue(node: PlaybookNode, setting: string, value: unknown): StressTestProposal['value'] {
  let current: StressTestProposal['value']
  if (setting === 'durationMin') {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_DURATION_MIN) {
      return bad(`value for durationMin must be a whole number from 0 to ${MAX_DURATION_MIN}`)
    }
    current = node.durationMin
  } else if (node.kind === 'humanVerdict' && setting === 'verdictInput') {
    if (typeof value !== 'string' || !VERDICT_INPUTS.includes(value)) {
      return bad(`value for verdictInput must be ${VERDICT_INPUTS.join(' or ')}`)
    }
    current = node.config.verdictInput === 'free-text' ? 'free-text' : 'forced-choice'
  } else {
    const own = NODE_TYPES[node.kind].defaultConfig
    if (!SWITCH_KINDS.includes(node.kind) || !Object.hasOwn(own, setting) || typeof own[setting] !== 'boolean') {
      return bad(`setting ${show(setting)} on node "${node.id}" is not open to stress tests`)
    }
    if (typeof value !== 'boolean') return bad(`value for ${show(setting)} must be true or false`)
    current = node.config[setting] === true
  }
  if (value === current) return bad(`${setting} on node "${node.id}" is already ${current}, so there is nothing to test`)
  return value
}

const eventId = (e: TimelineEvent) => (e.side === 'attack' ? e.stepId : e.nodeId)

function checkEvent(raw: unknown, i: number, result: ReplayResult): EventRef {
  const what = `Cited event #${i + 1}`
  if (!isObj(raw)) return bad(`${what} is not an object`)
  exactKeys(raw, EVENT_KEYS, what)
  const { side, id, tMin } = raw
  const match = typeof id === 'string'
    ? result.events.find((e) => e.side === side && eventId(e) === id && e.tMin === tMin) : undefined
  if (!match) return bad(`${what} (${show(side)} ${show(id)} at T+${show(tMin)}) is not in this replay`)
  return { side: match.side, id: id as string, tMin: match.tMin }
}

/** Checks an untrusted proposal against the playbook, the replay it cites and the case. Never throws. */
export function validateProposal(x: unknown, playbook: Playbook, result: ReplayResult, caseFile: CaseFile): ProposalCheck {
  try {
    if (!isObj(x)) return { ok: false, error: 'Proposal must be an object' }
    exactKeys(x, PROPOSAL_KEYS, 'Proposal')
    const { nodeId, setting, value, citedEvents, rationale, expectedFurthestStepId: expected } = x
    const node = playbook.nodes.find((n) => n.id === nodeId)
    if (!node) return bad(`nodeId ${show(nodeId)} is not in this playbook`)
    if (typeof setting !== 'string') return bad('setting must be a string')
    const checked = checkValue(node, setting, value)
    if (!Array.isArray(citedEvents) || citedEvents.length < 1 || citedEvents.length > MAX_CITED) {
      return bad(`citedEvents must be a list of 1 to ${MAX_CITED} events`)
    }
    const events = Array.from(citedEvents, (e, i) => checkEvent(e, i, result))
    if (typeof rationale !== 'string' || rationale.length > MAX_RATIONALE) {
      return bad(`rationale must be a string of at most ${MAX_RATIONALE} characters`)
    }
    const step = caseFile.attackChain.find((s) => s.id === expected)
    if (!step) return bad(`expectedFurthestStepId ${show(expected)} is not a step in this case's attack chain`)
    return { ok: true, proposal: { nodeId: node.id, setting, value: checked, citedEvents: events, rationale,
      expectedFurthestStepId: step.id } }
  } catch (e) {
    return { ok: false, error: e instanceof Bad ? e.message : 'Could not read the proposal' }
  }
}

/** The playbook with a validated proposal applied, as a separate copy. The input is never changed. */
export function applyProposal(playbook: Playbook, proposal: StressTestProposal): Playbook {
  const copy = structuredClone(playbook)
  const node = copy.nodes.find((n) => n.id === proposal.nodeId)
  if (!node) throw new Error(`Node "${proposal.nodeId}" is not in this playbook`)
  if (proposal.setting === 'durationMin') node.durationMin = proposal.value as number
  else node.config[proposal.setting] = proposal.value
  return copy
}

/** The controls credited with preventing a step, by the engine's own rule: in place by then and able to stop it.
 * When a warning meant the user never clicked, only the warning is credited (nothing else was tested). */
function preventingControls(run: ReplayResult, preventedBy: ControlId[], tMin: number): ControlId[] {
  const inPlace = new Set(Object.values(run.nodeResults)
    .filter((n) => n.endMin !== null && n.endMin <= tMin).flatMap((n) => n.controls))
  const able: ControlId[] = run.outcome.warnedAt !== undefined ? ['userWarned'] : preventedBy
  return able.filter((k) => inPlace.has(k))
}

function summarise(run: ReplayResult, caseFile: CaseFile): RunSummary {
  const happened: RunSummary['happened'] = []
  const prevented: RunSummary['prevented'] = []
  for (const step of caseFile.attackChain) {
    const e = run.events.find((ev) => ev.side === 'attack' && ev.stepId === step.id)
    if (!e) continue
    const at = { stepId: step.id, tMin: e.tMin }
    if (e.status === 'happened') happened.push(at)
    else prevented.push({ ...at, controls: preventingControls(run, step.preventedBy, e.tMin) })
  }
  return { outcome: run.outcome.kind, stoppedAtStepId: run.outcome.stoppedAtStepId,
    furthest: happened.at(-1) ?? null, happened, prevented }
}

/** How far the attack got in each run. Two STOPPED outcomes can differ: one may let the attacker into the account. */
export function compareRuns(baseline: ReplayResult, modified: ReplayResult, caseFile: CaseFile,
  expectedFurthestStepId: string): RunComparison {
  const b = summarise(baseline, caseFile)
  const m = summarise(modified, caseFile)
  return { baseline: b, modified: m,
    newlyReached: m.happened.map((s) => s.stepId).filter((id) => !b.happened.some((s) => s.stepId === id)),
    expectationMet: m.furthest?.stepId === expectedFurthestStepId }
}
