import { describe, it, expect } from 'vitest'
import podesta from '../../src/cases/podesta-2016.json'
import actual from '../../src/playbooks/actual-2016.json'
import improved from '../../src/playbooks/improved-credential-phish.json'
import { scoreEmail } from '../../src/domain/heuristic'
import { simulate, replayReachesAi, CONTROL_LABEL, type ReplayResult } from '../../src/domain/replay'
import { analysisChecks, analysisKind } from '../../src/domain/evaluators'
import { parsePlaybook } from '../../src/domain/playbookIO'
import type { CaseFile, Playbook, PlaybookNode, TriageResult } from '../../src/domain/types'

const c = podesta as unknown as CaseFile
const ai = scoreEmail(c.email)
const clone = (p: unknown) => structuredClone(p) as Playbook
const run = (p: unknown, s: string, a: TriageResult = ai) => {
  const r = simulate(p as Playbook, c, s, a)
  if (!r.ok) throw new Error('not ok: ' + JSON.stringify(r.issues))
  return r as ReplayResult
}
const st = (r: ReplayResult, id: string) => r.nodeResults[id].status
const tOf = (r: ReplayResult, id: string) => r.events.find((e) => e.stepId === id)!.tMin

describe('simulate', () => {
  it('actual 2016 -> breach (historical)', () => {
    const r = run(actual, 'historical')
    expect(r.outcome.kind).toBe('breach')
    expect(st(r, 'verdict')).toBe('missed')
    expect(r.nodeResults.verdict.note).toContain('legitimate')
    expect(r.nodeResults.verdict.endMin).toBe(60)
    expect(tOf(r, 'click')).toBe(65)
    expect(tOf(r, 'mailboxCollection')).toBe(195)
  })
  it('actual 2016 -> breach (assume-breach)', () => {
    const r = run(actual, 'assume-breach')
    expect(r.outcome.kind).toBe('breach')
    expect(tOf(r, 'click')).toBe(10)
    expect(tOf(r, 'attackerLogin')).toBe(120)
    expect(tOf(r, 'mailboxCollection')).toBe(140)
  })
  it('improved -> stopped at click (historical)', () => {
    const r = run(improved, 'historical')
    expect(r.outcome.kind).toBe('stopped')
    expect(r.outcome.stoppedAtStepId).toBe('click')
    for (const id of ['headers', 'urls', 'ai', 'verdict']) expect(st(r, id)).toBe('caught')
    expect(r.nodeResults.verdict.endMin).toBe(87)
    expect(Object.values(r.nodeResults).some((n) => n.status === 'missed' || n.status === 'too-late')).toBe(false)
  })
  it('improved -> contained before login (assume-breach)', () => {
    const r = run(improved, 'assume-breach')
    expect(r.outcome.stoppedAtStepId).toBe('attackerLogin')
    expect(r.outcome.reason).toContain('Attacker logs in')
    expect(st(r, 'contain')).toBe('caught')
    // Fix 1: the report-button verdict warns nobody, so it is a correct verdict; the late warning is User notification's.
    expect(st(r, 'verdict')).toBe('caught')
    expect(st(r, 'notify')).toBe('too-late')
    expect(r.nodeResults.contain.endMin).toBe(102)
    expect(tOf(r, 'click')).toBe(10)
  })
  it('slow containment loses', () => {
    const p = clone(improved)
    p.nodes.find((n) => n.id === 'contain')!.durationMin = 200
    const r = run(p, 'assume-breach')
    expect(r.outcome.kind).toBe('breach')
    expect(st(r, 'contain')).toBe('too-late')
  })
  it('broken graphs are rejected', () => {
    const none = clone(improved); none.edges.push({ id: 'x', source: 'lessons', target: 'intake' })
    const two = clone(improved); two.nodes.push({ ...two.nodes[0], id: 's2' })
    two.edges.push({ id: 'y', source: 's2', target: 'headers' })
    const cyc = clone(improved); cyc.edges.push({ id: 'x', source: 'notify', target: 'ai' })
    const codes = (p: Playbook) => {
      const r = simulate(p, c, 'historical', ai)
      return r.ok ? [] : r.issues.map((i) => i.code)
    }
    expect(codes(none)).toContain('no-entry')
    expect(codes(two)).toContain('multiple-entries')
    expect(codes(cyc)).toContain('cycle')
  })
  it('orphan node runs with a warning', () => {
    const p = clone(improved); p.nodes.push({ ...p.nodes[0], id: 'orphan' })
    const r = run(p, 'historical')
    expect(r.warnings.map((w) => w.code)).toEqual(['unreachable'])
    expect(st(r, 'orphan')).toBe('not-reached')
  })
  it('decision without suspicious branch', () => {
    const p = clone(improved)
    p.edges = p.edges.filter((e) => e.branch !== 'suspicious')
    for (const id of ['headers', 'urls']) {
      const n = p.nodes.find((x) => x.id === id)!
      for (const k of Object.keys(n.config)) n.config[k] = false
    }
    const r = run(p, 'assume-breach', { ...ai, label: 'suspicious', score: 0.8 })
    expect(r.nodeResults.verdict.verdict).toBe('suspicious')
    expect(r.nodeResults.decision.note).toBe("No route for 'suspicious'")
    expect(r.outcome.kind).toBe('breach')
    expect(st(r, 'contain')).toBe('not-reached')
  })
  it('never reported -> all not-reached, breach', () => {
    const cf = structuredClone(c)
    cf.scenarios.push({ id: 'nr', label: 'x', reportedAtMin: null, click: { mode: 'fixed', atMin: 10 } })
    const r = simulate(clone(improved), cf, 'nr', ai) as ReplayResult
    expect(r.outcome.kind).toBe('breach')
    expect(Object.values(r.nodeResults).every((n) => n.status === 'not-reached')).toBe(true)
    expect(r.nodeResults.intake.note).toBe('Never reported')
  })
  it('events are sorted by tMin', () => {
    for (const s of ['historical', 'assume-breach']) {
      const ts = run(improved, s).events.map((e) => e.tMin)
      expect(ts).toEqual([...ts].sort((a, b) => a - b))
    }
  })
  it('userNotification after a benign free-text verdict does not warn (I1)', () => {
    const p = clone(actual)
    p.nodes.push({ id: 'notify', kind: 'userNotification', label: 'Notify', position: { x: 0, y: 0 }, durationMin: 5,
      attackTags: [], config: { notifyReporter: true, orgWideWarning: false } })
    p.edges = p.edges.filter((e) => e.id !== 'e-verdict-lessons')
    p.edges.push({ id: 'a', source: 'verdict', target: 'notify' }, { id: 'b', source: 'notify', target: 'lessons' })
    const r = run(p, 'historical')
    expect(r.outcome.kind).toBe('breach')
    expect(r.nodeResults.notify.controls).toEqual([])
  })
  it('no verdict ever reaches the user -> click at walk end + delay (I2)', () => {
    const p = clone(actual)
    p.nodes = p.nodes.filter((n) => n.id !== 'verdict')
    p.edges = [{ id: 'x', source: 'intake', target: 'lessons' }]
    const r = run(p, 'historical')
    expect(r.outcome.kind).toBe('breach')
    expect(tOf(r, 'click')).toBe(50)
  })
  it('never reported with onBenignVerdict -> click at T+5 (I2)', () => {
    const cf = structuredClone(c)
    cf.scenarios.push({ id: 'nr2', label: 'x', reportedAtMin: null, click: { mode: 'onBenignVerdict', delayMin: 5 } })
    const r = simulate(clone(improved), cf, 'nr2', ai) as ReplayResult
    expect(r.outcome.kind).toBe('breach')
    expect(tOf(r, 'click')).toBe(5)
  })
  it('timeline defence events carry final statuses (I3)', () => {
    const r = run(improved, 'assume-breach')
    const status = (id: string) => r.events.find((e) => e.nodeId === id)!.status
    // Fix 1: the verdict warns nobody by itself (report button), so it is a correct verdict, not a late warning.
    expect(status('verdict')).toBe('caught')
    expect(status('contain')).toBe('caught')
    expect(status('notify')).toBe('too-late')
    for (const e of r.events) if (e.nodeId) expect(e.status).toBe(r.nodeResults[e.nodeId].status)
  })
  it('header/url nodes with every check off do not count as analyses (I5)', () => {
    const p = clone(improved)
    for (const id of ['headers', 'urls']) {
      const n = p.nodes.find((x) => x.id === id)!
      for (const k of Object.keys(n.config)) n.config[k] = false
    }
    const cf = structuredClone(c)
    cf.recordedHumanError = null
    const r = simulate(p, cf, 'assume-breach', { ...ai, label: 'benign', score: 0.1 }) as ReplayResult
    expect(r.nodeResults.verdict.verdict).toBe('suspicious')
  })
  it('control labels appear in reasons and events (M2)', () => {
    expect(CONTROL_LABEL.credentialsReset).toBe('Credentials reset')
    expect(CONTROL_LABEL.userWarned).toBe('User warned')
    const r = run(improved, 'assume-breach')
    expect(r.outcome.reason).toMatch(/Credentials reset|Sessions revoked|MFA enforced|Domain blocked/)
    expect(r.outcome.reason).toContain("before T+120")
    expect(r.outcome.reason).not.toMatch(/credentialsReset|mfaEnforced/)
    const ev = r.events.find((e) => e.stepId === 'attackerLogin')!
    expect(ev.text).toMatch(/prevented by [A-Z]/)
  })
  it('decision node note names the route taken (M3)', () => {
    const r = run(improved, 'assume-breach')
    expect(r.nodeResults.decision.note).toBe('Routed: malicious')
  })
})

