import { combineEvidence, verdictFromStrength } from './evidence'
import { NODE_TYPES } from './nodeTypes'
import type {
  CaseFile, ControlId, Evidence, Fact, NodeKind, PlaybookNode, Provenance, TriageResult, Verdict,
} from './types'

/** intakeChannel: the Report intake channel the token passed, if any ('forward-to-it' means IT answers the reporter).
 * analysesRun: analyses that produced a result (clean or flagged). cleanAnalyses: those that found nothing, the only
 * ones that count toward a benign verdict; when absent, analysesRun is used. See analysisKind. */
export interface EvalContext { caseFile: CaseFile; evidence: Evidence[]; verdict: Verdict | null; ai: TriageResult;
  analysesRun: number; cleanAnalyses?: number; intakeChannel?: string | null }
/** What reaches the user when this step finishes: a warning, an all-clear, or (undefined) nothing. */
export type Reply = 'warning' | 'all-clear'
export interface EvalOutput { status: 'caught' | 'neutral' | 'missed'; evidence: Evidence[]; controls: ControlId[];
  verdict?: Verdict; note: string; reply?: Reply; aiReading?: AiReading;
  /** Checks that ran but could not be evaluated, because the case leaves their signal unverified (check ids as in
   * analysisChecks). They produce no finding and never count as a clean analysis. */
  unverified?: string[] }

export function effectiveDuration(node: PlaybookNode): number {
  return node.kind === 'humanVerdict' && node.config.twoPersonApproval === true
    ? node.durationMin + 10 : node.durationMin
}

const out = (over: Partial<EvalOutput> & { note: string }): EvalOutput =>
  ({ status: 'neutral', evidence: [], controls: [], ...over })

const analysis = (evidence: Evidence[], none: string): EvalOutput =>
  evidence.length > 0
    ? out({ status: 'caught', evidence, note: evidence.map((e) => e.text).join('; ') })
    : out({ note: none })

function headerAnalysis(node: PlaybookNode, ctx: EvalContext): EvalOutput {
  const { email, signals } = ctx.caseFile
  const c = node.config
  const evidence: Evidence[] = []
  const add = (flag: string, text: string, weight: number, provenance: Provenance) =>
    evidence.push({ nodeId: node.id, text, weight, provenance, check: `headerAnalysis.${flag}` })
  const auth = (flag: string, name: string, weight: number, fact: Fact<'pass' | 'fail' | 'none'>) => {
    if (c[flag] === true && fact.value === 'fail') add(flag, `${name} ${fact.value}`, weight, fact.provenance)
  }
  auth('checkSpf', 'SPF', 0.3, email.auth.spf)
  auth('checkDkim', 'DKIM', 0.25, email.auth.dkim)
  auth('checkDmarc', 'DMARC', 0.3, email.auth.dmarc)
  if (c.checkDisplayName === true && signals.displayNameMismatch === true)
    add('checkDisplayName', 'Display name does not match sender address', 0.3, 'reconstructed')
  if (c.checkReplyTo === true && signals.replyToMismatch)
    add('checkReplyTo', 'Reply-To differs from sender address', 0.2, 'reconstructed')
  const unverified = c.checkDisplayName === true && signals.displayNameMismatch === null
    ? ['headerAnalysis.checkDisplayName'] : []
  if (unverified.length === 0) return analysis(evidence, 'No header problems found')
  return { ...analysis(evidence, 'No header problems found · display name not verified'), unverified }
}

function urlAnalysis(node: PlaybookNode, ctx: EvalContext): EvalOutput {
  const { signals, email } = ctx.caseFile
  const c = node.config
  const evidence: Evidence[] = []
  const expanded = email.links.find((l) => l.expandedHref)?.expandedHref
  const add = (flag: string, text: string, weight: number, provenance: Provenance) =>
    evidence.push({ nodeId: node.id, text, weight, provenance, check: `urlAnalysis.${flag}` })
  if (c.expandShorteners === true && signals.linkShortener)
    add('expandShorteners', 'Link uses a URL shortener', 0.2, 'reconstructed')
  if (c.lookalikeCheck === true && signals.lookalikeDomain)
    add('lookalikeCheck', `Lookalike domain: ${signals.lookalikeDomain}`, 0.6, expanded?.provenance ?? 'reconstructed')
  if (c.detonate === true && signals.credentialHarvestPage)
    add('detonate', 'Sandbox detonation found a credential harvest page', 0.7, 'reconstructed')
  return analysis(evidence, 'No URL problems found')
}

