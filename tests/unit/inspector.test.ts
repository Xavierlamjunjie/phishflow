import { describe, expect, it } from 'vitest'
import improved from '../../src/playbooks/improved-credential-phish.json'
import caseJson from '../../src/cases/podesta-2016.json'
import { simulate, CONTROL_LABEL, type ReplayResult } from '../../src/domain/replay'
import { NODE_TYPES } from '../../src/domain/nodeTypes'
import type { CaseFile, NodeKind, Playbook, PlaybookNode } from '../../src/domain/types'
import {
  configControls, configFields, parseDuration, parseNumber, parseTag, provenanceCounts,
} from '../../src/ui/inspectorFields'
import { controlText, evidenceBefore, replayFacts } from '../../src/ui/replayFacts'
import { replayEnd } from '../../src/domain/replay'

const CASE = caseJson as unknown as CaseFile
const PB = improved as unknown as Playbook
const node = (id: string) => PB.nodes.find((n) => n.id === id)!
const fresh = (kind: NodeKind, config: PlaybookNode['config'] = { ...NODE_TYPES[kind].defaultConfig }): PlaybookNode =>
  ({ id: kind, kind, label: NODE_TYPES[kind].title, position: { x: 0, y: 0 }, durationMin: 5, attackTags: [], config })

const run = () => {
  const out = simulate(PB, CASE, 'assume-breach', CASE.cachedAi!)
  if (!out.ok) throw new Error('shipped playbook must simulate')
  return out as ReplayResult
}

describe('configFields: generated from the value types in defaultConfig', () => {
  it('human verdict: verdictInput is a Select (Forced choice / Free text), twoPersonApproval a Switch', () => {
    const f = configFields(node('verdict'))
    expect(f.map((x) => [x.key, x.kind])).toEqual([['verdictInput', 'select'], ['twoPersonApproval', 'switch']])
    expect(f[0].options).toEqual([{ value: 'forced-choice', label: 'Forced choice' }, { value: 'free-text', label: 'Free text' }])
    expect(f[0].value).toBe('forced-choice')
    expect(f[1].value).toBe(true)
  })
  it('report intake: channel is a Select (Report button / Forward to IT)', () => {
    const [ch] = configFields(node('intake'))
    expect(ch.kind).toBe('select')
    expect(ch.options!.map((o) => o.label)).toEqual(['Report button', 'Forward to IT'])
  })
  it('other strings are a Textarea, numbers an Input', () => {
    expect(configFields(node('lessons'))[0]).toMatchObject({ key: 'notes', kind: 'textarea', value: '' })
    expect(configFields(node('ai'))[0]).toMatchObject({ key: 'threshold', kind: 'number', value: 0.7, min: 0, max: 1 })
  })
  it('switch labels: checks read as approved, containment controls use CONTROL_LABEL', () => {
    expect(configFields(node('headers')).map((f) => f.label)).toEqual(['SPF', 'DKIM', 'DMARC', 'Display name', 'Reply to'])
    expect(configFields(node('urls')).map((f) => f.label)).toEqual(['Expand shorteners', 'Lookalike check', 'Detonate'])
    expect(configFields(node('contain')).map((f) => f.label)).toEqual(
      ['credentialsReset', 'sessionsRevoked', 'mfaEnforced', 'domainBlocked', 'emailPurged'].map((k) => CONTROL_LABEL[k as keyof typeof CONTROL_LABEL]))
    expect(configFields(node('notify')).map((f) => f.label)).toEqual(['Notify reporter', 'Org-wide warning'])
  })
  it('a missing config key shows the registry default; decision has no fields', () => {
    expect(configFields(fresh('humanVerdict', {}))[1].value).toBe(false)
    expect(configFields(fresh('decision'))).toEqual([])
  })
})

describe('field parsing', () => {
  it('duration: whole minutes, 0 or more', () => {
    expect(parseDuration(' 7 ')).toEqual({ ok: true, value: 7 })
    expect(parseDuration('0')).toEqual({ ok: true, value: 0 })
    for (const bad of ['', '-1', '2.5', 'ten']) expect(parseDuration(bad).ok).toBe(false)
  })
  it('number: within range', () => {
    expect(parseNumber('0.55', { min: 0, max: 1 })).toEqual({ ok: true, value: 0.55 })
    expect(parseNumber('1.2', { min: 0, max: 1 }).ok).toBe(false)
    expect(parseNumber('', { min: 0 }).ok).toBe(false)
  })
  it('ATT&CK tag: normalised technique id, no duplicates', () => {
    expect(parseTag(' t1566.002 ', [])).toEqual({ ok: true, value: 'T1566.002' })
    expect(parseTag('T1078', [])).toEqual({ ok: true, value: 'T1078' })
    expect(parseTag('phish', []).ok).toBe(false)
    expect(parseTag('T1566.002', ['T1566.002'])).toMatchObject({ ok: false, error: expect.stringMatching(/already/i) })
  })
})

