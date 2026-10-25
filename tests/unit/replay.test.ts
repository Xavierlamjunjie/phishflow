import { describe, it, expect } from 'vitest'
import podesta from '../../src/cases/podesta-2016.json'
import actual from '../../src/playbooks/actual-2016.json'
import improved from '../../src/playbooks/improved-credential-phish.json'
import { scoreEmail } from '../../src/domain/heuristic'
import { simulate, type ReplayResult } from '../../src/domain/replay'
import type { CaseFile, Playbook, TriageResult } from '../../src/domain/types'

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
    expect(r.nodeResults.verdict.endMin).toBe(97) // brief says 87, omits the +10 twoPersonApproval in effectiveDuration
    expect(Object.values(r.nodeResults).some((n) => n.status === 'missed' || n.status === 'too-late')).toBe(false)
  })
  it('improved -> contained before login (assume-breach)', () => {
    const r = run(improved, 'assume-breach')
    expect(r.outcome.stoppedAtStepId).toBe('attackerLogin')
    expect(r.outcome.reason).toContain('Attacker logs in')
    expect(st(r, 'contain')).toBe('caught')
    expect(st(r, 'verdict')).toBe('too-late')
    expect(r.nodeResults.contain.endMin).toBe(112) // brief says 102, same +10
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
})
