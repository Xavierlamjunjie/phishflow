import { describe, it, expect } from 'vitest'
import improved from '../../src/playbooks/improved-credential-phish.json'
import actual from '../../src/playbooks/actual-2016.json'
import { playbookToSop } from '../../src/domain/sop'
import type { Playbook } from '../../src/domain/types'

const base = () => structuredClone(improved) as unknown as Playbook

describe('playbookToSop', () => {
  it('describes the improved playbook', () => {
    const md = playbookToSop(base())
    expect(md).toContain('requires two approvers')
    expect(md).toContain('T1566.002')
    expect(md).toContain('Verdict must be chosen from: Malicious / Suspicious / Benign')
    expect(md.indexOf('## Step 2: Header analysis')).toBeGreaterThan(-1)
    expect(md.indexOf('## Step 2: Header analysis')).toBeLessThan(md.indexOf('## Step 5: Human verdict'))
    expect(md).toMatch(/If Malicious or Suspicious → step 7/)
    expect(md).toMatch(/If Benign → step 9/)
    expect(md).not.toContain('Unconnected steps')
  })
  it('renders the actual playbook with free-text verdict', () => {
    const md = playbookToSop(actual as unknown as Playbook)
    expect(md).toContain('free text')
    expect(md).toContain('single approver')
  })
  it('shows effective duration for two-person verdict (M5)', () => {
    const md = playbookToSop(base())
    const verdict = md.split('## ').find((b) => b.startsWith('Step 5: Human verdict'))!
    expect(verdict).toContain('**Duration:** 25 min')
  })
  it('describes the AI threshold as it behaves (I6)', () => {
    const md = playbookToSop(base())
    expect(md).toContain('Advisory only. Scores below 0.7 add no evidence weight.')
  })
  it('puts orphans in an appendix', () => {
    const p = base(); p.nodes.push({ ...p.nodes[0], id: 'orphan', label: 'Stray node' })
    const md = playbookToSop(p)
    expect(md).toContain('Unconnected steps')
    expect(md.indexOf('Stray node')).toBeGreaterThan(md.indexOf('Unconnected steps'))
  })
  it('warns and lists in array order when there is no single entry', () => {
    const p = base(); p.edges.push({ id: 'x', source: 'lessons', target: 'intake' })
    const md = playbookToSop(p)
    expect(md.split('\n').slice(0, 6).join('\n')).toMatch(/Warning/)
    expect(md.indexOf('Report button')).toBeLessThan(md.indexOf('Header analysis'))
  })
  it('terminates on cycles', () => {
    const p = base(); p.edges.push({ id: 'x', source: 'notify', target: 'ai' })
    expect(playbookToSop(p).length).toBeGreaterThan(0)
  })
})
