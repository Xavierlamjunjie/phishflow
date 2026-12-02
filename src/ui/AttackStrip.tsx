// The attack-chain strip (DESIGN.md signature move): a label cell, one cell per case attack step that fills with
// its outcome as the race runs, then the next-attack box or, at completion, the outcome banner (its widened last
// cell). Every look and time comes from clock-gated replay facts.
import type { ReactNode } from 'react'
import { Hourglass } from 'lucide-react'
import type { CaseFile } from '@/domain/types'
import { STEP_BLOCKED, mins, stepShort, stepWaitName, type RunState, type StripFacts } from '@/ui/replayFacts'
import { Glyph, STATUS, bandLabel, scenarioShort, t } from '@/ui/vocab'

/** Event name, scheduled time and countdown. Nothing else (the controls belong in the inspector). */
export function NextAttack({ facts, run, clock }: { facts: StripFacts; run: RunState; clock: number }) {
  const next = facts.nextStep()
  return (
    <div data-measure="next-attack" data-testid="next-attack" className="flex w-[var(--pf-strip-next-w)] shrink-0 flex-col justify-center gap-0.5 bg-shell px-3" style={{ boxShadow: 'inset 0 -2px 0 var(--pf-border-strong)' }}>
      <span className={`${bandLabel} text-ink-2`}>Next attack</span>
      {next && next.at === null ? (
        // R26: the click waits on a reply reaching the user (a warning or an all-clear), so it has no time and no
        // countdown yet. The verdict alone is not a reply: from a report button, only User notification replies.
        <span className="flex items-baseline gap-2 text-xs whitespace-nowrap">
          <span className="font-semibold text-ink">{stepWaitName(next.step)} · waiting for a reply</span>
        </span>
      ) : next ? (
        <span className="flex items-baseline gap-2 text-xs whitespace-nowrap">
          <span className="font-semibold text-ink">{stepShort(next.step)}</span>
          <span className="font-mono text-ink-2">{t(next.at)}</span>
          {run !== 'ready' && <span className="ml-auto font-mono text-signal">in {mins(next.at - Math.max(0, clock))}</span>}
        </span>
      ) : <span className="text-xs text-ink-2">No further attack steps</span>}
    </div>
  )
}

export function AttackStrip({ caseFile, scenarioId, facts, run, clock, outcome }: {
  caseFile: CaseFile
  scenarioId: string
  facts: StripFacts
  run: RunState
  clock: number
  /** The outcome banner, once the replay is complete; it replaces the next-attack box. */
  outcome?: ReactNode
}) {
  const scenario = caseFile.scenarios.find((s) => s.id === scenarioId)
  return (
    <div data-testid="attack-strip" className="flex h-[var(--pf-strip-h)] shrink-0 items-stretch gap-px border-b border-line bg-line">
      <div className="flex w-[var(--pf-strip-label-w)] shrink-0 flex-col justify-center bg-shell px-3">
        <span className={`${bandLabel} text-ink-2`}>Attack chain</span>
        <span className="text-xs text-ink-3">{scenario ? scenarioShort(scenario.id, scenario.label) : ''}</span>
      </div>
      {caseFile.attackChain.map((s) => {
        const look = facts.stepLook(s)
        const sched = look === 'scheduled'
        const css = sched ? null : STATUS[look].css
        const dim = look === 'not-reached' || sched
        const at = facts.stepTime(s.id)
        return (
          <div key={s.id} data-measure="strip-cell" data-step={s.id} data-look={look} className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-2.5"
            style={{ background: dim ? 'var(--pf-surface-shell)' : `var(--pf-status-${css}-wash)`, boxShadow: `inset 0 -2px 0 ${sched ? 'var(--pf-border-strong)' : `var(--pf-status-${css}-line)`}` }}>
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              {sched ? <Hourglass size={13} className="shrink-0 text-ink-3" aria-hidden /> : <Glyph status={look} />}
              <span className="font-mono text-2xs" style={{ color: sched ? 'var(--pf-text-tertiary)' : `var(--pf-status-${css})` }}>{s.attackId}</span>
              <span className="ml-auto font-mono text-2xs text-ink-2">{look === 'not-reached' || at === null ? '' : t(at)}</span>
            </div>
            <span data-measure="strip-label" title={s.label} className={`truncate text-xs font-semibold ${dim ? 'text-ink-3' : 'text-ink'}`}>
              {look === 'not-reached' ? 'Not reached' : look === 'caught' ? STEP_BLOCKED[s.id] ?? `${s.label}: prevented` : stepShort(s)}
            </span>
          </div>
        )
      })}
      {outcome ?? <NextAttack facts={facts} run={run} clock={clock} />}
    </div>
  )
}
