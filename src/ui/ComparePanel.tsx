// Compare mode: both shipped playbooks raced on the current case and scenario with the same resolved AI triage
// (used only by a playbook that has an AI triage step, and each entry says whether its run used it), side by side in the inspector's column (so it never covers a node). "Open on canvas" replaces the playbook as
// one undoable edit.
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ArrowRight, ShieldCheck, ShieldX, X } from 'lucide-react'
import { Button } from '@/ui/components/ui/button'
import { simulate, type ReplayResult } from '@/domain/replay'
import type { CaseFile, Playbook, TriageResult } from '@/domain/types'
import actualJson from '@/playbooks/actual-2016.json'
import improvedJson from '@/playbooks/improved-credential-phish.json'
import { sameGraph, useAppStore } from '@/state/store'
import { stepShort } from '@/ui/replayFacts'
import { STATUS, bandLabel, providerName, scenarioShort, t } from '@/ui/vocab'
import type { NodeStatus } from '@/domain/types'

/** The shipped playbooks, in demo order: the 2016 workflow, then the improved one. */
export const SHIPPED: Playbook[] = [actualJson as unknown as Playbook, improvedJson as unknown as Playbook]

export interface CompareEntry { playbook: Playbook; result: ReplayResult | null }

/** Race every shipped playbook on one case, scenario and AI result (pure; the panel's data). */
export function compareShipped(caseFile: CaseFile, scenarioId: string, ai: TriageResult): CompareEntry[] {
  return SHIPPED.map((p) => {
    const out = simulate(p, caseFile, scenarioId, ai)
    return { playbook: p, result: out.ok ? out : null }
  })
}

/** Whether the AI took part in a run: the playbook has no AI triage step, has one the replay never reached, or ran it. */
export type AiUse = 'absent' | 'not-reached' | 'ran'
export function aiUse({ playbook, result }: CompareEntry): AiUse {
  const ids = playbook.nodes.filter((n) => n.kind === 'aiTriage').map((n) => n.id)
  if (ids.length === 0) return 'absent'
  return ids.some((id) => result && result.nodeResults[id]?.status !== 'not-reached') ? 'ran' : 'not-reached'
}

/** The attack step a run stopped at, or the last one that happened on a breach, with its case time. */
function decidingStep(caseFile: CaseFile, r: ReplayResult) {
  const attack = r.events.filter((e) => e.side === 'attack')
  const ev = r.outcome.stoppedAtStepId
    ? attack.find((e) => e.stepId === r.outcome.stoppedAtStepId)
    : attack.filter((e) => e.status === 'happened').at(-1)
  const step = ev && caseFile.attackChain.find((s) => s.id === ev.stepId)
  return step && ev ? { step, at: ev.tMin } : null
}

/** Engine prose with its case times set in mono (Data-Wears-Mono). */
function MonoTimes({ text }: { text: string }) {
  return <>{text.split(/(T\+\d+)/).map((part, i) => (i % 2 ? <span key={i} className="font-mono">{part}</span> : part))}</>
}

const COUNTED: NodeStatus[] = ['caught', 'too-late', 'missed', 'not-reached']

