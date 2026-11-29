import { describe, it, expect } from 'vitest'
import podesta from '../../src/cases/podesta-2016.json'
import actual from '../../src/playbooks/actual-2016.json'
import improved from '../../src/playbooks/improved-credential-phish.json'
import { EVALUATORS, effectiveDuration, type EvalContext } from '../../src/domain/evaluators'
import type { CaseFile, Evidence, PlaybookNode, TriageResult } from '../../src/domain/types'

const caseFile = podesta as unknown as CaseFile
const all = [...actual.nodes, ...improved.nodes] as unknown as PlaybookNode[]
const byKind = (kind: string) => all.find((n) => n.kind === kind)!
const ai: TriageResult = { label: 'phishing', score: 0.9, reasons: [], attackTags: [], provider: 'heuristic' }
const ev = (weight: number): Evidence => ({ nodeId: 'x', text: 't', weight, provenance: 'reconstructed' })
const ctx = (over: Partial<EvalContext> = {}): EvalContext =>
  ({ caseFile, evidence: [], verdict: null, ai, analysesRun: 0, ...over })
const verdictNode = (over: Record<string, string | boolean | number>, durationMin = 15): PlaybookNode => ({
  ...byKind('humanVerdict'), durationMin, config: { ...byKind('humanVerdict').config, ...over },
})

