// The outcome banner (DESIGN.md, settled): at completion the attack strip's last cell widens into the banner.
// There is no canvas overlay, so it never covers a node. Shared by the editor and the ?layout preview.
import { ShieldCheck, ShieldX } from 'lucide-react'
import { CONTROL_LABEL, type ReplayResult } from '@/domain/replay'
import type { ControlId, Playbook } from '@/domain/types'
import { STEP_EVENT, stepShort, type ReplayFacts } from '@/ui/replayFacts'
import { STATUS, t } from '@/ui/vocab'

/** Controls that stopped the chain and when the first of them went live (engine output). */
export function stopFacts(R: ReplayResult, F: Pick<ReplayFacts, 'stopEvent' | 'stepById'>) {
  const stopEvent = F.stopEvent
  if (!stopEvent) return null
  const step = F.stepById(stopEvent.stepId!)
  const live = (k: ControlId) => {
    const times = Object.values(R.nodeResults).filter((r) => r.controls.includes(k) && r.endMin !== null).map((r) => r.endMin!)
    return times.length ? Math.min(...times) : null
  }
  const hit = step.preventedBy.filter((k) => (live(k) ?? Infinity) <= stopEvent.tMin)
  if (hit.length === 0) return null
  const at = Math.min(...hit.map((k) => live(k)!))
  return { step, stopEvent, hit, at, lead: stopEvent.tMin - at }
}

/** Breach: the first defence step that missed the attack, or was too late for it. */
function firstFailure(R: ReplayResult, F: Pick<ReplayFacts, 'stepById'>, playbook: Playbook | undefined) {
  const last = R.events.filter((e) => e.side === 'attack' && e.status === 'happened').at(-1)
  if (!playbook || !last) return null
  const failed = R.path
    .map((p) => ({ n: playbook.nodes.find((x) => x.id === p.nodeId), r: R.nodeResults[p.nodeId] }))
    .find(({ n, r }) => n && (r.status === 'missed' || r.status === 'too-late') && r.endMin !== null)
  return failed ? { reached: stepShort(F.stepById(last.stepId!)), reachedAt: last.tMin, label: failed.n!.label, word: STATUS[failed.r.status].label.toLowerCase(), at: failed.r.endMin! } : null
}

export function OutcomeBanner({ result: R, facts: F, playbook }: {
  result: ReplayResult
  facts: Pick<ReplayFacts, 'stopEvent' | 'stepById'>
  /** Names the step that failed on a breach (second line). Omitted: the engine reason alone. */
  playbook?: Playbook
}) {
  const stopped = R.outcome.kind === 'stopped'
  const f = stopped ? stopFacts(R, F) : null
  const fail = stopped ? null : firstFailure(R, F, playbook)
  const css = stopped ? 'caught' : 'missed'
  const I = stopped ? ShieldCheck : ShieldX
  return (
    <div data-measure="outcome-banner" data-testid="outcome-banner" role="status"
      className="flex w-[var(--pf-strip-outcome-w)] shrink-0 items-center gap-2.5 px-3"
      style={{ background: `var(--pf-status-${css}-wash)`, boxShadow: `inset 0 -2px 0 var(--pf-status-${css}-line)` }} title={R.outcome.reason}>
      <I size={24} strokeWidth={2} style={{ color: `var(--pf-status-${css})` }} aria-hidden />
      <span className="text-2xl font-bold uppercase tracking-[0.02em] [font-stretch:var(--pf-stretch-wide)]" style={{ color: `var(--pf-status-${css})` }}>
        {stopped ? 'Stopped' : 'Breach'}
      </span>
      <span className="ml-1 flex min-w-0 flex-col text-xs leading-4 whitespace-nowrap">
        {stopped && f ? (
          <>
            <span className="text-ink">{STEP_EVENT[f.step.id] ?? f.step.label} blocked <span className="font-mono">{t(f.stopEvent.tMin)}</span></span>
            <span className="text-ink-2">{f.hit.map((k) => CONTROL_LABEL[k]).join(' + ')} <span className="font-mono">{t(f.at)}</span></span>
          </>
        ) : fail ? (
          <>
            <span className="truncate text-ink">{fail.reached} <span className="font-mono">{t(fail.reachedAt)}</span></span>
            <span className="truncate text-ink-2">{fail.label} {fail.word} <span className="font-mono">{t(fail.at)}</span></span>
          </>
        ) : <span className="truncate text-ink">{R.outcome.reason}</span>}
      </span>
    </div>
  )
}