function Entry({ caseFile, entry, ai, onCanvas, onOpen }: { caseFile: CaseFile; entry: CompareEntry; ai: TriageResult; onCanvas: boolean; onOpen: () => void }) {
  const { playbook, result: r } = entry
  if (!r) return null
  const stopped = r.outcome.kind === 'stopped'
  const css = stopped ? 'caught' : 'missed'
  const I = stopped ? ShieldCheck : ShieldX
  const d = decidingStep(caseFile, r)
  const use = aiUse(entry)
  const counts = COUNTED.map((st) => ({ st, n: Object.values(r.nodeResults).filter((x) => x.status === st).length })).filter((c) => c.n > 0)
  return (
    <section data-testid="compare-entry" aria-label={playbook.name} className="flex flex-col gap-2 border-b border-line px-4 py-3">
      <div className="flex items-baseline gap-2">
        <h3 className="min-w-0 truncate text-md font-semibold text-ink" title={playbook.name}>{playbook.name}</h3>
        <span className="ml-auto shrink-0 font-mono text-2xs text-ink-3">{playbook.nodes.length} steps</span>
      </div>
      <div data-testid="compare-outcome" className="flex h-12 items-center gap-2.5 rounded-[var(--pf-radius-cell)] px-3"
        style={{ background: `var(--pf-status-${css}-wash)`, boxShadow: `inset 0 -2px 0 var(--pf-status-${css}-line)` }}>
        <I size={24} strokeWidth={2} style={{ color: `var(--pf-status-${css})` }} aria-hidden />
        <span className="text-2xl font-bold uppercase tracking-[0.02em] [font-stretch:var(--pf-stretch-wide)]" style={{ color: `var(--pf-status-${css})` }}>
          {stopped ? 'Stopped' : 'Breach'}
        </span>
      </div>
      <p className="text-xs text-ink"><MonoTimes text={r.outcome.reason} /></p>
      {d && (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
          <dt className={`${bandLabel} pt-px text-ink-3`}>{stopped ? 'Stopped at' : 'Reached'}</dt>
          <dd className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
            <span className="text-ink" title={d.step.label}>{stepShort(d.step)}</span>
            <span className="font-mono text-2xs whitespace-nowrap text-ink-2">{d.step.attackId} · {t(d.at)}</span>
          </dd>
          <dt className={`${bandLabel} pt-px text-ink-3`}>AI</dt>
          <dd data-testid="compare-ai" data-ai-use={use} className={use === 'ran' ? 'text-ink-2' : 'text-ink-3'}>
            {use === 'absent' ? 'Not in this playbook'
              : use === 'not-reached' ? 'Not reached in this run'
              : <>{providerName(ai)}{ai.model ? <> · <span className="font-mono text-2xs">{ai.model}</span></> : null} · <span className="font-mono text-2xs">{ai.label} {ai.score.toFixed(2)}</span></>}
          </dd>
          <dt className={`${bandLabel} pt-px text-ink-3`}>Steps</dt>
          <dd className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
            {counts.map(({ st, n }) => {
              const S = STATUS[st]
              return (
                <span key={st} className="inline-flex items-center gap-1" style={{ color: `var(--pf-status-${S.css})` }}>
                  <S.icon size={12} strokeWidth={2} aria-hidden /><span className="font-mono text-2xs">{n}</span><span className={bandLabel}>{S.label}</span>
                </span>
              )
            })}
          </dd>
        </dl>
      )}
      <div className="flex items-center gap-2 pt-0.5">
        <Button size="sm" variant="secondary" onClick={onOpen} disabled={onCanvas} aria-label={`Open ${playbook.name} on canvas`}>
          <ArrowRight />Open on canvas
        </Button>
        {onCanvas && <span className="text-xs text-ink-3">On the canvas now</span>}
      </div>
    </section>
  )
}

export function ComparePanel() {
  const caseFile = useAppStore((s) => s.caseFile)
  const scenarioId = useAppStore((s) => s.scenarioId)
  const aiMode = useAppStore((s) => s.aiMode)
  const replayAi = useAppStore((s) => s.replay.ai)
  const current = useAppStore((s) => s.playbook)
  const { toggleCompare, setPlaybook } = useAppStore.getState()

  // One AI result for both playbooks: the replay's when there is one, otherwise resolved once here.
  const [own, setOwn] = useState<{ key: string; triage: TriageResult } | null>(null)
  const key = `${caseFile.id}|${aiMode}`
  useEffect(() => {
    if (replayAi || own?.key === key) return
    let live = true
    // Through the store, so a live answer lands in the R28 cache and the next Replay reuses it.
    void useAppStore.getState().resolveAi().then((r) => { if (live) setOwn({ key, triage: r.triage }) })
    return () => { live = false }
  }, [replayAi, own, key, caseFile, aiMode])
  const ai = replayAi?.triage ?? (own?.key === key ? own.triage : null)

  const entries = useMemo(() => (ai ? compareShipped(caseFile, scenarioId, ai) : null), [ai, caseFile, scenarioId])
  const scenario = caseFile.scenarios.find((s) => s.id === scenarioId)

  const open = (p: Playbook) => {
    setPlaybook(structuredClone(p))
    // M3: Undo from the toast only while this is still the latest change.
    const after = useAppStore.getState().playbook
    toast(`Opened ${p.name} on the canvas`, { action: { label: 'Undo', onClick: () => { useAppStore.getState().undoIf(after) } } })
  }

  return (
    <aside data-testid="compare-panel" aria-label="Compare playbooks" className="nokey flex w-[var(--pf-inspector-w)] shrink-0 flex-col overflow-hidden border-l border-line">
      <header className="flex shrink-0 flex-col gap-1 border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold text-ink">Compare playbooks</h2>
          <Button size="icon-sm" variant="ghost" className="ml-auto text-ink-2" aria-label="Close compare" title="Close compare" onClick={toggleCompare}><X /></Button>
        </div>
        <p className="text-xs text-ink-3">
          Same case and scenario for both: {scenario ? scenarioShort(scenario.id, scenario.label) : scenarioId}
          {ai && <> · AI {providerName(ai)}{ai.model ? <> · <span className="font-mono">{ai.model}</span></> : null}, only where a playbook runs AI triage</>}
        </p>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {entries
          ? entries.map((e) => (
              <Entry key={e.playbook.id} caseFile={caseFile} entry={e} ai={ai!} onCanvas={sameGraph(e.playbook, current) || e.playbook === current}
                onOpen={() => open(e.playbook)} />
            ))
          : <p className="px-4 py-3 text-xs text-ink-3">Resolving the AI triage…</p>}
      </div>
    </aside>
  )
}