describe('a verdict is not a warning until a reply reaches the user', () => {
  const notifyCfg = (p: Playbook, cfg: Record<string, boolean>) => {
    const n = p.nodes.find((x) => x.id === 'notify')!
    n.config = { ...n.config, ...cfg }
    return p
  }
  const withFixedClick = (atMin: number) => {
    const cf = structuredClone(c)
    cf.scenarios.push({ id: 'fixed', label: 'x', reportedAtMin: 40, click: { mode: 'fixed', atMin } })
    return cf
  }

  it('shipped playbooks keep their outcomes in both scenarios', () => {
    for (const s of ['historical', 'assume-breach']) {
      expect(run(actual, s).outcome.kind).toBe('breach')
      expect(run(improved, s).outcome.kind).toBe('stopped')
    }
  })
  it('2016 forward-to-IT: the historical all-clear reply is emailed back at T+60 and the click follows at T+65', () => {
    const r = run(actual, 'historical')
    expect(r.replies).toEqual([{ tMin: 60, kind: 'all-clear', nodeId: 'verdict' }])
    expect(tOf(r, 'click')).toBe(65)
    expect(r.outcome.kind).toBe('breach')
  })
  it('forward-to-IT with a non-benign verdict emails a warning back when the verdict finishes', () => {
    const cf = structuredClone(c)
    cf.recordedHumanError = null
    const r = simulate(clone(actual), cf, 'historical', ai) as ReplayResult
    expect(r.replies).toEqual([{ tMin: 60, kind: 'warning', nodeId: 'verdict' }])
    expect(r.nodeResults.verdict.controls).toEqual(['userWarned'])
    expect(r.outcome).toMatchObject({ kind: 'stopped', stoppedAtStepId: 'click' })
    expect(tOf(r, 'click')).toBe(60)
  })
  it('report button: the analyst verdict at T+87 warns nobody; User notification delivers the warning at T+107', () => {
    const r = run(improved, 'historical')
    expect(r.nodeResults.verdict.endMin).toBe(87)
    expect(r.nodeResults.verdict.controls).toEqual([])
    expect(r.replies).toEqual([{ tMin: 107, kind: 'warning', nodeId: 'notify' }])
    expect(r.outcome).toMatchObject({ kind: 'stopped', stoppedAtStepId: 'click' })
    expect(tOf(r, 'click')).toBe(107)
    expect(r.outcome.reason).toBe('Stopped at User clicks link: a warning reached the user (T+107)')
  })
  it('delayed warning: a click at T+100 happens although the verdict was malicious at T+87', () => {
    const r = simulate(clone(improved), withFixedClick(100), 'fixed', ai) as ReplayResult
    expect(r.nodeResults.verdict.verdict).toBe('malicious')
    const click = r.events.find((e) => e.stepId === 'click')!
    expect(click).toMatchObject({ tMin: 100, status: 'happened' })
    expect(r.nodeResults.notify.status).toBe('too-late')
    // Containment's Domain blocked at T+102 still stops the credential entry at T+102.
    expect(r.outcome).toMatchObject({ kind: 'stopped', stoppedAtStepId: 'credentialsEntered' })
  })
  it('notification switched off: no reply ever comes, the user clicks at walk end + 5 and Domain blocked stops it', () => {
    const r = run(notifyCfg(clone(improved), { notifyReporter: false, orgWideWarning: false }), 'historical')
    expect(r.replies).toEqual([])
    expect(r.nodeResults.notify.controls).toEqual([])
    expect(tOf(r, 'click')).toBe(112)
    expect(r.outcome).toMatchObject({ kind: 'stopped', stoppedAtStepId: 'click' })
    expect(r.outcome.reason).toMatch(/Domain blocked/)
    expect(r.outcome.reason).not.toMatch(/User warned/)
  })
  it('org-wide warning alone still warns the user', () => {
    const r = run(notifyCfg(clone(improved), { notifyReporter: false, orgWideWarning: true }), 'historical')
    expect(r.replies).toEqual([{ tMin: 107, kind: 'warning', nodeId: 'notify' }])
    expect(r.nodeResults.notify.controls).toEqual(['userWarned'])
  })
})

