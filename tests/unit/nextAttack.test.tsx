// Checkpoint 3, I6 (ruling R26): the next-attack countdown never counts down to a step whose time depends on
// something that has not happened yet, and never shows the time of a step that ends up prevented before the
// clock gets there. A click that waits on a reply reaching the user reads "User click · waiting for a reply".
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import caseJson from '../../src/cases/podesta-2016.json'
import improved from '../../src/playbooks/improved-credential-phish.json'
import actual from '../../src/playbooks/actual-2016.json'
import { simulate, type ReplayResult } from '../../src/domain/replay'
import type { CaseFile, Playbook } from '../../src/domain/types'
import { replayFacts } from '../../src/ui/replayFacts'
import { AttackStrip } from '../../src/ui/AttackStrip'
import { Inspector } from '../../src/ui/Inspector'

const CASE = caseJson as unknown as CaseFile
const run = (p: unknown, sc: string) => {
  const out = simulate(p as Playbook, CASE, sc, CASE.cachedAi!)
  if (!out.ok) throw new Error('must simulate')
  return out as ReplayResult
}
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const strip = (R: ReplayResult, sc: string, clock: number) => text(renderToStaticMarkup(
  <AttackStrip caseFile={CASE} scenarioId={sc} facts={replayFacts(CASE, R, clock, false, sc)} run="paused" clock={clock} />))

describe('I6: improved playbook, historical (the click waits on the verdict, which never says benign)', () => {
  const R = run(improved, 'historical')
  it('before a reply reaches the user: "User click · waiting for a reply", no time, no countdown', () => {
    const F = replayFacts(CASE, R, 50, false, 'historical')
    expect(F.nextStep()).toMatchObject({ step: { id: 'click' }, at: null, waiting: 'verdict' })
    expect(F.stepTime('click')).toBeNull()
    const s = strip(R, 'historical', 50)
    expect(s).toContain('User click · waiting for a reply')
    // T+107 is when the warning will reach the user and the click will be prevented: never shown early.
    expect(s).not.toContain('T+107')
    expect(s).not.toMatch(/in \d+ min/)
  })
  it('the containment inspector does not count down to the click either', () => {
    const html = renderToStaticMarkup(<Inspector playbook={improved as unknown as Playbook} caseFile={CASE} selectedNodeId="contain"
      output={R} clock={50} complete={false} scenarioId="historical" />)
    expect(text(html)).not.toContain('T+107')
  })
  it('the verdict at T+87 reaches nobody (Fix 1): the click still waits; once the warning arrives at T+107 the chain is over', () => {
    expect(replayFacts(CASE, R, 87, false, 'historical').nextStep()).toMatchObject({ step: { id: 'click' }, at: null, waiting: 'verdict' })
    expect(replayFacts(CASE, R, 107, false, 'historical').nextStep()).toBeNull()
  })
})

describe('I6: 2016 workflow, historical (a benign verdict lets the click happen 5 min later)', () => {
  const R = run(actual, 'historical')
  it('waiting on the verdict before T+60, then a real countdown to the click at T+65', () => {
    expect(replayFacts(CASE, R, 30, false, 'historical').nextStep()).toMatchObject({ at: null, waiting: 'verdict' })
    expect(strip(R, 'historical', 30)).not.toContain('T+65')
    expect(replayFacts(CASE, R, 60, false, 'historical').nextStep()).toMatchObject({ step: { id: 'click' }, at: 65 })
    expect(strip(R, 'historical', 60)).toMatch(/User clicks link T\+65 in 5 min/)
  })
})

describe('I6: assume breach (fixed click time) is unchanged', () => {
  it('the login attempt at T+120 counts down from T+105', () => {
    const R = run(improved, 'assume-breach')
    expect(replayFacts(CASE, R, 105, false, 'assume-breach').nextStep()).toMatchObject({ step: { id: 'attackerLogin' }, at: 120 })
    expect(strip(R, 'assume-breach', 105)).toMatch(/Attacker logs in T\+120 in 15 min/)
  })
})

describe('the click waits on a reply reaching the user, not on the verdict', () => {
  const R = run(improved, 'historical')
  it('at T+90 the verdict finished at T+87, and the strip says the click is waiting for a reply', () => {
    expect(R.nodeResults.verdict.endMin).toBe(87)
    const s = strip(R, 'historical', 90)
    expect(s).toContain('User click · waiting for a reply')
    expect(s).not.toMatch(/waiting on verdict/)
    expect(s).not.toContain('T+107')
  })
  it('the containment inspector at T+90 says the same', () => {
    const html = renderToStaticMarkup(<Inspector playbook={improved as unknown as Playbook} caseFile={CASE} selectedNodeId="contain"
      output={R} clock={90} complete={false} scenarioId="historical" />)
    expect(text(html)).not.toMatch(/waiting on verdict|waits on the verdict/)
  })
})
