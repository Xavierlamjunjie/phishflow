// Top bar (DESIGN.md: one row, reserved widths). The frame, the identity group, the replay centre group (controls,
// case clock, state chip) and the AI provenance pill are shared with the ?layout preview, which renders them
// without handlers. The File menu (Save, Load, Export SOP) is Task 13.
import { useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Columns2, Pause, Play, RotateCcw, StepForward } from 'lucide-react'
import { Button } from '@/ui/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/components/ui/select'
import { Switch } from '@/ui/components/ui/switch'
import type { TriageResult } from '@/domain/types'
import { runStateOf, useAppStore, type Speed } from '@/state/store'
import type { RunState } from '@/ui/replayFacts'
import { bandLabel, cap, providerName, scenarioShort, t3 } from '@/ui/vocab'
import { useShownAi } from '@/ui/useReplay'

export function TopBarFrame({ left, centre, right }: { left: ReactNode; centre?: ReactNode; right?: ReactNode }) {
  return (
    <header className="grid h-[var(--pf-topbar-h)] shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 border-b border-line px-3">
      <div className="flex min-w-0 items-center gap-3">{left}</div>
      <div className="flex items-center gap-1.5">{centre}</div>
      <div className="flex min-w-0 items-center justify-end gap-1">{right}</div>
    </header>
  )
}