describe('an inconclusive AI reading never helps a benign verdict', () => {
  const cachedAi = c.cachedAi as TriageResult
  // Reply-To check only (no evidence on this case), URL checks off, AI threshold 1.00 so the cached 0.98 phishing
  // score counts as no evidence. With placeholder, the AI step is swapped for a URL node with every check off and
  // the same 2-minute duration, so both runs have identical timing and no AI evidence.
  const weakPlaybook = (placeholder: boolean) => {
    const p = clone(improved)
    for (const n of p.nodes) {
      if (n.id === 'headers') for (const k of Object.keys(n.config)) n.config[k] = k === 'checkReplyTo'
      if (n.id === 'urls') for (const k of Object.keys(n.config)) n.config[k] = false
      if (n.id === 'ai') {
        n.config = { ...n.config, threshold: 1 }
        if (placeholder) {
          n.kind = 'urlAnalysis'
          n.config = { expandShorteners: false, lookalikeCheck: false, detonate: false }
        }
      }
    }
    return p
  }
  const summary = (r: ReplayResult) => ({
    verdict: r.nodeResults.verdict.verdict, verdictEnd: r.nodeResults.verdict.endMin, outcome: r.outcome,
    attack: r.events.filter((e) => e.side === 'attack').map((e) => [e.stepId, e.tMin, e.status]),
  })

  for (const s of ['historical', 'assume-breach']) {
    it(`below-threshold AI gives the same replay as a no-evidence placeholder of equal duration (${s})`, () => {
      const withAi = run(weakPlaybook(false), s, cachedAi)
      const without = run(weakPlaybook(true), s, cachedAi)
      expect(withAi.nodeResults.ai.aiReading).toMatchObject({ counted: false, weight: 0 })
      expect(withAi.nodeResults.ai.endMin).toBe(without.nodeResults.ai.endMin)
      expect(withAi.nodeResults.verdict.verdict).toBe('suspicious')
      expect(summary(withAi)).toEqual(summary(without))
      expect(withAi.outcome.kind).toBe('stopped')
    })
  }
  it('a conclusive AI reading at or above the threshold still counts as an analysis', () => {
    const p = weakPlaybook(false)
    p.nodes.find((n) => n.id === 'ai')!.config.threshold = 0.7
    const r = run(p, 'assume-breach', { ...cachedAi, label: 'benign', score: 0.9 })
    expect(r.nodeResults.ai.aiReading).toMatchObject({ counted: true, weight: 0 })
    expect(r.nodeResults.verdict.verdict).toBe('benign')
  })
  it('shipped outcomes, stop steps and times hold with cached and heuristic triage', () => {
    for (const a of [cachedAi, ai]) {
      for (const s of ['historical', 'assume-breach']) {
        expect(run(actual, s, a).outcome.kind).toBe('breach')
      }
      const hist = run(improved, 'historical', a)
      expect(hist.outcome).toMatchObject({ kind: 'stopped', stoppedAtStepId: 'click' })
      expect(tOf(hist, 'click')).toBe(107)
      const ab = run(improved, 'assume-breach', a)
      expect(ab.outcome).toMatchObject({ kind: 'stopped', stoppedAtStepId: 'attackerLogin' })
      expect(tOf(ab, 'attackerLogin')).toBe(120)
      expect(ab.nodeResults.contain.endMin).toBe(102)
    }
  })
})

