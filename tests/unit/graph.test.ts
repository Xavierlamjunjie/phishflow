import { describe, it, expect } from 'vitest'
import improved from '../../src/playbooks/improved-credential-phish.json'
import { validatePlaybook, findEntry } from '../../src/domain/graph'
import type { Playbook } from '../../src/domain/types'

const base = () => structuredClone(improved) as unknown as Playbook
const codes = (p: Playbook) => validatePlaybook(p).map((i) => i.code)

describe('graph', () => {
  it('valid playbook has no issues and an entry', () => {
    expect(validatePlaybook(base())).toEqual([])
    expect(findEntry(base())).toBe('intake')
  })
  it('detects no entry (cycle closed)', () => {
    const p = base(); p.edges.push({ id: 'x', source: 'lessons', target: 'intake' })
    expect(codes(p)).toContain('no-entry'); expect(codes(p)).toContain('cycle')
  })
  it('detects multiple entries', () => {
    const p = base()
    p.nodes.push({ ...p.nodes[0], id: 'second' }); p.edges.push({ id: 'y', source: 'second', target: 'headers' })
    expect(codes(p)).toContain('multiple-entries')
  })
  it('detects cycle', () => {
    const p = base(); p.edges.push({ id: 'x', source: 'notify', target: 'ai' })
    expect(codes(p)).toEqual(['cycle'])
  })
  it('detects dangling edge', () => {
    const p = base(); p.edges.push({ id: 'x', source: 'notify', target: 'ghost' })
    expect(codes(p)).toContain('dangling-edge')
  })
  it('orphan is an unreachable warning', () => {
    const p = base(); p.nodes.push({ ...p.nodes[0], id: 'orphan' })
    expect(codes(p)).toEqual(['unreachable']); expect(findEntry(p)).toBe('intake')
  })
})
