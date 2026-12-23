// ST1a: the stress-test contract. A proposal changes one approved setting on a copy of the playbook and cites events
// of the replay it is about. Two runs can both end STOPPED and still differ, so the comparison reads how far each got.
import { describe, expect, it } from 'vitest'
import caseJson from '../../src/cases/podesta-2016.json'
import actualJson from '../../src/playbooks/actual-2016.json'
import improvedJson from '../../src/playbooks/improved-credential-phish.json'
import { NODE_TYPES } from '../../src/domain/nodeTypes'
import { parsePlaybook } from '../../src/domain/playbookIO'
import { CONTROL_LABEL, simulate, type ReplayResult } from '../../src/domain/replay'
import { applyProposal, compareRuns, validateProposal, type StressTestProposal } from '../../src/domain/stressTest'
import type { CaseFile, Playbook } from '../../src/domain/types'

const CASE = caseJson as unknown as CaseFile
const improved = () => structuredClone(improvedJson) as unknown as Playbook
const actual = () => structuredClone(actualJson) as unknown as Playbook

function run(p: Playbook, scenario = 'assume-breach', c: CaseFile = CASE): ReplayResult {
  const r = simulate(p, c, scenario, CASE.cachedAi!)
  if (!r.ok) throw new Error('not ok: ' + JSON.stringify(r.issues))
  return r
}

const slowContainment = (): StressTestProposal => ({
  nodeId: 'contain', setting: 'durationMin', value: 34,
  citedEvents: [{ side: 'defence', id: 'contain', tMin: 102 }, { side: 'attack', id: 'attackerLogin', tMin: 120 }],
  rationale: 'Containment lands only 18 minutes before the login attempt.',
  expectedFurthestStepId: 'attackerLogin',
})

const base = run(improved())
const check = (x: unknown, p: Playbook = improved(), r: ReplayResult = base) => validateProposal(x, p, r, CASE)
const errorOf = (x: unknown, p?: Playbook, r?: ReplayResult) => {
  const v = check(x, p, r)
  return v.ok ? 'ACCEPTED' : v.error
}
/** The slow-containment proposal with some fields replaced. */
const but = (over: Record<string, unknown>) => ({ ...slowContainment(), ...over })

describe('validateProposal accepts approved settings', () => {
  it('returns the proposal for a valid duration change', () => {
    expect(check(slowContainment())).toEqual({ ok: true, proposal: slowContainment() })
  })

  it('returns a copy, so changing the input later does not change the validated proposal', () => {
    const x = slowContainment()
    const v = check(x)
    x.citedEvents[0].tMin = 999
    expect(v).toEqual({ ok: true, proposal: slowContainment() })
  })

  for (const kind of ['headerAnalysis', 'urlAnalysis', 'containment', 'userNotification', 'humanVerdict'] as const) {
    for (const [key, dflt] of Object.entries(NODE_TYPES[kind].defaultConfig)) {
      if (typeof dflt !== 'boolean') continue
      it(`accepts flipping ${kind}.${key}`, () => {
        const p = improved()
        const node = p.nodes.find((n) => n.kind === kind)!
        expect(errorOf(but({ nodeId: node.id, setting: key, value: node.config[key] !== true }), p)).toBe('ACCEPTED')
      })
    }
  }

  it('accepts changing the verdict input to free text', () => {
    expect(errorOf(but({ nodeId: 'verdict', setting: 'verdictInput', value: 'free-text' }))).toBe('ACCEPTED')
  })

  it('accepts exactly the durations parsePlaybook accepts', () => {
    for (const d of [-1, 0, 10080, 10081, 1.5]) {
      const p = improved()
      p.nodes.find((n) => n.id === 'contain')!.durationMin = d
      expect([d, check(but({ value: d })).ok]).toEqual([d, parsePlaybook(JSON.stringify(p)).ok])
    }
  })

  it('accepts a rationale of 400 characters and 5 cited events', () => {
    const five = base.events.slice(0, 5).map((e) => ({ side: e.side, id: e.nodeId ?? e.stepId, tMin: e.tMin }))
    expect(five).toHaveLength(5)
    expect(errorOf(but({ rationale: 'x'.repeat(400), citedEvents: five }))).toBe('ACCEPTED')
  })
})