describe('only analyses that found nothing can clear an email, and one AI input counts once', () => {
  const cachedAi = c.cachedAi as TriageResult
  // Header and URL checks configurable; every other shipped setting as in the improved playbook.
  const pb = (opts: { replyToOnly?: boolean; threshold?: number; secondAi?: boolean } = {}) => {
    const p = clone(improved)
    for (const n of p.nodes) {
      if (n.id === 'headers') for (const k of Object.keys(n.config)) n.config[k] = opts.replyToOnly === true && k === 'checkReplyTo'
      if (n.id === 'urls') for (const k of Object.keys(n.config)) n.config[k] = false
      if (n.id === 'ai' && opts.threshold !== undefined) n.config.threshold = opts.threshold
    }
    if (opts.secondAi) {
      const ai = p.nodes.find((n) => n.id === 'ai')!
      p.nodes.push({ ...structuredClone(ai), id: 'ai2', label: 'AI triage 2', position: { x: 0, y: 260 } })
      p.edges.find((e) => e.id === 'e-ai-verdict')!.target = 'ai2'
      p.edges.push({ id: 'e-ai2-verdict', source: 'ai2', target: 'verdict' })
    }
    return p
  }
  const verdictOf = (r: ReplayResult) => r.nodeResults.verdict.verdict

  for (const s of ['historical', 'assume-breach']) {
    it(`a second AI node reusing a benign reading does not turn Suspicious into Benign (${s})`, () => {
      const benign = { ...cachedAi, label: 'benign' as const, score: 0.9 }
      const one = run(pb(), s, benign)
      const two = run(pb({ secondAi: true }), s, benign)
      expect(verdictOf(one)).toBe('suspicious')
      expect(verdictOf(two)).toBe('suspicious')
      expect(two.outcome.kind).toBe(one.outcome.kind)
      expect(two.outcome.kind).toBe('stopped')
    })
    it(`a weak phishing reading above a low threshold never helps clear the email (${s})`, () => {
      const weak = { ...cachedAi, label: 'phishing' as const, score: 0.06 }
      const counted = run(pb({ replyToOnly: true, threshold: 0.05 }), s, weak)
      const inconclusive = run(pb({ replyToOnly: true, threshold: 1 }), s, weak)
      expect(counted.nodeResults.ai.aiReading).toMatchObject({ counted: true })
      expect(verdictOf(counted)).toBe('suspicious')
      expect(verdictOf(inconclusive)).toBe('suspicious')
      expect(counted.outcome.kind).toBe('stopped')
    })
  }
  it('a second AI node does not add the same AI evidence again', () => {
    const mid = { ...cachedAi, label: 'phishing' as const, score: 0.6 }
    // Threshold 0.5, so 0.6 counts. Counted twice, noisy-or would give 0.84 and Malicious.
    const one = run(pb({ threshold: 0.5 }), 'assume-breach', mid)
    const two = run(pb({ threshold: 0.5, secondAi: true }), 'assume-breach', mid)
    expect(verdictOf(one)).toBe('suspicious')
    expect(verdictOf(two)).toBe('suspicious')
    expect(two.nodeResults.verdict.note).toBe(one.nodeResults.verdict.note)
    expect(two.nodeResults.ai2.note).toMatch(/counted once/)
  })
  it('a conclusive phishing reading alone is still an analysis: the verdict follows it, not the recorded decision', () => {
    const r = run(pb(), 'assume-breach', cachedAi)
    expect(verdictOf(r)).toBe('malicious')
    expect(r.nodeResults.verdict.note).toMatch(/Verdict follows evidence/)
  })
  it('a conclusive benign AI reading plus one clean check can still clear the email', () => {
    const r = run(pb({ replyToOnly: true }), 'assume-breach', { ...cachedAi, label: 'benign', score: 0.9 })
    expect(verdictOf(r)).toBe('benign')
  })
})