describe('evaluators', () => {
  it('header analysis on podesta yields evidence and caught', () => {
    const out = EVALUATORS.headerAnalysis(byKind('headerAnalysis'), ctx())
    expect(out.status).toBe('caught')
    expect(out.evidence.length).toBeGreaterThan(0)
    expect(out.evidence.find((e) => /spf/i.test(e.text))!.weight).toBe(0.3)
  })

  it('header checks fire only on an explicit fail, not on none (M1)', () => {
    const out = EVALUATORS.headerAnalysis(byKind('headerAnalysis'), ctx())
    expect(caseFile.email.auth.dkim.value).toBe('none')
    expect(out.evidence.some((e) => /dkim/i.test(e.text))).toBe(false)
    expect(out.evidence.some((e) => /dmarc/i.test(e.text))).toBe(true)
  })

  it('userNotification warns only after a malicious or suspicious verdict (I1)', () => {
    const node = byKind('userNotification')
    expect(EVALUATORS.userNotification(node, ctx({ verdict: 'malicious' })).controls).toEqual(['userWarned'])
    expect(EVALUATORS.userNotification(node, ctx({ verdict: 'suspicious' })).controls).toEqual(['userWarned'])
    const benign = EVALUATORS.userNotification(node, ctx({ verdict: 'benign' }))
    expect(benign.controls).toEqual([])
    expect(benign.note).toBe('User told the email is safe')
    const none = EVALUATORS.userNotification(node, ctx({ verdict: null }))
    expect(none.controls).toEqual([])
    expect(none.note).toBe('No verdict to pass on')
  })

  it('userNotification honours its switches: reporter notice, org-wide warning, or nothing', () => {
    const node = (cfg: Record<string, boolean>) => ({ ...byKind('userNotification'), config: cfg })
    const both = EVALUATORS.userNotification(node({ notifyReporter: true, orgWideWarning: false }), ctx({ verdict: 'malicious' }))
    expect(both).toMatchObject({ controls: ['userWarned'], reply: 'warning' })
    const org = EVALUATORS.userNotification(node({ notifyReporter: false, orgWideWarning: true }), ctx({ verdict: 'suspicious' }))
    expect(org).toMatchObject({ controls: ['userWarned'], reply: 'warning' })
    const off = EVALUATORS.userNotification(node({ notifyReporter: false, orgWideWarning: false }), ctx({ verdict: 'malicious' }))
    expect(off.controls).toEqual([])
    expect(off.reply).toBeUndefined()
    expect(off.note).toBe('Notifications off: the user is not warned')
    const safe = EVALUATORS.userNotification(node({ notifyReporter: true, orgWideWarning: false }), ctx({ verdict: 'benign' }))
    expect(safe).toMatchObject({ controls: [], reply: 'all-clear' })
    const quiet = EVALUATORS.userNotification(node({ notifyReporter: false, orgWideWarning: true }), ctx({ verdict: 'benign' }))
    expect(quiet.reply).toBeUndefined()
  })

  it('a human verdict replies to the reporter only when the report was forwarded to IT', () => {
    const n = verdictNode({ verdictInput: 'forced-choice', twoPersonApproval: true })
    const args = { evidence: [ev(0.6), ev(0.7)], analysesRun: 2 }
    const button = EVALUATORS.humanVerdict(n, ctx({ ...args, intakeChannel: 'report-button' }))
    expect(button.verdict).toBe('malicious')
    expect(button.controls).toEqual([])
    expect(button.reply).toBeUndefined()
    const forwarded = EVALUATORS.humanVerdict(n, ctx({ ...args, intakeChannel: 'forward-to-it' }))
    expect(forwarded).toMatchObject({ controls: ['userWarned'], reply: 'warning' })
    const benign = EVALUATORS.humanVerdict(verdictNode({ verdictInput: 'free-text' }), ctx({ intakeChannel: 'forward-to-it' }))
    expect(benign).toMatchObject({ verdict: 'benign', controls: [], reply: 'all-clear' })
  })

  it('ai triage applies the threshold (I6)', () => {
    const node = byKind('aiTriage')
    const a = { ...ai, label: 'phishing' as const, score: 0.6 }
    const low = EVALUATORS.aiTriage({ ...node, config: { threshold: 0.7 } }, ctx({ ai: a }))
    expect(low.evidence[0].weight).toBe(0)
    expect(low.note).toContain('(below threshold 0.7)')
    expect(low.status).toBe('caught')
    const ok = EVALUATORS.aiTriage({ ...node, config: { threshold: 0.5 } }, ctx({ ai: a }))
    expect(ok.evidence[0].weight).toBe(0.6)
    expect(ok.note).not.toContain('below threshold')
    const dflt = EVALUATORS.aiTriage({ ...node, config: {} }, ctx({ ai: a }))
    expect(dflt.evidence[0].weight).toBe(0)
  })

  it('ai triage keeps its label, the thresholded weight and the agreement with the case apart (Fix 2)', () => {
    const node = { ...byKind('aiTriage'), config: { threshold: 0.7 } }
    const low = EVALUATORS.aiTriage(node, ctx({ ai: { ...ai, label: 'phishing', score: 0.6 } }))
    // Below the threshold: the label still says phishing, the evidence counts for nothing, and it agrees with the case.
    expect(low.aiReading).toEqual({ label: 'phishing', score: 0.6, threshold: 0.7, counted: false, weight: 0,
      groundTruth: 'malicious', agreement: 'agrees' })
    expect(low.status).toBe('caught')
    const high = EVALUATORS.aiTriage(node, ctx({ ai: { ...ai, label: 'phishing', score: 0.9 } }))
    expect(high.aiReading).toMatchObject({ counted: true, weight: 0.9, agreement: 'agrees' })
  })

  it('ai triage on a benign email: a phishing label is a false positive, never Caught (Fix 2)', () => {
    const benignCase = { ...caseFile, groundTruth: 'benign' as const }
    const node = { ...byKind('aiTriage'), config: { threshold: 0.7 } }
    const fp = EVALUATORS.aiTriage(node, ctx({ caseFile: benignCase, ai: { ...ai, label: 'phishing', score: 0.9 } }))
    expect(fp.status).toBe('missed')
    expect(fp.aiReading).toMatchObject({ counted: true, weight: 0.9, groundTruth: 'benign', agreement: 'false-positive' })
    const ok = EVALUATORS.aiTriage(node, ctx({ caseFile: benignCase, ai: { ...ai, label: 'benign', score: 0.9 } }))
    expect(ok.status).toBe('neutral')
    expect(ok.aiReading).toMatchObject({ agreement: 'agrees', weight: 0 })
    const fn = EVALUATORS.aiTriage(node, ctx({ ai: { ...ai, label: 'benign', score: 0.9 } }))
    expect(fn.status).toBe('missed')
    expect(fn.aiReading?.agreement).toBe('false-negative')
  })

  it('verdict note says why the recorded error applies (M4)', () => {
    const free = EVALUATORS.humanVerdict(verdictNode({ verdictInput: 'free-text', twoPersonApproval: true }),
      ctx({ evidence: [ev(0.9)], analysesRun: 2 }))
    expect(free.note).toBe('Free-text verdict: recorded error not caught — "This is a legitimate email."')
    const single = EVALUATORS.humanVerdict(verdictNode({ verdictInput: 'forced-choice', twoPersonApproval: false }),
      ctx({ evidence: [ev(0.9)], analysesRun: 2 }))
    expect(single.note).toBe('Single approver: recorded error not caught — "This is a legitimate email."')
    const both = EVALUATORS.humanVerdict(verdictNode({ verdictInput: 'free-text', twoPersonApproval: false }),
      ctx({ evidence: [ev(0.9)], analysesRun: 2 }))
    expect(both.note).toBe('Free-text verdict, single approver: recorded error not caught — "This is a legitimate email."')
  })

  it('free-text verdict repeats the recorded error', () => {
    const out = EVALUATORS.humanVerdict(verdictNode({ verdictInput: 'free-text', twoPersonApproval: true }),
      ctx({ evidence: [ev(0.9)], analysesRun: 2 }))
    expect(out.verdict).toBe('benign')
    expect(out.status).toBe('missed')
    expect(out.note).toContain('legitimate')
  })

  it('single approver forced-choice also repeats the recorded error', () => {
    const out = EVALUATORS.humanVerdict(verdictNode({ verdictInput: 'forced-choice', twoPersonApproval: false }),
      ctx({ evidence: [ev(0.9)], analysesRun: 2 }))
    expect(out.verdict).toBe('benign')
    expect(out.status).toBe('missed')
  })

  it('forced-choice two-person follows evidence', () => {
    const out = EVALUATORS.humanVerdict(verdictNode({ verdictInput: 'forced-choice', twoPersonApproval: true }),
      ctx({ evidence: [ev(0.6), ev(0.7)], analysesRun: 2 }))
    expect(out.verdict).toBe('malicious')
    // No intake channel in this context, so the verdict reaches nobody by itself (Fix 1).
    expect(out.controls).toEqual([])
    expect(out.status).toBe('caught')
  })

  it('weak evidence gives suspicious, not benign', () => {
    const out = EVALUATORS.humanVerdict(verdictNode({ verdictInput: 'forced-choice', twoPersonApproval: true }),
      ctx({ evidence: [ev(0.2), ev(0.2)], analysesRun: 2 }))
    expect(out.verdict).toBe('suspicious')
    expect(out.status).toBe('caught')
  })

  it('clean analysis gives benign', () => {
    const out = EVALUATORS.humanVerdict(verdictNode({ verdictInput: 'forced-choice', twoPersonApproval: true }),
      ctx({ caseFile: { ...caseFile, recordedHumanError: null }, analysesRun: 3 }))
    expect(out.verdict).toBe('benign')
    expect(out.controls).toEqual([])
    expect(out.status).toBe('missed')
  })

  it('no analysis falls back to the recorded decision', () => {
    const out = EVALUATORS.humanVerdict(verdictNode({ verdictInput: 'forced-choice', twoPersonApproval: true }), ctx())
    expect(out.verdict).toBe('benign')
  })

  it('effectiveDuration adds 10 for two-person approval', () => {
    expect(effectiveDuration(verdictNode({ twoPersonApproval: true }, 15))).toBe(25)
    expect(effectiveDuration(verdictNode({ twoPersonApproval: false }, 15))).toBe(15)
    expect(effectiveDuration(byKind('containment'))).toBe(byKind('containment').durationMin)
  })

  it('ai triage never emits controls', () => {
    const node = byKind('aiTriage')
    for (const label of ['phishing', 'suspicious', 'benign'] as const) {
      expect(EVALUATORS.aiTriage(node, ctx({ ai: { ...ai, label } })).controls).toEqual([])
    }
    expect(EVALUATORS.aiTriage(node, ctx({ ai: { ...ai, label: 'suspicious', score: 0.8 } })).evidence[0].weight).toBe(0.4)
    expect(EVALUATORS.aiTriage(node, ctx({ ai: { ...ai, label: 'benign' } })).status).toBe('missed')
    expect(EVALUATORS.aiTriage(node, ctx({ ai: { ...ai, provider: 'claude-code', model: 'opus', score: 0.97 } })).note)
      .toBe('Claude Code (opus) 0.97')
  })

  it('url analysis emits shortener, lookalike and harvest evidence for podesta', () => {
    const out = EVALUATORS.urlAnalysis(byKind('urlAnalysis'), ctx())
    expect(out.status).toBe('caught')
    expect(out.evidence.map((e) => e.weight)).toEqual([0.2, 0.6, 0.7])
    expect(out.evidence[1].provenance).toBe('sourced')
  })

  it('containment emits only enabled controls', () => {
    const node = byKind('containment')
    expect(EVALUATORS.containment(node, ctx()).controls).toContain('mfaEnforced')
    const out = EVALUATORS.containment({ ...node, config: { ...node.config, enforceMfa: false } }, ctx())
    expect(out.controls).not.toContain('mfaEnforced')
    expect(out.status).toBe('neutral')
  })
})