/** A select-shaped static chip (the preview's stand-in for real selects). */
export function FauxSelect({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex h-7 items-center justify-between gap-1 rounded-[var(--pf-radius-control)] border border-line-strong bg-raised px-2 text-xs text-ink ${className}`}>
      {children}<ChevronDown size={13} className="shrink-0 text-ink-3" aria-hidden />
    </span>
  )
}

/** Inline-editable playbook name: commits on Enter or blur, Escape reverts. */
function PlaybookNameInput({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const cancelled = useRef(false)
  const commit = () => {
    if (!cancelled.current && draft !== null && draft.trim() && draft.trim() !== name) onRename(draft.trim())
    cancelled.current = false
    setDraft(null)
  }
  return (
    <input data-measure="playbook-name" aria-label="Playbook name" title={name} spellCheck={false} maxLength={120}
      value={draft ?? name}
      onFocus={() => setDraft(name)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') { cancelled.current = true; e.currentTarget.blur() }
      }}
      className="mt-0.5 h-[18px] w-full min-w-0 truncate rounded-[var(--pf-radius-cell)] bg-transparent p-0 text-sm font-semibold text-ink outline-offset-1 hover:bg-hover focus:bg-raised" />
  )
}

/** Left group: identity · case over the playbook name · scenario selector. */
export function TopBarIdentity({ caseTitle, name, onRename, scenario }: {
  caseTitle: string; name: string; onRename?: (name: string) => void; scenario: ReactNode
}) {
  return (
    <>
      <span className="shrink-0 text-lg font-bold tracking-[-0.01em] [font-stretch:var(--pf-stretch-condensed)]">PhishFlow</span>
      <span className="h-5 w-px shrink-0 bg-line" />
      <span className="flex min-w-0 flex-1 flex-col leading-none" title={onRename ? undefined : `${caseTitle} · ${name}`}>
        <span className="text-2xs text-ink-3">Case · {caseTitle}</span>
        {onRename
          ? <PlaybookNameInput name={name} onRename={onRename} />
          : <span data-measure="playbook-name" className="mt-0.5 truncate text-sm font-semibold text-ink">{name}</span>}
      </span>
      {scenario}
    </>
  )
}

function ScenarioSelect() {
  const scenarios = useAppStore((s) => s.caseFile.scenarios)
  const scenarioId = useAppStore((s) => s.scenarioId)
  const setScenario = useAppStore((s) => s.setScenario)
  const current = scenarios.find((s) => s.id === scenarioId) ?? scenarios[0]
  return (
    <Select value={current.id} onValueChange={setScenario}>
      <SelectTrigger size="sm" aria-label="Scenario" title={current.label}
        className="h-7 w-[var(--pf-scenario-w)] shrink-0 gap-1 rounded-[var(--pf-radius-control)] border-line-strong bg-raised px-2 text-xs text-ink dark:bg-raised dark:hover:bg-hover [&>svg]:!size-[13px] [&>svg]:text-ink-3">
        <SelectValue><span className="truncate">{scenarioShort(current.id, current.label)}</span></SelectValue>
      </SelectTrigger>
      <SelectContent position="popper" align="start" className="rounded-[var(--pf-radius-panel)] shadow-[var(--pf-shadow-overlay)]">
        {scenarios.map((s) => (
          <SelectItem key={s.id} value={s.id} className="text-xs">
            <span className="flex flex-col">
              <span className="font-semibold text-ink">{scenarioShort(s.id, s.label)}</span>
              <span className="text-ink-3">{cap(s.label.replace(/^[^:]*:\s*/, ''))}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/* ---------- centre group: replay controls · case clock · state chip ---------- */

export function StateChip({ run }: { run: RunState }) {
  const S = {
    ready: { label: 'Ready', cls: 'border-line-strong text-ink-2', dot: 'bg-ink-3' },
    running: { label: 'Running', cls: 'border-running text-running', dot: 'bg-running' },
    paused: { label: 'Paused', cls: 'border-line-strong text-ink', dot: 'bg-ink' },
    complete: { label: 'Complete', cls: 'border-line-strong text-ink', dot: 'bg-ink' },
  }[run]
  return (
    <span data-measure="state-chip" data-testid="state-chip" className={`inline-flex h-6 w-[var(--pf-state-chip-w)] shrink-0 items-center justify-center gap-1.5 rounded-[var(--pf-radius-control)] border ${bandLabel} ${S.cls}`}>
      <span className={`size-1.5 rounded-[1px] ${S.dot}`} />{S.label}
    </span>
  )
}

const SPEEDS: Speed[] = [1, 2, 4]

function SpeedSelect({ speed, onSpeed }: { speed: Speed; onSpeed: (s: Speed) => void }) {
  return (
    <Select value={String(speed)} onValueChange={(v) => onSpeed(Number(v) as Speed)}>
      <SelectTrigger size="sm" aria-label="Replay speed" title="Replay speed"
        className="h-7 w-[56px] shrink-0 gap-1 rounded-[var(--pf-radius-control)] border-line-strong bg-raised px-2 text-xs text-ink dark:bg-raised dark:hover:bg-hover [&>svg]:!size-[13px] [&>svg]:text-ink-3">
        <SelectValue><span className="font-mono">{`${speed}×`}</span></SelectValue>
      </SelectTrigger>
      <SelectContent position="popper" align="start" className="min-w-[72px] rounded-[var(--pf-radius-panel)] shadow-[var(--pf-shadow-overlay)]">
        {SPEEDS.map((v) => <SelectItem key={v} value={String(v)} className="font-mono text-xs">{`${v}×`}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

export interface ReplayControlsProps {
  run: RunState
  /** Case clock in minutes (-1 = Ready, shown as T+000). */
  clock: number
  speed: Speed
  /** Editor handlers. Omitted: the preview's static picture (speed as a faux select). */
  onPrimary?: () => void
  onStep?: () => void
  onReset?: () => void
  onSpeed?: (s: Speed) => void
  /** The AI triage is resolving: Replay and Step wait for it. */
  busy?: boolean
}

export function ReplayControls({ run, clock, speed, onPrimary, onStep, onReset, onSpeed, busy }: ReplayControlsProps) {
  const live = onPrimary !== undefined
  const label = run === 'running' ? 'Pause' : run === 'paused' ? 'Resume' : 'Replay'
  const Icon = run === 'running' ? Pause : run === 'complete' ? RotateCcw : Play
  return (
    <>
      <Button size="sm" className="w-[var(--pf-replay-btn-w)]" onClick={onPrimary} disabled={busy}
        {...(live ? { 'data-testid': 'replay-primary' } : {})}><Icon />{label}</Button>
      <Button size="sm" variant="secondary" onClick={onStep} disabled={live && (busy || run === 'complete')}
        {...(live ? { title: 'Step to the next event' } : {})}><StepForward />Step</Button>
      <Button size="sm" variant="ghost" onClick={onReset} disabled={live && run === 'ready'}
        {...(live ? { title: 'Back to the start' } : {})}><RotateCcw />Reset</Button>
      {onSpeed ? <SpeedSelect speed={speed} onSpeed={onSpeed} /> : <FauxSelect className="w-[56px]"><span className="font-mono">{`${speed}×`}</span></FauxSelect>}
      <span data-measure="clock" data-testid="case-clock" className="w-[var(--pf-clock-w)] shrink-0 text-center font-mono text-lg font-medium text-signal">{t3(clock)}</span>
      <StateChip run={run} />
    </>
  )
}

/* ---------- right group: AI provenance ---------- */

/** Status dot + "AI · Cached · claude-opus-5-5". A cached or degraded source uses the neutral dot, never amber. */
export function AiPill({ ai, live, detail }: { ai: TriageResult | null; live?: boolean; detail?: string }) {
  const provider = ai ? providerName(ai) : 'Claude Code'
  const pill = ai ? `AI · ${provider}${ai.model ? ` · ${ai.model}` : ''}` : 'AI · Claude Code · live'
  const title = ai
    ? `AI triage source: ${provider}${ai.model ? ` (${ai.model})` : ''}. Advisory only; a person decides.`
    : 'AI triage source: Claude Code through the local bridge, asked when the replay runs. Advisory only; a person decides.'
  return (
    <span title={detail ? `${title} ${detail}.` : title}
      className="flex h-7 max-w-[var(--pf-ai-pill-max-w)] min-w-0 items-center gap-1.5 rounded-[var(--pf-radius-control)] border border-line px-2 text-xs text-ink-2">
      <span className={`size-1.5 shrink-0 rounded-full ${live && ai?.provider === 'claude-code' ? 'bg-ink' : 'bg-neutral'}`} />
      <span data-measure="ai-pill" data-testid={live === undefined ? undefined : 'ai-pill'} className="truncate">{pill}</span>
    </span>
  )
}

/* ---------- the editor's top bar ---------- */

function EditorReplayControls() {
  const output = useAppStore((s) => s.replay.output)
  const playing = useAppStore((s) => s.replay.playing)
  const speed = useAppStore((s) => s.replay.speed)
  const resolving = useAppStore((s) => s.replay.resolving)
  // Re-render once per case minute, not once per animation frame.
  const clock = useAppStore((s) => Math.floor(s.replay.clockMin))
  const run = runStateOf({ output, playing, clockMin: clock })
  const { runReplay, play, pause, step, reset, setSpeed } = useAppStore.getState()
  const ok = output?.ok === true
  const onPrimary = () => {
    if (run === 'running') pause()
    else if (run === 'paused') play()
    else void runReplay()
  }
  // Step before any replay prepares one, paused at the first event.
  const onStep = () => (ok ? step() : void runReplay({ play: false }))
  return (
    <ReplayControls run={run} clock={ok ? clock : -1} speed={speed} busy={resolving}
      onPrimary={onPrimary} onStep={onStep} onReset={reset} onSpeed={setSpeed} />
  )
}

function EditorRight() {
  const aiMode = useAppStore((s) => s.aiMode)
  const resolved = useAppStore((s) => s.replay.ai)
  const ai = useShownAi()
  const compareOpen = useAppStore((s) => s.compareOpen)
  const { setAiMode, toggleCompare } = useAppStore.getState()
  return (
    <>
      <label className="flex shrink-0 cursor-pointer items-center gap-1.5 px-1 text-xs text-ink-2"
        title="Ask Claude Code through the local bridge when the replay runs. Falls back to the cached result, then the heuristic.">
        <Switch size="sm" checked={aiMode === 'live'} onCheckedChange={(v) => setAiMode(v ? 'live' : 'offline')} aria-label="Live AI" />
        Live AI
      </label>
      <AiPill ai={ai} live={aiMode === 'live'} detail={resolved?.reason} />
      <Button size="sm" variant="ghost" className="text-ink-2 aria-pressed:bg-hover aria-pressed:text-ink" aria-pressed={compareOpen} onClick={toggleCompare}>
        <Columns2 />Compare
      </Button>
    </>
  )
}

export function TopBar() {
  const caseTitle = useAppStore((s) => s.caseFile.title)
  const name = useAppStore((s) => s.playbook.name)
  const renamePlaybook = useAppStore((s) => s.renamePlaybook)
  return (
    <TopBarFrame
      left={<TopBarIdentity caseTitle={caseTitle} name={name} onRename={renamePlaybook} scenario={<ScenarioSelect />} />}
      centre={<EditorReplayControls />}
      right={<EditorRight />}
    />
  )
}