describe('a repeated clean check counts once toward a benign verdict', () => {
  // Header node(s) with given checks, URL checks off, AI below threshold (counts as nothing).
  const pb = (headerChecks: string[][]) => {
    const p = clone(improved)
    for (const n of p.nodes) {
      if (n.id === 'urls') for (const k of Object.keys(n.config)) n.config[k] = false
      if (n.id === 'ai') n.config.threshold = 1
    }
    const headers = p.nodes.find((n) => n.id === 'headers')!
    const setChecks = (n: typeof headers, on: string[]) => { for (const k of Object.keys(n.config)) n.config[k] = on.includes(k) }
    setChecks(headers, headerChecks[0])
    headerChecks.slice(1).forEach((on, i) => {
      const id = `headers${i + 2}`
      const copy = { ...structuredClone(headers), id, label: `Header analysis ${i + 2}` }
      setChecks(copy, on)
      p.nodes.push(copy)
      const prev = i === 0 ? 'headers' : `headers${i + 1}`
      const e = p.edges.find((x) => x.source === prev && x.target === 'urls')!
      e.target = id
      p.edges.push({ id: `e-${id}-urls`, source: id, target: 'urls' })
    })
    return p
  }
  const cachedAi = c.cachedAi as TriageResult

  for (const s of ['historical', 'assume-breach']) {
    it(`two identical clean Reply-To checks give the same result as one (${s})`, () => {
      const one = run(pb([['checkReplyTo']]), s, cachedAi)
      const two = run(pb([['checkReplyTo'], ['checkReplyTo']]), s, cachedAi)
      expect(one.nodeResults.verdict.verdict).toBe('suspicious')
      expect(two.nodeResults.verdict.verdict).toBe('suspicious')
      expect(two.outcome.kind).toBe(one.outcome.kind)
      expect(two.outcome.kind).toBe('stopped')
    })
  }
  it('two different clean checks are still two analyses and can clear the email', () => {
    // On this case DKIM is "none" and Reply-To matches, so both checks come back clean.
    const r = run(pb([['checkReplyTo'], ['checkDkim']]), 'assume-breach', cachedAi)
    expect(r.nodeResults.verdict.verdict).toBe('benign')
  })
  it('a repeated node that adds a new clean check counts', () => {
    const r = run(pb([['checkReplyTo'], ['checkReplyTo', 'checkDkim']]), 'assume-breach', cachedAi)
    expect(r.nodeResults.verdict.verdict).toBe('benign')
  })
})