describe('validateProposal rejects and names the problem', () => {
  const cite = (over: Record<string, unknown>) => but({ citedEvents: [{ side: 'defence', id: 'contain', tMin: 102, ...over }] })
  const cases: Array<[string, unknown, RegExp]> = [
    ['an unknown node', but({ nodeId: 'nope' }), /nodeId.*"nope"/],
    ['a non-string node id', but({ nodeId: 7 }), /nodeId/],
    ['the AI threshold', but({ nodeId: 'ai', setting: 'threshold', value: 0.9 }), /setting "threshold"/],
    ['the intake channel', but({ nodeId: 'intake', setting: 'channel', value: 'forward-to-it' }), /setting "channel"/],
    ['the lessons notes', but({ nodeId: 'lessons', setting: 'notes', value: 'x' }), /setting "notes"/],
    ['a setting of another node type', but({ setting: 'checkSpf', value: false }), /setting "checkSpf"/],
    ['the node label', but({ setting: 'label', value: 'x' }), /setting "label"/],
    ['an inherited property name', but({ setting: 'toString', value: false }), /setting "toString"/],
    ['a __proto__ setting', but({ setting: '__proto__', value: true }), /setting "__proto__"/],
    ['a non-string setting', but({ setting: 3 }), /setting/],
    ['a text duration', but({ value: '34' }), /durationMin/],
    ['an infinite duration', but({ value: Infinity }), /durationMin/],
    ['a text switch value', but({ setting: 'blockDomain', value: 'false' }), /"blockDomain".*true or false/],
    ['an unknown verdict input', but({ nodeId: 'verdict', setting: 'verdictInput', value: 'ask-ai' }), /verdictInput.*forced-choice/],
    ['an unchanged duration', but({ value: 15 }), /already/],
    ['an unchanged switch', but({ setting: 'blockDomain', value: true }), /already/],
    ['an unchanged verdict input', but({ nodeId: 'verdict', setting: 'verdictInput', value: 'forced-choice' }), /already/],
    ['no cited events', but({ citedEvents: [] }), /citedEvents.*1 to 5/],
    ['six cited events', but({ citedEvents: Array(6).fill({ side: 'defence', id: 'contain', tMin: 102 }) }), /citedEvents.*1 to 5/],
    ['cited events that are not a list', but({ citedEvents: 'contain' }), /citedEvents/],
    ['a cited event that is not an object', but({ citedEvents: [null] }), /cited event #1/i],
    ['a cited event at the wrong time', cite({ tMin: 101 }), /cited event #1.*not in this replay/i],
    ['a cited event on the wrong side', cite({ side: 'attack' }), /cited event #1.*not in this replay/i],
    ['a cited event with an unknown id', cite({ id: 'mailboxCollection' }), /cited event #1.*not in this replay/i],
    ['a cited event with an extra key', cite({ text: 'x' }), /cited event #1.*"text"/i],
    ['a rationale over 400 characters', but({ rationale: 'x'.repeat(401) }), /rationale.*400/],
    ['a non-string rationale', but({ rationale: null }), /rationale/],
    ['an unknown expected step', but({ expectedFurthestStepId: 'ransom' }), /expectedFurthestStepId.*"ransom"/],
    ['an extra key', but({ command: 'rm' }), /"command"/],
    ['an own __proto__ key', JSON.parse(JSON.stringify(slowContainment()).replace('{', '{"__proto__":{},')), /"__proto__"/],
  ]
  for (const [name, x, re] of cases) it(`rejects ${name}`, () => expect(errorOf(x)).toMatch(re))

  for (const key of Object.keys(slowContainment())) {
    it(`rejects a proposal without ${key}`, () => {
      const x: Record<string, unknown> = { ...slowContainment() }
      delete x[key]
      expect(errorOf(x)).toMatch(new RegExp(key))
    })
  }

  it('rejects things that are not a plain object', () => {
    for (const x of [null, undefined, [], 42, 'x', true]) expect(errorOf(x)).toMatch(/must be an object/)
  })

  it('does not throw when reading the input throws', () => {
    const x = but({})
    Object.defineProperty(x, 'nodeId', { enumerable: true, get() { throw new Error('boom') } })
    expect(errorOf(x)).toMatch(/could not read/i)
  })

  it('rejects an event reference copied from a different run', () => {
    const p = improved()
    p.nodes.find((n) => n.id === 'contain')!.durationMin = 34
    const other = but({ citedEvents: [{ side: 'defence', id: 'contain', tMin: 121 }] })
    expect(errorOf(other)).toMatch(/not in this replay/i)
    expect(errorOf({ ...other, value: 15 }, p, run(p))).toBe('ACCEPTED')
  })

  it('treats a missing switch or verdict input as its effective value, so spelling it out is a no-op', () => {
    const p = improved()
    delete p.nodes.find((n) => n.id === 'contain')!.config.blockDomain
    delete p.nodes.find((n) => n.id === 'verdict')!.config.verdictInput
    expect(errorOf(but({ setting: 'blockDomain', value: false }), p)).toMatch(/already/)
    expect(errorOf(but({ nodeId: 'verdict', setting: 'verdictInput', value: 'forced-choice' }), p)).toMatch(/already/)
  })
})

describe('applyProposal', () => {
  it('changes only the proposed duration, on a copy', () => {
    const p = improved()
    const expected = improved()
    expected.nodes.find((n) => n.id === 'contain')!.durationMin = 34
    expect(applyProposal(p, slowContainment())).toEqual(expected)
    expect(p).toEqual(improvedJson)
  })

  it('changes a switch on the 2016 playbook without touching the original', () => {
    const p = actual()
    const x = { nodeId: 'verdict', setting: 'twoPersonApproval', value: true, rationale: 'One approver.',
      citedEvents: [{ side: 'defence', id: 'verdict', tMin: 60 }], expectedFurthestStepId: 'mailboxCollection' }
    const v = check(x, p, run(p))
    if (!v.ok) throw new Error(v.error)
    const expected = actual()
    expected.nodes.find((n) => n.id === 'verdict')!.config.twoPersonApproval = true
    expect(applyProposal(p, v.proposal)).toEqual(expected)
    expect(p).toEqual(actualJson)
  })

  it('shares nothing with the original playbook', () => {
    const p = improved()
    const copy = applyProposal(p, slowContainment())
    for (const n of copy.nodes) { n.config.x = 1; n.position.x = -1; n.attackTags.push('x') }
    copy.edges.pop()
    expect(p).toEqual(improvedJson)
  })

  it('fails loudly when the node is not in the playbook', () => {
    expect(() => applyProposal(actual(), slowContainment())).toThrow(/"contain"/)
  })
})

describe('compareRuns', () => {
  const modified = run(applyProposal(improved(), slowContainment()))

  it('shows the account access behind a STOPPED and a CONTAINED outcome (containment 15 to 34 minutes)', () => {
    expect(base.nodeResults.contain.endMin).toBe(102)
    expect(compareRuns(base, modified, CASE, 'attackerLogin')).toEqual({
      baseline: {
        outcome: 'stopped', stoppedAtStepId: 'attackerLogin', furthest: { stepId: 'credentialsEntered', tMin: 12 },
        happened: [{ stepId: 'delivered', tMin: 0 }, { stepId: 'click', tMin: 10 }, { stepId: 'credentialsEntered', tMin: 12 }],
        prevented: [{ stepId: 'attackerLogin', tMin: 120, controls: ['credentialsReset', 'mfaEnforced'] }],
      },
      modified: {
        outcome: 'contained', stoppedAtStepId: 'mailboxCollection', furthest: { stepId: 'attackerLogin', tMin: 120 },
        happened: [{ stepId: 'delivered', tMin: 0 }, { stepId: 'click', tMin: 10 },
          { stepId: 'credentialsEntered', tMin: 12 }, { stepId: 'attackerLogin', tMin: 120 }],
        prevented: [{ stepId: 'mailboxCollection', tMin: 140, controls: ['sessionsRevoked', 'credentialsReset'] }],
      },
      newlyReached: ['attackerLogin'], expectationMet: true,
    })
  })

  it('says the expectation was not met when the modified run got to another step', () => {
    expect(compareRuns(base, modified, CASE, 'mailboxCollection').expectationMet).toBe(false)
  })

  it('lists nothing as newly reached when the modified run does better', () => {
    const r = compareRuns(modified, base, CASE, 'credentialsEntered')
    expect(r.newlyReached).toEqual([])
    expect(r.expectationMet).toBe(true)
  })

  it('reports a breach with every step reached and nothing prevented', () => {
    const s = compareRuns(run(actual()), run(actual()), CASE, 'mailboxCollection').baseline
    expect(s).toMatchObject({ outcome: 'breach', stoppedAtStepId: null, furthest: { stepId: 'mailboxCollection', tMin: 140 }, prevented: [] })
    expect(s.happened).toHaveLength(CASE.attackChain.length)
  })

  it('credits only the warning when the user never clicked', () => {
    const s = compareRuns(run(improved(), 'historical'), run(improved(), 'historical'), CASE, 'delivered').baseline
    expect(s.prevented).toEqual([{ stepId: 'click', tMin: 107, controls: ['userWarned'] }])
  })

  it('names the same controls as the replay event, for every containment switch and both scenarios', () => {
    let seen = 0
    for (const scenario of ['historical', 'assume-breach']) {
      for (const off of [null, ...Object.keys(NODE_TYPES.containment.defaultConfig)]) {
        for (const mins of [0, 15, 34]) {
          const p = improved()
          const contain = p.nodes.find((n) => n.id === 'contain')!
          contain.durationMin = mins
          if (off) contain.config[off] = false
          const r = run(p, scenario)
          for (const s of compareRuns(r, r, CASE, 'click').baseline.prevented) {
            const text = r.events.find((e) => e.side === 'attack' && e.stepId === s.stepId)!.text
            if (!text.includes('prevented by ')) continue
            seen++
            expect(s.controls.map((k) => CONTROL_LABEL[k]).join(', ')).toBe(text.split('prevented by ')[1])
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(10)
  })

  it('works on a case with other step ids', () => {
    const c = structuredClone(CASE)
    for (const s of c.attackChain) if (s.id !== 'click') s.id = `x-${s.id}`
    const r = compareRuns(run(improved(), 'assume-breach', c), run(applyProposal(improved(), slowContainment()), 'assume-breach', c), c, 'x-attackerLogin')
    expect(r.newlyReached).toEqual(['x-attackerLogin'])
    expect(r.expectationMet).toBe(true)
  })

  it('does not change the runs it compares', () => {
    const before = structuredClone([base, modified])
    compareRuns(base, modified, CASE, 'attackerLogin')
    expect([base, modified]).toEqual(before)
  })
})
