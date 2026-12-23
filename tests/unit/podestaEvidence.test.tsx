// Podesta evidence correction. The case stores no display name, and the published technical analysis (P3ISYS) could
// not inspect the original headers, so a display-name mismatch is unverified. The replay records no finding for it,
// and an unverified check never counts as a clean one. The display-name check still works where a case supports it.
// The improved playbook's outcomes are then pinned with AI evidence excluded (threshold above the cached score, the AI
// step's duration unchanged), on the timeline events as well as the banner.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import caseJson from '../../src/cases/podesta-2016.json'
import improved from '../../src/playbooks/improved-credential-phish.json'
import { simulate, type ReplayResult } from '../../src/domain/replay'
import type { CaseFile, Playbook } from '../../src/domain/types'
import { OutcomeBanner } from '../../src/ui/OutcomeBanner'
import { replayFacts } from '../../src/ui/replayFacts'

const CASE = caseJson as unknown as CaseFile
const AI = CASE.cachedAi!
const clone = <T,>(x: T) => structuredClone(x) as T

function run(p: Playbook, scenario: string, c: CaseFile = CASE) {
  const r = simulate(p, c, scenario, AI)
  if (!r.ok) throw new Error('not ok: ' + JSON.stringify(r.issues))
  return r as ReplayResult
}

/** The improved playbook with the AI reading excluded: the threshold sits above the cached score (0.98), so the
 * reading adds no evidence. The AI step stays in place with its 2-minute duration. */
function improvedWithoutAi(containmentMin?: number) {
  const p = clone(improved) as unknown as Playbook
  p.nodes.find((n) => n.id === 'ai')!.config.threshold = 1
  if (containmentMin !== undefined) p.nodes.find((n) => n.id === 'contain')!.durationMin = containmentMin
  return p
}

const attack = (r: ReplayResult) => r.events.filter((e) => e.side === 'attack')
  .map((e) => ({ step: e.stepId, t: e.tMin, status: e.status }))

const bannerText = (p: Playbook, r: ReplayResult, scenario: string) =>
  renderToStaticMarkup(<OutcomeBanner result={r} facts={replayFacts(CASE, r, 400, true, scenario)} playbook={p} />)
    .replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()