describe('a repeated finding counts once toward the verdict', () => {
  // Header checks off, AI below threshold; a URL step with the given checks, then a second URL step.
  const pb = (first: string[], second: string[]) => {
    const p = clone(improved)
    const setChecks = (n: Playbook['nodes'][number], on: string[]) => { for (const k of Object.keys(n.config)) n.config[k] = on.includes(k) }
    for (const n of p.nodes) {
      if (n.id === 'headers') setChecks(n, [])
      if (n.id === 'ai') n.config.threshold = 1
    }
    const urls = p.nodes.find((n) => n.id === 'urls')!
    setChecks(urls, first)
    const copy = { ...structuredClone(urls), id: 'urls2', label: 'URL analysis 2' }
    setChecks(copy, second)
    p.nodes.push(copy)
    p.edges.find((e) => e.source === 'urls' && e.target === 'ai')!.target = 'urls2'
    p.edges.push({ id: 'e-urls2-ai', source: 'urls2', target: 'ai' })
    return p
  }
  const cachedAi = c.cachedAi as TriageResult

  it('one lookalike finding gives strength 0.60 (suspicious)', () => {
    const r = run(pb(['lookalikeCheck'], []), 'historical', cachedAi)
    expect(r.nodeResults.verdict.verdict).toBe('suspicious')
    expect(r.nodeResults.verdict.note).toContain('strength 0.60')
  })
  it('the same lookalike finding from a second step adds 0 and does not make the verdict malicious', () => {
    const r = run(pb(['lookalikeCheck'], ['lookalikeCheck']), 'historical', cachedAi)
    expect(r.nodeResults.verdict.verdict).toBe('suspicious')
    expect(r.nodeResults.verdict.note).toContain('strength 0.60')
    const repeat = r.nodeResults.urls2.evidence
    expect(repeat).toHaveLength(1)
    expect(repeat[0].weight).toBe(0)
    expect(repeat[0].text).toContain('already found by URL analysis, adds 0')
    expect(r.nodeResults.urls.evidence[0].weight).toBe(0.6)
  })
  it('a different finding from a second step still adds its weight', () => {
    const r = run(pb(['lookalikeCheck'], ['detonate']), 'historical', cachedAi)
    expect(r.nodeResults.verdict.verdict).toBe('malicious')
    expect(r.nodeResults.verdict.note).toContain('strength 0.88')
  })
})

