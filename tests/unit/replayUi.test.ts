import { describe, expect, it } from 'vitest'
import caseJson from '../../src/cases/podesta-2016.json'
import improved from '../../src/playbooks/improved-credential-phish.json'
import { simulate } from '../../src/domain/replay'
import { validatePlaybook } from '../../src/domain/graph'
import type { CaseFile, Playbook } from '../../src/domain/types'
import { issueText, edgeLooker } from '../../src/ui/replayView'
import { replayFacts, scheduleFacts } from '../../src/ui/replayFacts'
import { timelineRows } from '../../src/ui/Timeline'
import { aiUse, compareShipped } from '../../src/ui/ComparePanel'
import { panToShow } from '../../src/ui/Canvas'
import { buildEditorGraph } from '../../src/ui/flowGraph'
import { nodeCodes } from '../../src/ui/vocab'

const CASE = caseJson as unknown as CaseFile
const PB = () => structuredClone(improved) as unknown as Playbook
const AI = CASE.cachedAi!

describe('graph issues name steps by label (CP1)', () => {
  it('a cycle reads as labels with arrows and the word cycle, never ids', () => {
    const p = PB()
    p.edges.push({ id: 'back', source: 'lessons', target: 'intake' })
    const texts = validatePlaybook(p).map((i) => issueText(i, p))
    const cycle = texts.find((t) => /cycle/i.test(t))!
    expect(cycle).toContain('Lessons learned')
    expect(cycle).toContain('→')
    expect(cycle).not.toMatch(/\blessons\b|\bintake\b|->/)
  })
  it('an unreachable step is named by label', () => {
    const p = PB()
    p.edges = p.edges.filter((e) => e.target !== 'headers')
    const texts = validatePlaybook(p).map((i) => issueText(i, p)).join(' ')
    expect(texts).toContain('Report button')
    expect(texts).not.toContain('intake')
  })
})

describe('strip schedule before a replay', () => {
  it('assume breach: delivery T+0, click T+10, login T+120', () => {
    const f = scheduleFacts(CASE, 'assume-breach')
    expect(f.stepTime('delivered')).toBe(0)
    expect(f.stepTime('click')).toBe(10)
    expect(f.stepTime('attackerLogin')).toBe(120)
    expect(f.stepLook(CASE.attackChain[3])).toBe('scheduled')
    expect(f.nextStep()?.step.id).toBe('delivered')
  })
  it('historical: the click waits on a verdict, so it has no time yet', () => {
    const f = scheduleFacts(CASE, 'historical')
    expect(f.stepTime('click')).toBeNull()
    expect(f.stepTime('mailboxCollection')).toBeNull()
  })
})

describe('clock-gated canvas and timeline', () => {
  const R = simulate(PB(), CASE, 'assume-breach', AI)
  if (!R.ok) throw new Error('sim failed')
  it('at T+105 the contain -> notify edge is active, the malicious branch taken, the others not taken', () => {
    const F = replayFacts(CASE, R, 105)
    const look = edgeLooker(F)
    const e = (s: string, t: string) => PB().edges.find((x) => x.source === s && x.target === t)!
    expect(look(e('contain', 'notify'))).toBe('active')
    expect(look(PB().edges.find((x) => x.branch === 'malicious')!)).toBe('taken')
    expect(look(PB().edges.find((x) => x.branch === 'benign')!)).toBe('not-taken')
    expect(look(e('notify', 'lessons'))).toBe('idle')
  })
  it('the editor graph at T+105: Containment pending, the active edge carries the token time', () => {
    const p = PB()
    const g = buildEditorGraph({ playbook: p, ai: AI, facts: replayFacts(CASE, R, 105), tokenMs: 350 })
    expect(g.nodes.find((n) => n.id === 'contain')!.data.look).toBe('pending')
    expect(g.nodes.find((n) => n.id === 'notify')!.data.look).toBe('running')
    const active = g.edges.filter((x) => x.data!.look === 'active')
    expect(active).toHaveLength(1)
    expect(active[0].data!.tokenMs).toBe(350)
    // Quiet edges first: the active edge draws last.
    expect(g.edges.at(-1)!.data!.look).toBe('active')
  })
  it('timeline rows never run ahead of the clock', () => {
    const p = PB()
    const rows = timelineRows(p, replayFacts(CASE, R, 105), AI, nodeCodes(p.nodes))
    expect(rows.every((r) => r.tMin <= 105)).toBe(true)
    expect(rows.filter((r) => r.nodeId === 'contain').map((r) => r.status)).toEqual(['pending'])
    const done = timelineRows(p, replayFacts(CASE, R, 120), AI, nodeCodes(p.nodes))
    expect(done.filter((r) => r.nodeId === 'contain').map((r) => r.status)).toEqual(['applied', 'caught'])
  })
})