describe('configControls: what the config applies, before any replay', () => {
  it('containment maps its switches to controls; notification warns the user', () => {
    expect(configControls(node('contain'))).toEqual(['credentialsReset', 'sessionsRevoked', 'mfaEnforced', 'domainBlocked', 'emailPurged'])
    expect(configControls(fresh('containment', { resetCredentials: true }))).toEqual(['credentialsReset'])
    expect(configControls(node('notify'))).toEqual(['userWarned'])
    expect(configControls(node('headers'))).toEqual([])
  })
  it('notification with both switches off warns nobody; org-wide warning alone still warns (Fix 1)', () => {
    expect(configControls(fresh('userNotification', { notifyReporter: false, orgWideWarning: false }))).toEqual([])
    expect(configControls(fresh('userNotification', { notifyReporter: false, orgWideWarning: true }))).toEqual(['userWarned'])
  })
})

describe('R22: control ids never reach the screen', () => {
  it('controlText maps every known id inside domain text', () => {
    expect(controlText('Applies: credentialsReset, sessionsRevoked, mfaEnforced')).toBe('Applies: Credentials reset, Sessions revoked, MFA enforced')
  })
  it('no engine note or event text keeps a raw id after controlText', () => {
    const r = run()
    const texts = [...Object.values(r.nodeResults).map((x) => x.note), ...r.events.map((e) => e.text)].map(controlText)
    const ids = new RegExp(`\\b(${Object.keys(CONTROL_LABEL).join('|')})\\b`)
    for (const t of texts) expect(t).not.toMatch(ids)
    expect(r.nodeResults.contain.note).toMatch(ids) // the domain note itself still carries ids (R22: UI maps them)
  })
})

describe('replayFacts: clock-gated facts (DESIGN.md reveal rule)', () => {
  it('mid-replay at T+105: containment is pending until the login attempt at T+120', () => {
    const f = replayFacts(CASE, run(), 105)
    expect(f.complete).toBe(false)
    expect(f.nodeLook('contain')).toBe('pending')
    expect(f.decider('contain')).toEqual({ at: 120, stepId: 'attackerLogin' })
    expect(f.nodeLook('notify')).toBe('running')
    expect(f.nodeLook('lessons')).toBe('waiting')
    expect(f.nextStep()).toMatchObject({ step: { id: 'attackerLogin' }, at: 120 })
  })
  it('complete: containment caught, the verdict caught, User notification too late for the link click (Fix 1)', () => {
    const r = run()
    const f = replayFacts(CASE, r, replayEnd(r))
    expect(f.complete).toBe(true)
    expect(f.nodeLook('contain')).toBe('caught')
    // The report-button verdict warns nobody by itself; the warning that came too late is User notification's.
    expect(f.nodeLook('verdict')).toBe('caught')
    expect(f.nodeLook('notify')).toBe('too-late')
    const late = f.tooLateFacts('notify')
    expect(late.end).toBe(107)
    expect(late.missed.map((e) => [e.stepId, e.tMin])).toEqual([['click', 10]])
    expect(late.still?.s.id).toBe('attackerLogin')
  })
  it('Ready (clock -1): nothing is revealed', () => {
    const f = replayFacts(CASE, run(), -1)
    expect(PB.nodes.every((n) => f.nodeLook(n.id) === 'waiting')).toBe(true)
  })
  it('evidence the human verdict weighed: everything before it on the path (6 items; no display-name finding on this case)', () => {
    const r = run()
    const kind = (id: string) => PB.nodes.find((n) => n.id === id)?.kind
    expect(evidenceBefore(r, kind, 'verdict')).toHaveLength(6)
    expect(evidenceBefore(r, kind, 'contain')).toEqual(evidenceBefore(r, kind, 'verdict'))
  })
})

describe('case summary', () => {
  it('counts sourced and reconstructed facts in the case file', () => {
    const c = provenanceCounts(CASE)
    expect(c.sourced).toBeGreaterThan(0)
    expect(c.reconstructed).toBeGreaterThan(0)
  })
})