describe('settings a step type does not define never count as checks', () => {
  const header = (config: PlaybookNode['config']): PlaybookNode =>
    ({ id: 'h', kind: 'headerAnalysis', label: 'Header analysis', position: { x: 0, y: 0 }, durationMin: 5, attackTags: [], config })

  it('only the step type\'s own switches are checks', () => {
    expect(analysisChecks(header({ checkReplyTo: true, madeUpCheck: true }))).toEqual(['headerAnalysis.checkReplyTo'])
    expect(analysisChecks(header({ madeUpCheck: true }))).toEqual([])
  })
  it('a step with only unknown settings switched on is no analysis', () => {
    expect(analysisKind(header({ madeUpCheck: true }), { evidence: [] })).toBe('none')
  })
  it('an imported playbook with an unknown setting cannot reach the two clean analyses a Benign verdict needs', () => {
    const p = clone(improved)
    for (const n of p.nodes) {
      if (n.id === 'urls') for (const k of Object.keys(n.config)) n.config[k] = false
      if (n.id === 'ai') n.config.threshold = 1
    }
    const headers = p.nodes.find((n) => n.id === 'headers')!
    for (const k of Object.keys(headers.config)) headers.config[k] = k === 'checkReplyTo'
    p.nodes.push({ ...structuredClone(headers), id: 'headers2', label: 'Header analysis 2', config: { madeUpCheck: true } })
    p.edges.find((e) => e.source === 'headers' && e.target === 'urls')!.target = 'headers2'
    p.edges.push({ id: 'e-headers2-urls', source: 'headers2', target: 'urls' })
    const imported = parsePlaybook(JSON.stringify(p))
    if (!imported.ok) throw new Error(imported.error)
    expect(imported.playbook.nodes.find((n) => n.id === 'headers2')!.config).toEqual({ madeUpCheck: true })
    const r = run(imported.playbook, 'assume-breach', c.cachedAi as TriageResult)
    expect(r.nodeResults.verdict.verdict).toBe('suspicious')
  })
})

describe('a warning that stops the click is the only control credited', () => {
  const cachedAi = c.cachedAi as TriageResult
  it('improved / historical: the user never clicked, so Containment is not credited with preventing the click', () => {
    const r = run(improved, 'historical', cachedAi)
    expect(r.outcome).toMatchObject({ kind: 'stopped', stoppedAtStepId: 'click', warnedAt: 107 })
    expect(st(r, 'notify')).toBe('caught')
    expect(st(r, 'contain')).toBe('neutral')
  })
  it('improved / assume breach: Containment still blocks the login', () => {
    const r = run(improved, 'assume-breach', cachedAi)
    expect(st(r, 'contain')).toBe('caught')
  })
})

describe('whether a replay reaches an AI triage step', () => {
  // The AI step stays on the canvas but nothing routes to it: URL analysis goes straight to the Human verdict.
  const disconnected = () => {
    const p = clone(improved)
    p.edges = p.edges.filter((e) => e.source !== 'ai' && e.target !== 'ai')
    p.edges.push({ id: 'e-urls-verdict', source: 'urls', target: 'verdict' })
    return p
  }
  for (const s of ['historical', 'assume-breach']) {
    it(`the improved playbook reaches its AI step (${s})`, () => {
      expect(replayReachesAi(clone(improved), c, s)).toBe(true)
    })
    it(`a playbook with no AI step does not (${s})`, () => {
      expect(replayReachesAi(clone(actual), c, s)).toBe(false)
    })
    it(`an AI step nothing routes to is not reached, and the replay result does not depend on the AI (${s})`, () => {
      const p = disconnected()
      expect(replayReachesAi(p, c, s)).toBe(false)
      const a = run(p, s, { label: 'phishing', score: 0.99, reasons: [], attackTags: [], provider: 'heuristic' })
      const b = run(p, s, { label: 'benign', score: 0.99, reasons: [], attackTags: [], provider: 'heuristic' })
      expect(a.nodeResults.ai.status).toBe('not-reached')
      expect(a.outcome).toEqual(b.outcome)
      expect(a.events).toEqual(b.events)
    })
  }
  it('a broken graph reaches nothing', () => {
    const p = clone(improved)
    p.edges.push({ id: 'loop', source: 'lessons', target: 'intake' })
    expect(replayReachesAi(p, c, 'historical')).toBe(false)
  })
})
