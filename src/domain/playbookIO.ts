import type { NodeKind, Playbook, PlaybookEdge, PlaybookNode, Verdict } from './types'
import { NODE_TYPES } from './nodeTypes'

const VERDICTS: readonly Verdict[] = ['malicious', 'suspicious', 'benign']
const SECRET_KEY = /key|token|secret/i
const RESERVED_IDS = ['__proto__', 'constructor', 'prototype']
const MAX_DURATION_MIN = 10080 // one week

const safeConfig = (config: PlaybookNode['config']): PlaybookNode['config'] =>
  Object.fromEntries(Object.entries(config).filter(([k]) => !SECRET_KEY.test(k)))

/** Allow-list serialisation: only known Playbook fields are ever written. */
export function serializePlaybook(p: Playbook): string {
  const out: Playbook = {
    schemaVersion: 1,
    id: p.id,
    name: p.name,
    nodes: p.nodes.map((n) => ({
      id: n.id, kind: n.kind, label: n.label,
      position: { x: n.position.x, y: n.position.y },
      durationMin: n.durationMin,
      attackTags: [...n.attackTags],
      config: safeConfig(n.config),
    })),
    edges: p.edges.map((e) => {
      const edge: PlaybookEdge = { id: e.id, source: e.source, target: e.target }
      if (e.branch !== undefined) edge.branch = e.branch
      return edge
    }),
  }
  return JSON.stringify(out, null, 2)
}

type Result = { ok: true; playbook: Playbook } | { ok: false; error: string }
class Bad extends Error {}
const bad = (m: string): never => { throw new Bad(m) }
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function parseNode(raw: unknown, i: number): PlaybookNode {
  if (!isObj(raw)) return bad(`Node #${i + 1} is not an object`)
  const id = raw.id
  if (typeof id !== 'string' || id === '') return bad(`Node #${i + 1} has no valid id`)
  if (RESERVED_IDS.includes(id)) return bad(`Node id "${id}" is reserved and not allowed`)
  const kind = raw.kind
  if (typeof kind !== 'string' || !Object.prototype.hasOwnProperty.call(NODE_TYPES, kind)) {
    return bad(`Node "${id}" has unknown kind "${String(kind)}"`)
  }
  if (typeof raw.label !== 'string') return bad(`Node "${id}" is missing a label`)
  const pos = raw.position
  if (!isObj(pos) || !isNum(pos.x) || !isNum(pos.y)) return bad(`Node "${id}" has an invalid position`)
  const d = raw.durationMin
  if (!isNum(d) || d < 0 || d > MAX_DURATION_MIN) {
    return bad(`Node "${id}" has an invalid durationMin (must be a number from 0 to ${MAX_DURATION_MIN})`)
  }
  if (!Number.isInteger(d)) return bad(`Node "${id}" has a fractional durationMin ${d} (must be a whole number of minutes)`)
  const tags = raw.attackTags
  if (!Array.isArray(tags) || tags.some((t) => typeof t !== 'string')) {
    return bad(`Node "${id}" has invalid attackTags (must be a list of strings)`)
  }
  if (!isObj(raw.config)) return bad(`Node "${id}" is missing config`)
  const config: PlaybookNode['config'] = {}
  for (const [k, v] of Object.entries(raw.config)) {
    if (SECRET_KEY.test(k) || RESERVED_IDS.includes(k)) continue
    if (typeof v === 'number' ? !isNum(v) : typeof v !== 'string' && typeof v !== 'boolean') {
      return bad(`Node "${id}" config "${k}" must be a string, boolean or finite number`)
    }
    config[k] = v as string | boolean | number
  }
  return { id, kind: kind as NodeKind, label: raw.label, position: { x: pos.x, y: pos.y },
    // Duplicate technique tags are dropped (first occurrence kept), so each tag is shown once.
    durationMin: d, attackTags: [...new Set(tags as string[])], config }
}

function parseEdge(raw: unknown, i: number, ids: Set<string>): PlaybookEdge {
  if (!isObj(raw)) return bad(`Edge #${i + 1} is not an object`)
  const { id, source, target, branch } = raw
  if (typeof id !== 'string' || id === '') return bad(`Edge #${i + 1} has no valid id`)
  if (RESERVED_IDS.includes(id)) return bad(`Edge id "${id}" is reserved and not allowed`)
  if (typeof source !== 'string' || typeof target !== 'string') return bad(`Edge "${id}" needs string source and target`)
  for (const end of [source, target]) {
    if (!ids.has(end)) return bad(`Edge "${id}" references missing node "${end}"`)
  }
  const edge: PlaybookEdge = { id, source, target }
  if (branch !== undefined) {
    if (typeof branch !== 'string' || !VERDICTS.includes(branch as Verdict)) {
      return bad(`Edge "${id}" has invalid branch "${String(branch)}" (expected malicious, suspicious or benign)`)
    }
    edge.branch = branch as Verdict
  }
  return edge
}

/** Shape-only validation of untrusted input. Never throws. Graph-shape problems are left to validatePlaybook. */
export function parsePlaybook(text: string): Result {
  try {
    let raw: unknown
    try { raw = JSON.parse(text) } catch { return { ok: false, error: 'Not valid JSON' } }
    if (!isObj(raw)) return { ok: false, error: 'Playbook must be a JSON object' }
    if (raw.schemaVersion !== 1) return { ok: false, error: `Unsupported schemaVersion ${JSON.stringify(raw.schemaVersion)} (expected 1)` }
    if (typeof raw.id !== 'string' || typeof raw.name !== 'string') return { ok: false, error: 'Playbook needs a string id and name' }
    if (!Array.isArray(raw.nodes) || !Array.isArray(raw.edges)) return { ok: false, error: 'Playbook needs nodes and edges lists' }
    const nodes = raw.nodes.map(parseNode)
    const ids = new Set<string>()
    for (const n of nodes) {
      if (ids.has(n.id)) return { ok: false, error: `Duplicate node id "${n.id}"` }
      ids.add(n.id)
    }
    const edges = raw.edges.map((e, i) => parseEdge(e, i, ids))
    const edgeIds = new Set<string>()
    for (const e of edges) {
      if (edgeIds.has(e.id)) return { ok: false, error: `Duplicate edge id "${e.id}"` }
      edgeIds.add(e.id)
    }
    return { ok: true, playbook: { schemaVersion: 1, id: raw.id, name: raw.name, nodes, edges } }
  } catch (e) {
    return { ok: false, error: e instanceof Bad ? e.message : 'Could not read playbook' }
  }
}