/**
 * What one AI triage run said, kept as three separate facts: the label and score the AI gave, whether that counted as
 * evidence (only at or above the node's threshold), and whether the label agreed with this case's ground truth.
 * It describes one case only; it is not a measure of the AI's accuracy.
 */
export interface AiReading { label: TriageResult['label']; score: number; threshold: number; counted: boolean;
  weight: number; groundTruth: Verdict; agreement: 'agrees' | 'false-positive' | 'false-negative';
  /** Set by the replay on a later AI step that reuses a reading an earlier step (this node id) already counted.
   * Its weight is then 0: the same reading is counted once. */
  alreadyCountedBy?: string }

export function readAiTriage(node: PlaybookNode, ai: TriageResult, groundTruth: Verdict): AiReading {
  const threshold = typeof node.config.threshold === 'number' ? node.config.threshold : 0.7
  const counted = ai.score >= threshold
  const raw = ai.label === 'phishing' ? ai.score : ai.label === 'suspicious' ? ai.score * 0.5 : 0
  const flagged = ai.label !== 'benign'
  const agreement = flagged === (groundTruth !== 'benign') ? 'agrees' : flagged ? 'false-positive' : 'false-negative'
  return { label: ai.label, score: ai.score, threshold, counted, weight: counted ? raw : 0, groundTruth, agreement }
}

function aiTriage(node: PlaybookNode, ctx: EvalContext): EvalOutput {
  const { ai } = ctx
  const reading = readAiTriage(node, ai, ctx.caseFile.groundTruth)
  const provider = ai.provider === 'claude-code' ? `Claude Code (${ai.model ?? 'unknown'})`
    : ai.provider === 'heuristic' ? 'Heuristic' : 'Cached'
  const note = `${provider} ${ai.score.toFixed(2)}${reading.counted ? '' : ` (below threshold ${reading.threshold})`}`
  const evidence: Evidence[] = [{ nodeId: node.id, text: `AI triage: ${ai.label} (${note})`, weight: reading.weight,
    provenance: 'reconstructed' }]
  // Status follows agreement with the case, like the human verdict: a wrong label (either way) is Missed, a correct
  // phishing or suspicious label is Caught, and a correct benign label is Neutral.
  const status = reading.agreement !== 'agrees' ? 'missed' : ai.label !== 'benign' ? 'caught' : 'neutral'
  return out({ status, evidence, note, aiReading: reading })
}

function humanVerdict(node: PlaybookNode, ctx: EvalContext): EvalOutput {
  const { recordedHumanError: err, groundTruth } = ctx.caseFile
  const strength = combineEvidence(ctx.evidence.map((e) => e.weight))
  let verdict: Verdict
  let note: string
  const causes = [node.config.verdictInput === 'free-text' ? 'Free-text verdict' : null,
    node.config.twoPersonApproval !== true ? 'single approver' : null].filter((x): x is string => x !== null)
  if ((node.config.verdictInput === 'free-text' || node.config.twoPersonApproval !== true) && err) {
    verdict = err.effectiveVerdict
    note = `${causes.join(', ').replace(/^./, (ch) => ch.toUpperCase())}: recorded error not caught — "${err.verdictText.value}"`
  } else if (ctx.analysesRun === 0) {
    verdict = err?.effectiveVerdict ?? 'suspicious'
    note = 'No upstream analysis; verdict comes from the recorded human decision'
  } else {
    verdict = verdictFromStrength(strength, ctx.cleanAnalyses ?? ctx.analysesRun)
    note = `Verdict follows evidence (strength ${strength.toFixed(2)})`
  }
  const correct = verdict === groundTruth || (verdict === 'suspicious' && groundTruth === 'malicious')
  // The verdict is the analyst's decision. It reaches the user only when the report was forwarded to IT, who answer
  // the reporter directly (the 2016 reply). From a report button, only a User notification step tells the user.
  const replies = ctx.intakeChannel === 'forward-to-it'
  const reply: Reply | undefined = replies ? (verdict === 'benign' ? 'all-clear' : 'warning') : undefined
  return out({ status: correct ? 'caught' : 'missed', verdict, note, reply,
    controls: reply === 'warning' ? ['userWarned'] : [] })
}

