// Checkpoint 3, I3: node summaries are built from the evidence that is actually present. No case facts are
// hard-coded (no "bit.ly", no fixed TLD), a missing part never leaves a gap, and the line fits (<= 34 chars).
import { describe, expect, it } from 'vitest'
import type { NodeResult } from '../../src/domain/replay'
import { NODE_TYPES } from '../../src/domain/nodeTypes'
import type { NodeKind, PlaybookNode } from '../../src/domain/types'
import { SUMMARY_MAX, nodeSummary } from '../../src/ui/vocab'

const node = (kind: NodeKind): PlaybookNode =>
  ({ id: kind, kind, label: NODE_TYPES[kind].title, position: { x: 0, y: 0 }, durationMin: 5, attackTags: [], config: { ...NODE_TYPES[kind].defaultConfig } })
const result = (texts: string[]): NodeResult =>
  ({ status: texts.length ? 'caught' : 'neutral', startMin: 0, endMin: 5, note: '', controls: [],
    evidence: texts.map((text) => ({ nodeId: 'x', text, weight: 0.3, provenance: 'reconstructed' as const })) })
const url = (texts: string[]) => nodeSummary(node('urlAnalysis'), { result: result(texts), done: true, ai: null })
const hdr = (texts: string[]) => nodeSummary(node('headerAnalysis'), { result: result(texts), done: true, ai: null })

const SHORT = 'Link uses a URL shortener'
const LOOK = (d: string) => `Lookalike domain: ${d}`
const HARVEST = 'Sandbox detonation found a credential harvest page'

describe('I3: URL analysis summary from the evidence present', () => {
  it('all three findings, with the lookalike TLD from the evidence, within the line budget', () => {
    const s = url([SHORT, LOOK('myaccount.google.com-securitysettingpage.tk'), HARVEST])
    expect(s).toMatch(/lookalike \.tk/)
    expect(s).toMatch(/harvest/)
    expect(s).not.toMatch(/bit\.ly/)
    expect(s.length).toBeLessThanOrEqual(SUMMARY_MAX)
    expect(s.split(' · ')).toHaveLength(3)
  })
  it('only what is present, never an empty gap', () => {
    expect(url([LOOK('login-example.net')])).toBe('Lookalike .net')
    expect(url([SHORT])).toBe('Shortener')
    expect(url([HARVEST])).toBe('Harvest page')
    expect(url([SHORT, HARVEST])).toBe('Shortener · harvest page')
    for (const s of [url([LOOK('a.b.org')]), url([SHORT, HARVEST])]) {
      expect(s).not.toMatch(/ {2}|· ·|^ ·|· $|→\s*$/)
    }
  })
  it('a different case gives a different summary (nothing is hard-coded)', () => {
    expect(url([LOOK('paypa1-secure.com'), HARVEST])).toBe('Lookalike .com · harvest page')
    // Too long for the line with the TLD: the tightest variant drops it rather than overflow the node.
    expect(url([SHORT, LOOK('paypa1-secure.com'), HARVEST])).toBe('Shortener · lookalike · harvest')
  })
  it('a lookalike without a dot still reads', () => {
    expect(url([LOOK('localhost')])).toBe('Lookalike domain')
  })
  it('no findings', () => {
    expect(url([])).toBe('No URL findings')
  })
})

describe('I3: header analysis summary from the evidence present', () => {
  it('the shipped findings read as before', () => {
    expect(hdr(['SPF fail', 'DMARC fail', 'Display name does not match sender address'])).toBe('SPF + DMARC fail · name spoof')
  })
  it('includes a Reply-To mismatch, and fits when every check fails', () => {
    const all = hdr(['SPF fail', 'DKIM fail', 'DMARC fail', 'Display name does not match sender address', 'Reply-To differs from sender address'])
    expect(all).toMatch(/reply-to/i)
    expect(all).toMatch(/spoof/)
    expect(all.length).toBeLessThanOrEqual(SUMMARY_MAX)
  })
  it('no auth failure leaves no gap', () => {
    expect(hdr(['Display name does not match sender address'])).toBe('Name spoof')
    expect(hdr(['Reply-To differs from sender address'])).toBe('Reply-to mismatch')
    expect(hdr([])).toBe('No header findings')
  })
})
