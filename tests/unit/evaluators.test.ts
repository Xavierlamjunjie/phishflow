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
    expect(out.controls).toEqual(['userWarned'])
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
