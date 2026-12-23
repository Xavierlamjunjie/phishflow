// The outcome banner names the deciding control at the time it took effect. It never groups a later control under
// an earlier time: a warning that reached the user at T+107 is never shown at T+102, when the domain block went live.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import caseJson from '../../src/cases/podesta-2016.json'
import improved from '../../src/playbooks/improved-credential-phish.json'
import { simulate, type ReplayResult } from '../../src/domain/replay'
import type { CaseFile, Playbook } from '../../src/domain/types'
import { OutcomeBanner } from '../../src/ui/OutcomeBanner'
import { replayFacts } from '../../src/ui/replayFacts'
import { timelineRows } from '../../src/ui/Timeline'
import { Inspector } from '../../src/ui/Inspector'

const CASE = caseJson as unknown as CaseFile
const PB = improved as unknown as Playbook
const AI = CASE.cachedAi!

const banner = (p: Playbook, scenario: string) => {
  const R = simulate(p, CASE, scenario, AI) as ReplayResult
  const html = renderToStaticMarkup(<OutcomeBanner result={R} facts={replayFacts(CASE, R, 400, true, scenario)} playbook={p} />)
  return { R, t: html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim() }
}

describe('outcome banner: each deciding control at its own time', () => {
  it('historical: the click is stopped by the warning that reached the user at T+107, not by a T+102 group', () => {
    const { R, t } = banner(PB, 'historical')
    expect(R.outcome).toMatchObject({ kind: 'stopped', stoppedAtStepId: 'click', warnedAt: 107 })
    expect(t).toMatch(/User warned T\+107/)
    expect(t).not.toMatch(/T\+102/)
    expect(t).not.toMatch(/Domain blocked/)
  })
  it('assume breach: controls that went live together stay grouped (DESIGN.md example)', () => {
    const { R, t } = banner(PB, 'assume-breach')
    expect(R.outcome.warnedAt).toBeUndefined()
    expect(t).toMatch(/Login attempt blocked T\+120/)
    expect(t).toMatch(/Credentials reset \+ MFA enforced T\+102/)
  })
  it('controls that went live at different times are listed with their own times', () => {
    // Containment resets credentials only (T+102); a second, 3-minute containment step after the notification
    // enforces MFA at T+110. Both are live before the login at T+120.
    const p = structuredClone(PB)
    const contain = p.nodes.find((n) => n.id === 'contain')!
    contain.config = { ...contain.config, enforceMfa: false }
    p.nodes.push({ ...structuredClone(contain), id: 'contain2', label: 'Enforce MFA', durationMin: 3,
      config: { resetCredentials: false, revokeSessions: false, enforceMfa: true, blockDomain: false, purgeEmail: false } })
    p.edges.find((e) => e.id === 'e-notify-lessons')!.target = 'contain2'
    p.edges.push({ id: 'e-contain2-lessons', source: 'contain2', target: 'lessons' })
    const { R, t } = banner(p, 'assume-breach')
    expect(R.outcome).toMatchObject({ kind: 'stopped', stoppedAtStepId: 'attackerLogin' })
    expect(t).toMatch(/Credentials reset T\+102 · MFA enforced T\+110/)
    expect(t).not.toMatch(/Credentials reset \+ MFA enforced/)
  })
})

describe('historical: the timeline and inspector credit only the warning, like the banner', () => {
  const R = simulate(PB, CASE, 'historical', AI) as ReplayResult
  const F = replayFacts(CASE, R, 107, true, 'historical')
  const plain = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ')
  it('the Containment result row says it was not tested, never that it prevented the click', () => {
    const rows = timelineRows(PB, F, AI, Object.fromEntries(PB.nodes.map((n) => [n.id, n.id]))).map((r) => r.text)
    expect(rows).toContain('Containment result: not tested · the user was warned at T+107 and never clicked')
    expect(rows.join('\n')).not.toMatch(/Link click prevented/)
  })
  for (const id of ['contain', 'notify']) {
    it(`the ${id} inspector gives no lead time before a click that was never attempted`, () => {
      const t = plain(renderToStaticMarkup(<Inspector playbook={PB} caseFile={CASE} selectedNodeId={id} output={R} clock={107}
        complete scenarioId="historical" onUpdate={() => {}} />))
      expect(t).not.toMatch(/before the link click/)
      expect(t).not.toMatch(/Control lead time/)
    })
  }
  it('the Containment inspector says the warning, not its controls, stopped the chain', () => {
    const t = plain(renderToStaticMarkup(<Inspector playbook={PB} caseFile={CASE} selectedNodeId="contain" output={R} clock={107}
      complete scenarioId="historical" onUpdate={() => {}} />))
    expect(t).toMatch(/Not tested\. A warning reached the user at T\+107 , so the link click was never attempted\./)
  })
})

describe('contained: the chain was stopped after the attacker got into the account', () => {
  const slow = (min: number, config = {}) => {
    const p = structuredClone(PB)
    const n = p.nodes.find((x) => x.id === 'contain')!
    n.durationMin = min
    n.config = { ...n.config, ...config }
    return p
  }
  it('is CONTAINED when the login succeeded and mailbox collection was then blocked', () => {
    const { R, t } = banner(slow(34), 'assume-breach')
    expect(R.outcome).toMatchObject({ kind: 'contained', stoppedAtStepId: 'mailboxCollection' })
    expect(R.outcome.reason).toBe('Contained at Mailbox collected: Sessions revoked, Credentials reset before T+140, after Attacker logs in at T+120')
    expect(t).toMatch(/Contained Attacker logged in T\+120 Mailbox collection blocked T\+140/)
  })
  it('stays STOPPED at the last duration that beats the login (33 minutes, live at T+120)', () => {
    expect(banner(slow(33), 'assume-breach').R.outcome.kind).toBe('stopped')
  })
  it('stays a BREACH when containment is too late for mailbox collection as well', () => {
    expect(banner(slow(54), 'assume-breach').R.outcome.kind).toBe('breach')
  })
  it('follows the login technique, not the step id, so another case gets the same rule', () => {
    const c = JSON.parse(JSON.stringify(CASE).replaceAll('attackerLogin', 'accountUsed').replaceAll('"T1078"', '"T1078.004"')) as CaseFile
    expect((simulate(slow(34), c, 'assume-breach', AI) as ReplayResult).outcome.kind).toBe('contained')
  })
  it('is drawn in the amber too-late tokens with its own word, never in green', () => {
    const p = slow(34)
    const R = simulate(p, CASE, 'assume-breach', AI) as ReplayResult
    const html = renderToStaticMarkup(<OutcomeBanner result={R} facts={replayFacts(CASE, R, 400, true, 'assume-breach')} playbook={p} />)
    expect(html).toContain('--pf-status-too-late')
    expect(html).not.toContain('--pf-status-caught')
  })
})
