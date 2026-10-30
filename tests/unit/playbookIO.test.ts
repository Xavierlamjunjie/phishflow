import { describe, it, expect } from 'vitest'
import improved from '../../src/playbooks/improved-credential-phish.json'
import actual from '../../src/playbooks/actual-2016.json'
import { NODE_TYPES } from '../../src/domain/nodeTypes'
import { serializePlaybook, parsePlaybook } from '../../src/domain/playbookIO'
import type { Playbook } from '../../src/domain/types'

const base = () => structuredClone(improved) as unknown as Playbook
const err = (v: unknown) => {
  const r = parsePlaybook(typeof v === 'string' ? v : JSON.stringify(v))
  if (r.ok) throw new Error('expected failure')
  return r.error
}

describe('playbookIO', () => {
  it('round-trips both shipped playbooks', () => {
    for (const p of [improved, actual] as unknown as Playbook[]) {
      const r = parsePlaybook(serializePlaybook(p))
      expect(r.ok).toBe(true)
      if (r.ok) expect(r.playbook).toEqual(p)
    }
  })
  it('rejects invalid JSON without throwing', () => {
    expect(parsePlaybook('{').ok).toBe(false)
    expect(parsePlaybook('null').ok).toBe(false)
    expect(parsePlaybook('[]').ok).toBe(false)
  })
  it('rejects wrong schemaVersion', () => {
    expect(err({ ...base(), schemaVersion: 2 })).toMatch(/schemaVersion/)
  })
  it('rejects unknown kind and names it', () => {
    const p = base(); (p.nodes[0] as { kind: string }).kind = 'teleporter'
    expect(err(p)).toMatch(/teleporter/)
  })
  it('rejects dangling edges', () => {
    const p = base(); p.edges.push({ id: 'x', source: 'notify', target: 'ghost' })
    expect(err(p)).toMatch(/ghost/)
  })
  it('rejects bad branch', () => {
    const p = base(); (p.edges[0] as { branch?: string }).branch = 'evil'
    expect(err(p)).toMatch(/branch/)
  })
  it('rejects missing/invalid node fields, naming the node', () => {
    const p = base() as any; delete p.nodes[1].label
    expect(err(p)).toMatch(/headers/)
    const q = base() as any; q.nodes[2].durationMin = -1
    expect(err(q)).toMatch(/urls/)
    const r = base() as any; r.nodes[3].position.x = 'a'
    expect(err(r)).toMatch(/ai/)
    const s = base() as any; s.nodes[0].config.channel = { a: 1 }
    expect(err(s)).toMatch(/intake/)
    const t = base() as any; t.nodes[0].durationMin = null
    expect(err(t)).toMatch(/intake/)
  })
  it('rejects duplicate node ids', () => {
    const p = base(); p.nodes.push({ ...p.nodes[0] })
    expect(err(p)).toMatch(/duplicate/i)
  })
  it('drops unknown keys', () => {
    const p = base() as any; p.extra = 1; p.nodes[0].secretSauce = 'x'; p.edges[0].junk = true
    const r = parsePlaybook(JSON.stringify(p))
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.playbook).toEqual(base())
      expect('extra' in r.playbook).toBe(false)
    }
  })
  it('does not reject graph-shape problems', () => {
    const p = base(); p.edges.push({ id: 'x', source: 'notify', target: 'ai' })
    expect(parsePlaybook(JSON.stringify(p)).ok).toBe(true)
  })
  it('never emits key/token/secret keys', () => {
    const p = { ...base(), apiKey: 'sk-1' } as any
    p.nodes[0] = { ...p.nodes[0], token: 't' }
    const out = serializePlaybook(p)
    expect(out).not.toContain('sk-1')
    const keys: string[] = []
    JSON.parse(out, function (k, v) { keys.push(k); return v })
    expect(keys.filter((k) => /key|token|secret/i.test(k))).toEqual([])
    for (const def of Object.values(NODE_TYPES)) {
      expect(Object.keys(def.defaultConfig).filter((k) => /key|token|secret/i.test(k))).toEqual([])
    }
  })
  it('drops secret-looking config keys on serialize and parse (I7)', () => {
    const p = base() as any
    p.nodes[0].config.apiKey = 'sk-1'; p.nodes[0].config.authToken = 't'; p.nodes[0].config.clientSecret = 's'
    const out = serializePlaybook(p)
    expect(out).not.toMatch(/apiKey|authToken|clientSecret|sk-1/)
    const r = parsePlaybook(JSON.stringify(p))
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(Object.keys(r.playbook.nodes[0].config).filter((k) => /key|token|secret/i.test(k))).toEqual([])
      expect(r.playbook).toEqual(base())
    }
  })
  it('rejects prototype-polluting ids (M6)', () => {
    for (const bad of ['__proto__', 'constructor', 'prototype']) {
      const p = base(); p.nodes[0].id = bad
      expect(err(p)).toMatch(/reserved|not allowed/i)
      const q = base(); q.edges[0].id = bad
      expect(err(q)).toMatch(/reserved|not allowed/i)
    }
  })
  it('rejects duplicate edge ids (M6)', () => {
    const p = base(); p.edges.push({ ...p.edges[0] })
    expect(err(p)).toMatch(/duplicate edge/i)
  })
  it('rejects durations over one week (M6)', () => {
    const p = base(); p.nodes[0].durationMin = 10081
    expect(err(p)).toMatch(/durationMin/)
    const ok = base(); ok.nodes[0].durationMin = 10080
    expect(parsePlaybook(JSON.stringify(ok)).ok).toBe(true)
  })
})

describe('checkpoint 3: parsePlaybook hardening', () => {
  it('I4: rejects a fractional durationMin with a clear error', () => {
    const p = base()
    p.nodes[1].durationMin = 2.5
    expect(err(p)).toMatch(/headers.*durationMin.*whole number/i)
    p.nodes[1].durationMin = 3
    expect(parsePlaybook(JSON.stringify(p)).ok).toBe(true)
  })
  it('I5: de-duplicates attackTags, keeping the first order', () => {
    const p = base()
    p.nodes[1].attackTags = ['T1566.002', 'T1078', 'T1566.002', 'T1078']
    const r = parsePlaybook(JSON.stringify(p))
    expect(r.ok && r.playbook.nodes[1].attackTags).toEqual(['T1566.002', 'T1078'])
  })
})
