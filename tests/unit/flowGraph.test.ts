import { describe, expect, it } from 'vitest'
import improved from '../../src/playbooks/improved-credential-phish.json'
import { buildEditorGraph, freeSpot, graphBounds } from '../../src/ui/flowGraph'
import { NODE_H, NODE_W } from '../../src/ui/vocab'
import type { Playbook } from '../../src/domain/types'

const base = () => structuredClone(improved) as unknown as Playbook

describe('editor graph wiring', () => {
  const { nodes, edges } = buildEditorGraph({ playbook: base(), ai: null })
  const edge = (id: string) => edges.find((e) => e.id === id)!

  it('routes the shipped 3x3 layout (row edges, wraps, decision branches)', () => {
    expect(edge('e-intake-headers')).toMatchObject({ sourceHandle: 's', targetHandle: 't', data: { route: 'row' } })
    expect(edge('e-urls-ai')).toMatchObject({ sourceHandle: 'sb', targetHandle: 'tt', data: { route: 'wrap' } })
    expect(edge('e-decision-contain-malicious')).toMatchObject({ sourceHandle: 'malicious', targetHandle: 'tt', data: { route: 'wrap', label: 'Malicious', chip: 'branch' } })
    expect(edge('e-decision-contain-suspicious')).toMatchObject({ sourceHandle: 'suspicious', targetHandle: 'tb', data: { route: 'detour', label: 'Suspicious' } })
    expect(edge('e-decision-lessons-benign')).toMatchObject({ sourceHandle: 'benign', targetHandle: 'tt', data: { route: 'wrap', label: 'Benign' } })
    expect(edge('e-ai-verdict').data).toMatchObject({ label: 'Advisory input', chip: 'note' })
    expect(edges.every((e) => e.data!.look === 'idle')).toBe(true)
  })

  it('lines the top port up under the incoming bottom port (straight Benign drop)', () => {
    const lessonsTop = nodes.find((n) => n.id === 'lessons')!.data.ports.find((p) => p.id === 'tt')!
    expect(lessonsTop.style).toEqual({ left: 176 })
    const containTop = nodes.find((n) => n.id === 'contain')!.data.ports.find((p) => p.id === 'tt')!
    expect(containTop.style).toBeUndefined()
  })

  it('gives the Decision three visible branch ports and every node codes and the Ready look', () => {
    const d = nodes.find((n) => n.id === 'decision')!
    expect(d.data.ports.filter((p) => p.type === 'source' && p.visible).map((p) => p.id)).toEqual(['malicious', 'suspicious', 'benign'])
    expect(nodes.map((n) => n.data.code)).toEqual(['DA-01', 'DA-02', 'DA-03', 'DA-04', 'DA-05', 'DA-06', 'CER-01', 'CER-02', 'PI-01'])
    expect(nodes.every((n) => n.data.look === 'waiting')).toBe(true)
  })

  it('measures the drawn graph including the detour', () => {
    expect(graphBounds(base(), edges)).toEqual({ x: 0, y: 0, w: 640 + NODE_W + 12, h: 368 + NODE_H + 30 })
  })
})

describe('freeSpot', () => {
  const nodes = base().nodes
  const overlaps = (p: { x: number; y: number }) => nodes.some((n) =>
    Math.abs(n.position.x - p.x) < NODE_W + 16 && Math.abs(n.position.y - p.y) < NODE_H + 16)

  it('keeps a requested spot that is already clear', () => {
    expect(freeSpot(nodes, { x: 1200, y: 0 })).toEqual({ x: 1200, y: 0 })
  })
  it('moves off an occupied spot to the nearest clear grid spot', () => {
    const p = freeSpot(nodes, { x: 330, y: 190 })
    expect(overlaps(p)).toBe(false)
    expect(p.x % 16).toBe(0)
    expect(p.y % 16).toBe(0)
  })
})
