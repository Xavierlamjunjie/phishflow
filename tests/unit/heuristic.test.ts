import { describe, it, expect } from 'vitest'
import podesta from '../../src/cases/podesta-2016.json'
import { scoreEmail } from '../../src/domain/heuristic'
import { combineEvidence } from '../../src/domain/evidence'
import type { CaseEmail, CaseFile, Fact } from '../../src/domain/types'

const f = <T,>(value: T): Fact<T> => ({ value, provenance: 'reconstructed' })
const mail = (over: Partial<CaseEmail> = {}): CaseEmail => ({
  from: f('news@example.org'),
  subject: f('Weekly digest'),
  body: f('Here is your weekly digest of articles.'),
  links: [{ text: 'example.org/digest', href: f('https://example.org/digest') }],
  auth: { spf: f('pass'), dkim: f('pass'), dmarc: f('pass') },
  ...over,
})
const withHref = (href: string) => mail({ links: [{ text: 'Open', href: f(href) }] })

describe('combineEvidence', () => {
  it('is noisy-or and 0 for empty', () => {
    expect(combineEvidence([])).toBe(0)
    expect(combineEvidence([0.5, 0.5])).toBeCloseTo(0.75)
  })
})

describe('scoreEmail', () => {
  it('podesta email scores as phishing', () => {
    const r = scoreEmail((podesta as unknown as CaseFile).email)
    expect(r.label).toBe('phishing')
    expect(r.score).toBeGreaterThanOrEqual(0.75)
    expect(r.provider).toBe('heuristic')
    expect(r.attackTags).toContain('T1566.002')
  })
  it('benign newsletter scores benign', () => {
    const r = scoreEmail(mail())
    expect(r.label).toBe('benign')
    expect(r.reasons).toEqual([])
  })
  it('lookalike host detected', () => {
    const r = scoreEmail(withHref('https://myaccount.google.com-security-alert.example/x'))
    expect(r.reasons.some(s => /lookalike/i.test(s))).toBe(true)
  })
  it('lookalike detected via expandedHref', () => {
    const e = mail({ links: [{ text: 'Open', href: f('https://bit.ly/x'),
      expandedHref: f('http://google.com.evil.tk/x') }] })
    const r = scoreEmail(e)
    expect(r.reasons.some(s => /lookalike/i.test(s))).toBe(true)
    expect(r.reasons.some(s => /shortener/i.test(s))).toBe(true)
  })
  it('real google host is not lookalike', () => {
    const r = scoreEmail(withHref('https://myaccount.google.com/security'))
    expect(r.reasons.some(s => /lookalike/i.test(s))).toBe(false)
  })
  it('hosts on brand-owned domains are not lookalikes (M7)', () => {
    const flagged = (u: string) => scoreEmail(withHref(u)).reasons.some(s => /lookalike/i.test(s))
    expect(flagged('https://www.googleapis.com/x')).toBe(false)
    expect(flagged('https://login.microsoftonline.com/x')).toBe(false)
    expect(flagged('https://accounts.google.com/x')).toBe(false)
    expect(flagged('https://www.pineapple.com/x')).toBe(false)
    expect(flagged('https://myaccount.google.com-security-alert.example/x')).toBe(true)
    expect(flagged('https://paypal-login.example.tk/x')).toBe(true)
  })
  it('link text host differing from href host is flagged', () => {
    const e = mail({ links: [{ text: 'www.paypal.com', href: f('https://example.org/x') }] })
    expect(scoreEmail(e).reasons.some(s => /different/i.test(s))).toBe(true)
  })
  it('score is within 0..1 and reasons are non-empty for phishing', () => {
    const r = scoreEmail((podesta as unknown as CaseFile).email)
    expect(r.score).toBeGreaterThanOrEqual(0)
    expect(r.score).toBeLessThanOrEqual(1)
    expect(r.reasons.length).toBeGreaterThan(0)
  })
})