/** Containment config switch -> the control it applies when the node finishes. */
export const CONTAINMENT_CONTROLS: ReadonlyArray<readonly [string, ControlId]> = [['resetCredentials', 'credentialsReset'],
  ['revokeSessions', 'sessionsRevoked'], ['enforceMfa', 'mfaEnforced'], ['blockDomain', 'domainBlocked'],
  ['purgeEmail', 'emailPurged']]

function containment(node: PlaybookNode): EvalOutput {
  const controls = CONTAINMENT_CONTROLS.filter(([k]) => node.config[k] === true).map(([, id]) => id)
  return out({ controls, note: controls.length ? `Applies: ${controls.join(', ')}` : 'No controls enabled' })
}

/**
 * How one step's result counts toward the verdict:
 * - 'none': no analysis. A header or URL node with every check off, a non-analysis node, or an AI reading below the
 *   node's threshold (inconclusive).
 * - 'clean': an analysis that found nothing. Only clean analyses count toward the two a benign verdict needs.
 * - 'flagged': an analysis that found something. A header or URL node with evidence, or an AI reading at or above the
 *   threshold with a phishing or suspicious label, however weak. It never helps clear an email.
 */
export type AnalysisKind = 'none' | 'clean' | 'flagged'

/** The checks one analysis step runs, as stable ids ('headerAnalysis.checkReplyTo', 'aiTriage'). Two steps that run
 * the same check inspect the same signal, so a clean result from the second adds no new analysis. Only the step
 * type's own switches (its boolean defaults in NODE_TYPES) are checks: an imported playbook can carry other settings,
 * and those check nothing. */
export function analysisChecks(node: PlaybookNode): string[] {
  if (node.kind === 'aiTriage') return ['aiTriage']
  if (node.kind === 'headerAnalysis' || node.kind === 'urlAnalysis') {
    const own = NODE_TYPES[node.kind].defaultConfig
    return Object.keys(own).filter((k) => typeof own[k] === 'boolean' && node.config[k] === true)
      .map((k) => `${node.kind}.${k}`)
  }
  return []
}
/** The checks a step's result can speak for: its checks minus those the case leaves unverified. */
export function verifiedChecks(node: PlaybookNode, res: Pick<EvalOutput, 'unverified'>): string[] {
  return analysisChecks(node).filter((k) => !res.unverified?.includes(k))
}
export function analysisKind(node: PlaybookNode, res: Pick<EvalOutput, 'evidence' | 'aiReading' | 'unverified'>): AnalysisKind {
  if (node.kind === 'aiTriage') {
    if (res.aiReading?.counted !== true) return 'none'
    return res.aiReading.label === 'benign' ? 'clean' : 'flagged'
  }
  if (node.kind === 'headerAnalysis' || node.kind === 'urlAnalysis') {
    if (verifiedChecks(node, res).length === 0) return 'none'
    return res.evidence.some((e) => e.weight > 0) ? 'flagged' : 'clean'
  }
  return 'none'
}

/** Warns the user (reporter notice or org-wide warning) after a Malicious or Suspicious verdict; an all-clear goes
 * only to the reporter. With both switches off, nothing reaches the user. */
function userNotification(node: PlaybookNode, ctx: EvalContext): EvalOutput {
  const reporter = node.config.notifyReporter === true
  const org = node.config.orgWideWarning === true
  if (ctx.verdict === 'malicious' || ctx.verdict === 'suspicious') {
    return reporter || org
      ? out({ controls: ['userWarned'], reply: 'warning', note: 'User notified' })
      : out({ note: 'Notifications off: the user is not warned' })
  }
  if (ctx.verdict === 'benign') {
    return reporter ? out({ reply: 'all-clear', note: 'User told the email is safe' }) : out({ note: 'Reporter not told' })
  }
  return out({ note: 'No verdict to pass on' })
}

const passive = (note: string) => (): EvalOutput => out({ note })

export const EVALUATORS: Record<NodeKind, (node: PlaybookNode, ctx: EvalContext) => EvalOutput> = {
  reportIntake: passive('Report received'),
  headerAnalysis,
  urlAnalysis,
  aiTriage,
  humanVerdict,
  decision: passive('Routing is handled by the replay engine'),
  containment,
  userNotification,
  lessonsLearned: passive('Lessons recorded'),
}