describe('compare', () => {
  it('both shipped playbooks race with the same AI: 2016 breach, improved stopped', () => {
    for (const sc of ['historical', 'assume-breach']) {
      const [actual, better] = compareShipped(CASE, sc, AI)
      expect(actual.playbook.name).toBe('2016 actual workflow')
      expect(actual.result?.outcome.kind).toBe('breach')
      expect(better.result?.outcome.kind).toBe('stopped')
    }
  })
  it('says the AI ran only in the playbook that has an AI triage step that the replay reached', () => {
    for (const sc of ['historical', 'assume-breach']) {
      const [actual, better] = compareShipped(CASE, sc, AI)
      expect(aiUse(actual)).toBe('absent')
      expect(aiUse(better)).toBe('ran')
    }
  })
  it('says the AI was not reached when the playbook has AI triage but the replay never got there', () => {
    const [, better] = compareShipped(CASE, 'historical', AI)
    const r = structuredClone(better.result!)
    for (const n of better.playbook.nodes) if (n.kind === 'aiTriage') r.nodeResults[n.id].status = 'not-reached'
    expect(aiUse({ playbook: better.playbook, result: r })).toBe('not-reached')
  })
})

describe('follow the token (R21: pan, never zoom)', () => {
  const vp = { x: 0, y: 0, zoom: 1 }
  it('no pan while the node is in view', () => {
    expect(panToShow(vp, { x: 100, y: 100, w: 216, h: 124 }, 1000, 600)).toBeNull()
  })
  it('pans just enough to bring a node past the right or bottom edge into view', () => {
    expect(panToShow(vp, { x: 900, y: 100, w: 216, h: 124 }, 1000, 600)).toEqual({ x: -140, y: 0, zoom: 1 })
    expect(panToShow(vp, { x: 100, y: 560, w: 216, h: 124 }, 1000, 600)).toEqual({ x: 0, y: -108, zoom: 1 })
  })
  it('pans back for a node off the left edge', () => {
    expect(panToShow({ x: -400, y: 0, zoom: 1 }, { x: 100, y: 100, w: 216, h: 124 }, 1000, 600)).toEqual({ x: -76, y: 0, zoom: 1 })
  })
})

describe('M6: one replayEnd for the store and the facts', () => {
  it('the store, the facts and the domain agree on the end of a replay', async () => {
    const domain = await import('../../src/domain/replay')
    const store = await import('../../src/state/store')
    const facts = await import('../../src/ui/replayFacts')
    const R = simulate(PB(), CASE, 'assume-breach', AI)
    expect(store.replayEnd).toBe(domain.replayEnd)
    expect(domain.replayEnd(R)).toBe(120)
    expect(domain.replayEnd(null)).toBe(0)
    expect(replayFacts(CASE, R as never, 0).lastEvent).toBe(120)
    expect('lastEventOf' in facts).toBe(false)
  })
})

describe('M7: timeline rows are keyed by event order, not list index', () => {
  it('keys are unique, and a row keeps its key as the clock adds rows', () => {
    const p = PB()
    const R = simulate(p, CASE, 'assume-breach', AI)
    if (!R.ok) throw new Error('sim failed')
    const at = (c: number) => timelineRows(p, replayFacts(CASE, R, c), AI, nodeCodes(p.nodes))
    const early = at(105), late = at(120)
    expect(new Set(late.map((r) => r.key)).size).toBe(late.length)
    for (const r of early) {
      const same = late.find((x) => x.tMin === r.tMin && x.text === r.text && x.lane === r.lane)
      if (same) expect(same.key).toBe(r.key)
    }
    // The containment control row and its result row are distinct rows with distinct keys.
    const contain = late.filter((r) => r.nodeId === 'contain')
    expect(contain).toHaveLength(2)
    expect(contain[0].key).not.toBe(contain[1].key)
  })
})
