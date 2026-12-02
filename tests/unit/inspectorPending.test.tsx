// Task 14 carried items on the Containment / User notification inspector:
// - A pending node always explains when its outcome is decided, in wording that does not depend on the outcome
//   (before, only a node that would end up caught got the sentence, which gave the result away early).
// - "Earlier attack steps" lists only steps that actually happened, never one the defence prevented.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import caseJson from '../../src/cases/podesta-2016.json'
import improved from '../../src/playbooks/improved-credential-phish.json'
import actual from '../../src/playbooks/actual-2016.json'
import { replayEnd, simulate, type ReplayResult } from '../../src/domain/replay'
import type { CaseFile, Playbook } from '../../src/domain/types'
import { Inspector } from '../../src/ui/Inspector'
import { replayFacts } from '../../src/ui/replayFacts'

const CASE = caseJson as unknown as CaseFile
const PLAYBOOKS = { improved: improved as unknown as Playbook, actual: actual as unknown as Playbook }
const SCENARIOS = ['historical', 'assume-breach'] as const

function run(pb: Playbook, sc: string) {
  const out = simulate(pb, CASE, sc, CASE.cachedAi!)
  if (!out.ok) throw new Error('shipped playbook must simulate')
  return out as ReplayResult
}

function text(pb: Playbook, R: ReplayResult, sc: string, nodeId: string, clock: number) {
  const html = renderToStaticMarkup(
    <Inspector playbook={pb} caseFile={CASE} selectedNodeId={nodeId} output={R} clock={clock}
      complete={clock >= replayEnd(R)} scenarioId={sc} onUpdate={() => {}} />,
  )
  return html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ')
}

const section = (t: string, title: string) => new RegExp(`${title}(.*?)(Earlier attack steps|Evidence supporting|Step settings|$)`).exec(t)?.[1] ?? ''

describe('pending outcome wording is the same whatever the outcome', () => {
  it('every pending response node says when its outcome is decided, in all four replays', () => {
    let pendingSeen = 0
    for (const [name, pb] of Object.entries(PLAYBOOKS)) {
      for (const sc of SCENARIOS) {
        const R = run(pb, sc)
        const end = replayEnd(R)
        for (const n of pb.nodes.filter((x) => x.kind === 'containment' || x.kind === 'userNotification')) {
          for (let c = 0; c <= end; c++) {
            const F = replayFacts(CASE, R, c, c >= end, sc)
            if (F.nodeLook(n.id) !== 'pending') continue
            pendingSeen++
            const timing = section(text(pb, R, sc, n.id, c), 'Timing and outcome')
            const where = `${name}/${sc} ${n.id} T+${c}`
            expect(timing, where).toMatch(/The outcome is decided .*It is not credited before then\./)
            expect(timing, where).not.toMatch(/Caught at|Too late to prevent|prevented by/i)
          }
        }
      }
    }
    expect(pendingSeen).toBeGreaterThan(0)
  })

  it('improved / historical: Containment pending at T+102, while the click still waits on the reply (T+107), names no time', () => {
    const pb = PLAYBOOKS.improved
    const R = run(pb, 'historical')
    const timing = section(text(pb, R, 'historical', 'contain', 102), 'Timing and outcome')
    // Fix 1: the warning reaches the user only at T+107, so at T+102 the click's time is still unknown.
    expect(timing).toMatch(/The outcome is decided when the link click is made; its time waits on a reply reaching the user\. It is not credited before then\./)
    expect(timing).not.toContain('T+107')
  })

  it('improved / assume breach: Containment pending at T+105 names the login attempt it races', () => {
    const pb = PLAYBOOKS.improved
    const R = run(pb, 'assume-breach')
    const timing = section(text(pb, R, 'assume-breach', 'contain', 105), 'Timing and outcome')
    expect(timing).toMatch(/The outcome is decided at T\+120 , when the login attempt is made\. It is not credited before then\./)
  })
})

describe('"Earlier attack steps" lists only steps that happened', () => {
  it('improved / historical: the prevented click at T+87 is never listed', () => {
    const pb = PLAYBOOKS.improved
    const R = run(pb, 'historical')
    for (const id of ['contain', 'notify']) {
      for (const c of [102, 105, 107]) {
        const t = text(pb, R, 'historical', id, c)
        expect(t, `${id} T+${c}`).not.toMatch(/Earlier attack steps/)
        expect(t, `${id} T+${c}`).not.toMatch(/before these controls/)
      }
    }
  })

  it('improved / assume breach: the click (T+10) and credential entry (T+12) that happened are listed', () => {
    const pb = PLAYBOOKS.improved
    const R = run(pb, 'assume-breach')
    const t = text(pb, R, 'assume-breach', 'contain', 105)
    expect(t).toMatch(/Earlier attack steps User clicks link T\+10 92 min before these controls Credentials entered T\+12 90 min before these controls/)
  })
})
