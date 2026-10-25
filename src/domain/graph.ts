import type { Playbook } from './types'

export interface GraphIssue {
  code: 'no-entry' | 'multiple-entries' | 'cycle' | 'unreachable' | 'dangling-edge'
  message: string
  nodeIds: string[]
}

/** Entry candidates: nodes with no incoming edge. Fully isolated nodes only count when nothing is connected. */
function entryCandidates(p: Playbook): string[] {
  const hasIn = new Set(p.edges.map((e) => e.target))
  const hasOut = new Set(p.edges.map((e) => e.source))
  const roots = p.nodes.filter((n) => !hasIn.has(n.id)).map((n) => n.id)
  const connected = roots.filter((id) => hasOut.has(id))
  return connected.length > 0 ? connected : roots
}

export function findEntry(p: Playbook): string | null {
  const c = entryCandidates(p)
  return c.length === 1 ? c[0] : null
}

function reachableFrom(p: Playbook, start: string): Set<string> {
  const seen = new Set<string>([start])
  const stack = [start]
  while (stack.length) {
    const cur = stack.pop()!
    for (const e of p.edges) {
      if (e.source === cur && !seen.has(e.target)) { seen.add(e.target); stack.push(e.target) }
    }
  }
  return seen
}

function findCycle(p: Playbook, ids: Set<string>): string[] | null {
  const color = new Map<string, 1 | 2>()
  const stack: string[] = []
  const visit = (id: string): string[] | null => {
    color.set(id, 1)
    stack.push(id)
    for (const e of p.edges) {
      if (e.source !== id || !ids.has(e.target)) continue
      const c = color.get(e.target)
      if (c === 1) return stack.slice(stack.indexOf(e.target))
      if (c === undefined) { const r = visit(e.target); if (r) return r }
    }
    stack.pop()
    color.set(id, 2)
    return null
  }
  for (const id of ids) if (!color.has(id)) { const r = visit(id); if (r) return r }
  return null
}

export function validatePlaybook(p: Playbook): GraphIssue[] {
  const issues: GraphIssue[] = []
  const ids = new Set(p.nodes.map((n) => n.id))
  for (const e of p.edges) {
    if (!ids.has(e.source) || !ids.has(e.target)) {
      issues.push({ code: 'dangling-edge', message: `Edge ${e.id} points at a node that does not exist`,
        nodeIds: [e.source, e.target].filter((id) => ids.has(id)) })
    }
  }
  const cand = entryCandidates(p)
  if (cand.length === 0) {
    issues.push({ code: 'no-entry', message: 'No entry node: every node has an incoming edge', nodeIds: [] })
  } else if (cand.length > 1) {
    issues.push({ code: 'multiple-entries', message: `Multiple entry nodes: ${cand.join(', ')}`, nodeIds: cand })
  }
  const cycle = findCycle(p, ids)
  if (cycle) issues.push({ code: 'cycle', message: `Cycle through ${cycle.join(' -> ')}`, nodeIds: cycle })
  if (cand.length === 1) {
    const reach = reachableFrom(p, cand[0])
    const orphans = p.nodes.map((n) => n.id).filter((id) => !reach.has(id))
    if (orphans.length) {
      issues.push({ code: 'unreachable', message: `Not reachable from the entry node: ${orphans.join(', ')}`,
        nodeIds: orphans })
    }
  }
  return issues
}