describe('the Podesta case has no display-name mismatch finding', () => {
  it('the case records the display-name mismatch as unverified, with its reason and source', () => {
    expect(CASE.signals.displayNameMismatch).toBeNull()
    const note = CASE.unverified?.find((u) => u.signal === 'displayNameMismatch')
    expect(note?.reason).toMatch(/original headers/)
    expect(note?.source).toMatch(/^https:\/\/www\.p3isys\.com\//)
  })

  for (const s of ['historical', 'assume-breach']) {
    it(`the improved header analysis finds no display-name mismatch (${s})`, () => {
      const ev = run(clone(improved) as unknown as Playbook, s).nodeResults.headers.evidence
      expect(ev.some((e) => e.check === 'headerAnalysis.checkDisplayName')).toBe(false)
      expect(ev.some((e) => /display name/i.test(e.text))).toBe(false)
      expect(ev.map((e) => e.check)).toEqual(['headerAnalysis.checkSpf', 'headerAnalysis.checkDmarc'])
    })
  }

  it('a case whose evidence supports a mismatch still gets the display-name finding', () => {
    const c = clone(CASE)
    c.signals.displayNameMismatch = true
    const ev = run(clone(improved) as unknown as Playbook, 'historical', c).nodeResults.headers.evidence
    expect(ev.find((e) => e.check === 'headerAnalysis.checkDisplayName')).toMatchObject({
      text: 'Display name does not match sender address', weight: 0.3 })
  })

  // Header steps with the given checks (URL checks off, AI excluded): the verdict needs two clean analyses for Benign.
  const headerOnly = (checks: string[][]) => {
    const p = improvedWithoutAi()
    for (const n of p.nodes) if (n.id === 'urls') for (const k of Object.keys(n.config)) n.config[k] = false
    const headers = p.nodes.find((n) => n.id === 'headers')!
    const set = (n: typeof headers, on: string[]) => { for (const k of Object.keys(n.config)) n.config[k] = on.includes(k) }
    set(headers, checks[0])
    const copy = { ...clone(headers), id: 'headers2', label: 'Header analysis 2' }
    set(copy, checks[1])
    p.nodes.push(copy)
    p.edges.find((e) => e.source === 'headers' && e.target === 'urls')!.target = 'headers2'
    p.edges.push({ id: 'e-headers2-urls', source: 'headers2', target: 'urls' })
    return p
  }
  it('an unverified display-name check is not a clean analysis, so it cannot help clear the email', () => {
    const r = run(headerOnly([['checkDisplayName'], ['checkReplyTo']]), 'assume-breach')
    expect(r.nodeResults.headers.evidence).toEqual([])
    expect(r.nodeResults.headers.note).toMatch(/display name not verified/i)
    expect(r.nodeResults.verdict.verdict).toBe('suspicious')
  })
  it('the same check on a case that establishes no mismatch is a clean analysis', () => {
    const c = clone(CASE)
    c.signals.displayNameMismatch = false
    const r = run(headerOnly([['checkDisplayName'], ['checkReplyTo']]), 'assume-breach', c)
    expect(r.nodeResults.verdict.verdict).toBe('benign')
  })
})

describe('improved playbook without AI evidence: outcomes on the corrected evidence', () => {
  it('the AI step keeps its duration and adds no evidence', () => {
    const base = run(clone(improved) as unknown as Playbook, 'assume-breach')
    const r = run(improvedWithoutAi(), 'assume-breach')
    expect(r.nodeResults.ai.aiReading).toMatchObject({ counted: false, weight: 0 })
    expect(r.nodeResults.verdict.note).toMatch(/strength 0\.95/)
    expect([r.nodeResults.ai.startMin, r.nodeResults.ai.endMin]).toEqual([base.nodeResults.ai.startMin, base.nodeResults.ai.endMin])
    expect(r.nodeResults.verdict.endMin).toBe(87)
  })

  it('assume breach: Malicious verdict, login blocked at T+120, STOPPED', () => {
    const p = improvedWithoutAi()
    const r = run(p, 'assume-breach')
    expect(r.nodeResults.verdict.verdict).toBe('malicious')
    expect(r.nodeResults.contain.endMin).toBe(102)
    expect(attack(r)).toEqual([
      { step: 'delivered', t: 0, status: 'happened' },
      { step: 'click', t: 10, status: 'happened' },
      { step: 'credentialsEntered', t: 12, status: 'happened' },
      { step: 'attackerLogin', t: 120, status: 'prevented' },
    ])
    expect(r.outcome).toMatchObject({ kind: 'stopped', stoppedAtStepId: 'attackerLogin' })
    const t = bannerText(p, r, 'assume-breach')
    expect(t).toMatch(/Stopped/i)
    expect(t).toMatch(/Login attempt blocked T\+120/)
    expect(t).toMatch(/Credentials reset \+ MFA enforced T\+102/)
  })

  it('assume breach with 34-minute containment: login succeeds at T+120, mailbox collection blocked at T+140, CONTAINED', () => {
    const p = improvedWithoutAi(34)
    const r = run(p, 'assume-breach')
    expect(r.nodeResults.verdict.verdict).toBe('malicious')
    expect(r.nodeResults.contain.endMin).toBe(121)
    expect(attack(r)).toEqual([
      { step: 'delivered', t: 0, status: 'happened' },
      { step: 'click', t: 10, status: 'happened' },
      { step: 'credentialsEntered', t: 12, status: 'happened' },
      { step: 'attackerLogin', t: 120, status: 'happened' },
      { step: 'mailboxCollection', t: 140, status: 'prevented' },
    ])
    expect(r.outcome).toMatchObject({ kind: 'contained', stoppedAtStepId: 'mailboxCollection' })
    const t = bannerText(p, r, 'assume-breach')
    expect(t).toMatch(/Contained/i)
    expect(t).not.toMatch(/Stopped/i)
    expect(t).toMatch(/Attacker logged in T\+120/)
    expect(t).toMatch(/Mailbox collection blocked T\+140/)
    expect(t).not.toMatch(/Login attempt blocked/)
  })
})
