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
