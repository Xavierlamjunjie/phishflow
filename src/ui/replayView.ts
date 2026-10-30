// What the canvas draws for a replay, derived from the engine result and gated by the case clock. Shared by the
// editor canvas (flowGraph) and the ?layout preview, so both render one set of rules: node looks, the summary
// line, the revealed values, and the edge looks (active edge with the token, traversed, taken branch, not taken).
import type { ReplayResult } from '@/domain/replay'
import type { GraphIssue } from '@/domain/graph'
import type { Playbook, PlaybookEdge, PlaybookNode, TriageResult } from '@/domain/types'
import type { EdgeLook } from '@/ui/FlowEdge'
import { isResolved, type NodeLook, type NodeViewData } from '@/ui/PlaybookNodeView'
import type { ReplayFacts } from '@/ui/replayFacts'
import { cap, nodeSummary } from '@/ui/vocab'

/** The node's summary line for a look: what it checks, or once finished, what it found or decided. */
export function summaryFor(playbook: Playbook, result: ReplayResult, ai: TriageResult | null, n: PlaybookNode, look: NodeLook): string {
  const via = n.kind === 'decision'
    ? result.path.find((p) => p.nodeId !== n.id && playbook.edges.find((e) => e.id === p.viaEdgeId)?.source === n.id)
    : undefined
  return nodeSummary(n, {
    result: result.nodeResults[n.id], done: isResolved(look) || look === 'pending', ai,
    routedTo: via ? playbook.nodes.find((x) => x.id === via.nodeId)?.label : undefined,
  })
}

export type NodeReplayView = Pick<NodeViewData, 'look' | 'summary' | 'aiScore' | 'verdict' | 'until' | 'resultAt'>

/** Everything a node shows at the facts' clock (reveal rule: nothing ahead of the clock). */
export function nodeReplayView(playbook: Playbook, F: ReplayFacts, ai: TriageResult | null, n: PlaybookNode): NodeReplayView {
  const R = F.result
  const look = F.nodeLook(n.id)
  const r = R.nodeResults[n.id]
  const done = isResolved(look)
  return {
    look, summary: summaryFor(playbook, R, ai, n, look),
    aiScore: n.kind === 'aiTriage' && done && ai ? `${ai.label} ${ai.score.toFixed(2)}` : undefined,
    verdict: n.kind === 'humanVerdict' && done && r.verdict ? cap(r.verdict) : undefined,
    until: look === 'running' ? r.endMin! : undefined,
    // Case time of the result: when it became known, never backdated to the control time.
    resultAt: done && look !== 'not-reached' && r.endMin !== null ? Math.max(r.endMin, F.decider(n.id).at) : null,
  }
}

/**
 * Edge looks at the facts' clock. The edge into the running node is active (bone, with the token); a travelled
 * edge is traversed, or taken when it is a Decision branch (it stays bone: the record of the route); an edge off
 * the path is not taken once its source has finished.
 */
export function edgeLooker(F: ReplayFacts): (e: PlaybookEdge) => EdgeLook {
  const onPath = new Map(F.result.path.filter((s) => s.viaEdgeId).map((s) => [s.viaEdgeId!, s.nodeId]))
  return (e) => {
    const target = onPath.get(e.id)
    if (target) {
      const l = F.nodeLook(target)
      if (l === 'running') return 'active'
      if (l === 'waiting') return 'idle'
      return e.branch ? 'taken' : 'traversed'
    }
    const src = F.nodeLook(e.source)
    return src === 'running' || src === 'waiting' ? 'idle' : 'not-taken'
  }
}

/** Quiet edges first, so the travelled path draws on top. */
export const EDGE_RANK: Record<EdgeLook, number> = { 'not-taken': 0, idle: 1, traversed: 2, taken: 3, active: 4 }

/* ---------- graph issues in the user's words (step labels, never ids) ---------- */

export function issueText(issue: GraphIssue, playbook: Playbook): string {
  const label = (id: string) => playbook.nodes.find((n) => n.id === id)?.label ?? 'a deleted step'
  const list = (ids: string[]) => ids.map(label).join(', ')
  switch (issue.code) {
    case 'no-entry': return 'No entry step: every step has an incoming connection.'
    case 'multiple-entries': return `More than one entry step: ${list(issue.nodeIds)}. Connect them into one flow.`
    case 'cycle': {
      const ids = issue.nodeIds
      return `Cycle: ${[...ids, ids[0]].map(label).join(' → ')}. A playbook must not loop back.`
    }
    case 'unreachable': return `Not reachable from the entry step: ${list(issue.nodeIds)}.`
    case 'dangling-edge': return issue.nodeIds.length
      ? `A connection from ${list(issue.nodeIds)} points at a step that no longer exists.`
      : 'A connection points at a step that no longer exists.'
  }
}
