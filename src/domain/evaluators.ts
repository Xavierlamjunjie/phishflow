import { combineEvidence, verdictFromStrength } from './evidence'
import type {
  CaseFile, ControlId, Evidence, Fact, NodeKind, PlaybookNode, Provenance, TriageResult, Verdict,
} from './types'

export interface EvalContext { caseFile: CaseFile; evidence: Evidence[]; verdict: Verdict | null; ai: TriageResult;
  analysesRun: number }
export interface EvalOutput { status: 'caught' | 'neutral' | 'missed'; evidence: Evidence[]; controls: ControlId[];
  verdict?: Verdict; note: string }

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
  const add = (text: string, weight: number, provenance: Provenance) =>
    evidence.push({ nodeId: node.id, text, weight, provenance })
  const auth = (flag: string, name: string, weight: number, fact: Fact<'pass' | 'fail' | 'none'>) => {
    if (c[flag] === true && fact.value === 'fail') add(`${name} ${fact.value}`, weight, fact.provenance)
  }
  auth('checkSpf', 'SPF', 0.3, email.auth.spf)
  auth('checkDkim', 'DKIM', 0.25, email.auth.dkim)
  auth('checkDmarc', 'DMARC', 0.3, email.auth.dmarc)
  if (c.checkDisplayName === true && signals.displayNameMismatch)
    add('Display name does not match sender address', 0.3, 'reconstructed')
  if (c.checkReplyTo === true && signals.replyToMismatch)
    add('Reply-To differs from sender address', 0.2, 'reconstructed')
  return analysis(evidence, 'No header problems found')
}

function urlAnalysis(node: PlaybookNode, ctx: EvalContext): EvalOutput {
  const { signals, email } = ctx.caseFile
  const c = node.config
  const evidence: Evidence[] = []
  const expanded = email.links.find((l) => l.expandedHref)?.expandedHref
  const add = (text: string, weight: number, provenance: Provenance) =>
    evidence.push({ nodeId: node.id, text, weight, provenance })
  if (c.expandShorteners === true && signals.linkShortener)
    add('Link uses a URL shortener', 0.2, 'reconstructed')
  if (c.lookalikeCheck === true && signals.lookalikeDomain)
    add(`Lookalike domain: ${signals.lookalikeDomain}`, 0.6, expanded?.provenance ?? 'reconstructed')
  if (c.detonate === true && signals.credentialHarvestPage)
    add('Sandbox detonation found a credential harvest page', 0.7, 'reconstructed')
  return analysis(evidence, 'No URL problems found')
}

function aiTriage(node: PlaybookNode, ctx: EvalContext): EvalOutput {
  const { ai } = ctx
  const threshold = typeof node.config.threshold === 'number' ? node.config.threshold : 0.7
  const below = ai.score < threshold
  const raw = ai.label === 'phishing' ? ai.score : ai.label === 'suspicious' ? ai.score * 0.5 : 0
  const weight = below ? 0 : raw
  const provider = ai.provider === 'claude-code' ? `Claude Code (${ai.model ?? 'unknown'})`
    : ai.provider === 'heuristic' ? 'Heuristic' : 'Cached'
  const note = `${provider} ${ai.score.toFixed(2)}${below ? ` (below threshold ${threshold})` : ''}`
  const evidence: Evidence[] = [{ nodeId: node.id, text: `AI triage: ${ai.label} (${note})`, weight,
    provenance: 'reconstructed' }]
  const missed = ai.label === 'benign' && ctx.caseFile.groundTruth === 'malicious'
  return out({ status: ai.label !== 'benign' ? 'caught' : missed ? 'missed' : 'neutral', evidence, note })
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
    verdict = verdictFromStrength(strength, ctx.analysesRun)
    note = `Verdict follows evidence (strength ${strength.toFixed(2)})`
  }
  const correct = verdict === groundTruth || (verdict === 'suspicious' && groundTruth === 'malicious')
  return out({ status: correct ? 'caught' : 'missed', verdict, note,
    controls: verdict !== 'benign' ? ['userWarned'] : [] })
}

/** Containment config switch -> the control it applies when the node finishes. */
export const CONTAINMENT_CONTROLS: ReadonlyArray<readonly [string, ControlId]> = [['resetCredentials', 'credentialsReset'],
  ['revokeSessions', 'sessionsRevoked'], ['enforceMfa', 'mfaEnforced'], ['blockDomain', 'domainBlocked'],
  ['purgeEmail', 'emailPurged']]

function containment(node: PlaybookNode): EvalOutput {
  const controls = CONTAINMENT_CONTROLS.filter(([k]) => node.config[k] === true).map(([, id]) => id)
  return out({ controls, note: controls.length ? `Applies: ${controls.join(', ')}` : 'No controls enabled' })
}

/** A header or URL node counts as an analysis only if at least one of its checks is on. AI triage always counts. */
export function countsAsAnalysis(node: PlaybookNode): boolean {
  if (node.kind === 'aiTriage') return true
  if (node.kind === 'headerAnalysis' || node.kind === 'urlAnalysis') {
    return Object.values(node.config).some((v) => v === true)
  }
  return false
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
  userNotification: (_node, ctx) =>
    ctx.verdict === 'malicious' || ctx.verdict === 'suspicious'
      ? out({ controls: ['userWarned'], note: 'User notified' })
      : ctx.verdict === 'benign'
        ? out({ note: 'User told the email is safe' })
        : out({ note: 'No verdict to pass on' }),
  lessonsLearned: passive('Lessons recorded'),
}
