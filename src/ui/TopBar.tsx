// Top bar (DESIGN.md: one row, reserved widths). The frame, the identity group, the replay centre group (controls,
// case clock, state chip) and the AI provenance pill are shared with the ?layout preview, which renders them
// without handlers. The editor's right group adds the Live AI switch, the bridge status pill and the File menu.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { ChevronDown, Columns2, FileDown, FileText, FolderOpen, Loader, Pause, Play, RotateCcw, StepForward, X } from 'lucide-react'
import { Button } from '@/ui/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger,
} from '@/ui/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/ui/components/ui/tooltip'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/components/ui/select'
import { Switch } from '@/ui/components/ui/switch'
import type { TriageResult } from '@/domain/types'
import type { ResolvedTriage } from '@/ai/provider'
import { runStateOf, useAppStore, type BridgeStatus, type Speed } from '@/state/store'
import type { RunState } from '@/ui/replayFacts'
import { bandLabel, cap, providerName, scenarioShort, t3 } from '@/ui/vocab'
import { exportSopFile, loadPlaybookFile, savePlaybookFile } from '@/ui/fileActions'
import { refreshBridge } from '@/ui/useBridge'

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

/** The chip's states: the run state, or 'asking' while the live AI triage is being resolved (I2). */
export function StateChip({ run }: { run: RunState | 'asking' }) {
  const S = {
    asking: { label: 'Asking AI…', cls: 'border-running text-running', dot: 'bg-running' },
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
  /** The AI triage is resolving: Replay and Step wait for it ("Asking…", chip "Asking AI…"). */
  busy?: boolean
  /** While busy: stop waiting for the AI and run with the fallback. Takes the Step button's place. */
  onCancel?: () => void
}

export function ReplayControls({ run, clock, speed, onPrimary, onStep, onReset, onSpeed, busy, onCancel }: ReplayControlsProps) {
  const live = onPrimary !== undefined
  const label = busy ? 'Asking…' : run === 'running' ? 'Pause' : run === 'paused' ? 'Resume' : 'Replay'
  const Icon = busy ? Loader : run === 'running' ? Pause : run === 'complete' ? RotateCcw : Play
  return (
    <>
      <Button size="sm" className="w-[var(--pf-replay-btn-w)]" onClick={onPrimary} disabled={busy}
        {...(live ? { 'data-testid': 'replay-primary' } : {})}><Icon />{label}</Button>
      {/* The editor's Step and Cancel share one fixed width, so the swap never shifts the row. */}
      {busy && onCancel
        ? <Button size="sm" variant="secondary" className="w-[76px]" onClick={onCancel} data-testid="cancel-ai"
            title="Stop waiting for Claude Code and replay with the fallback"><X />Cancel</Button>
        : <Button size="sm" variant="secondary" className={live ? 'w-[76px]' : undefined} onClick={onStep} disabled={live && (busy || run === 'complete')}
            {...(live ? { title: 'Step to the next event' } : {})}><StepForward />Step</Button>}
      <Button size="sm" variant="ghost" onClick={onReset} disabled={live && run === 'ready'}
        {...(live ? { title: 'Back to the start' } : {})}><RotateCcw />Reset</Button>
      {onSpeed ? <SpeedSelect speed={speed} onSpeed={onSpeed} /> : <FauxSelect className="w-[56px]"><span className="font-mono">{`${speed}×`}</span></FauxSelect>}
      <span data-measure="clock" data-testid="case-clock" className="w-[var(--pf-clock-w)] shrink-0 text-center font-mono text-lg font-medium text-signal">{t3(clock)}</span>
      <StateChip run={busy ? 'asking' : run} />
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
  const { runReplay, play, pause, step, reset, setSpeed, cancelAi } = useAppStore.getState()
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
      onPrimary={onPrimary} onStep={onStep} onReset={reset} onSpeed={setSpeed} onCancel={cancelAi} />
  )
}

/* ---------- the editor's right group: Live AI · bridge status · Compare · File ---------- */

export interface BridgePillText { text: string; connected: boolean; uses: string }

/**
 * The status pill's words. Connected: "Claude Code connected". Down: "Bridge offline · cached" (or heuristic,
 * for a case with no cached result). `uses` says where the next replay's triage comes from.
 */
export function bridgePillText(bridge: BridgeStatus, live: boolean, hasCache: boolean, degraded = false): BridgePillText {
  const fb = hasCache ? 'cached' : 'heuristic'
  const offlineUse = hasCache ? 'the cached result' : 'the heuristic score'
  // I2: after a failed live request, Live AI uses the fallback until the bridge passes a check and it is re-toggled.
  if (live && degraded) {
    return { text: `Live AI degraded · ${fb}`, connected: false,
      uses: `${offlineUse} until a health check passes and Live AI is switched off and on` }
  }
  if (!bridge.checked) return { text: 'Checking bridge…', connected: false, uses: live ? 'Claude Code if the bridge answers' : offlineUse }
  if (bridge.up) return { text: 'Claude Code connected', connected: true, uses: live ? 'Claude Code, live' : `${offlineUse} (Live AI is off)` }
  const text = bridge.detail.startsWith('Bridge up') ? `Claude Code not found · ${fb}` : `Bridge offline · ${fb}`
  return { text, connected: false, uses: live ? `${offlineUse} (fallback)` : offlineUse }
}

/**
 * The bridge status pill (DESIGN.md: the AI provenance pill, max 208px, truncates). Connected: a filled ink dot;
 * offline or checking: a hollow neutral ring, so the state never rests on colour alone and never uses amber or
 * green (warm means outcome). The tooltip names the bridge state, what the replay uses and the last resolve reason.
 */
/**
 * M9: what the last AI result was, in the person's words: the live answer, or which fallback was used and why
 * ("Claude Code answered late, used cached"). Null before any result.
 */
export function aiResultText(r: ResolvedTriage | null): string | null {
  if (!r) return null
  const used = `used ${r.triage.provider === 'cached' ? 'cached' : 'the heuristic'}`
  switch (r.fallback) {
    case 'timeout': return `Claude Code answered late, ${used}`
    case 'error': return `The bridge failed, ${used}`
    case 'offline': return `Bridge offline at the last check, ${used}`
    case 'degraded': return `Live AI degraded after an earlier failure, ${used}`
    case 'cancelled': return `Cancelled while waiting, ${used}`
    default: return r.triage.provider === 'claude-code' ? `Claude Code answered${r.triage.model ? ` (${r.triage.model})` : ''}` : `${providerName(r.triage)} result`
  }
}

function BridgePill() {
  const bridge = useAppStore((s) => s.bridge)
  const live = useAppStore((s) => s.aiMode === 'live')
  const hasCache = useAppStore((s) => s.caseFile.cachedAi !== undefined)
  const reason = useAppStore((s) => s.lastAiReason)
  const last = useAppStore((s) => s.lastAi)
  const degraded = useAppStore((s) => s.aiDegraded !== null)
  const p = bridgePillText(bridge, live, hasCache, degraded)
  const summary = aiResultText(last)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} data-testid="ai-pill" aria-label={`AI status: ${p.text}`}
          className="flex h-7 max-w-[var(--pf-ai-pill-max-w)] min-w-0 shrink items-center gap-1.5 rounded-[var(--pf-radius-control)] border border-line px-2 text-xs text-ink-2">
          <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${p.connected ? 'bg-ink' : 'border border-neutral'}`} />
          <span data-measure="ai-pill" className="truncate">{p.text}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="end" data-testid="ai-pill-tooltip">
        <span className="flex flex-col gap-1">
          <span className="font-semibold text-ink">{bridge.checked ? bridge.detail : 'Checking the local bridge'}</span>
          <span>Replay uses {p.uses}.</span>
          <span>Last result: {summary ? `${summary}.` : 'none yet. Press Replay.'}</span>
          {reason && <span className="text-ink-3">{reason}</span>}
          <span className="text-ink-3">AI triage is advisory only; a person decides.</span>
        </span>
      </TooltipContent>
    </Tooltip>
  )
}

function LiveAiSwitch() {
  const aiMode = useAppStore((s) => s.aiMode)
  const bridge = useAppStore((s) => s.bridge)
  const hasCache = useAppStore((s) => s.caseFile.cachedAi !== undefined)
  const degraded = useAppStore((s) => s.aiDegraded !== null)
  const down = bridge.checked && !bridge.up
  const fb = hasCache ? 'the cached result' : 'the heuristic score'
  // The switch stays usable with the bridge down; it says it will fall back instead.
  const hint = degraded && aiMode === 'live'
    ? `A live request failed, so Live AI uses ${fb} for now. Once the bridge passes a health check, switch Live AI off and on to ask Claude Code again.`
    : down
      ? `The bridge is offline, so a Live AI replay falls back to ${fb}. Start the bridge to ask Claude Code.`
      : 'Ask Claude Code through the local bridge when the replay runs. Falls back to the cached result, then the heuristic.'
  const onChange = (v: boolean) => {
    useAppStore.getState().setAiMode(v ? 'live' : 'offline')
    if (!v) return
    void refreshBridge()
    if (down) toast('Bridge offline', { id: 'live-ai', description: `Live AI will fall back to ${fb} until Claude Code connects.` })
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <label className="flex shrink-0 cursor-pointer items-center gap-1.5 pr-1 pl-0.5 text-xs text-ink-2" data-testid="live-ai" data-fallback={down || undefined}>
          <Switch size="sm" checked={aiMode === 'live'} onCheckedChange={onChange} aria-label="Live AI" aria-description={hint} />
          Live AI
        </label>
      </TooltipTrigger>
      <TooltipContent side="bottom" data-testid="live-ai-hint">{hint}</TooltipContent>
    </Tooltip>
  )
}

const MOD = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform) ? '⌘' : 'Ctrl+'
const shortcut = 'font-mono text-2xs tracking-normal text-ink-3'

/** File (ghost, with a chevron): Save, Load and Export SOP. Ctrl+S saves and Ctrl+O loads, even from a field. */
function FileMenu() {
  const input = useRef<HTMLInputElement>(null)
  const openLoad = () => input.current?.click()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
      const k = e.key.toLowerCase()
      if (k === 's') { e.preventDefault(); if (!e.repeat) savePlaybookFile() }
      else if (k === 'o') { e.preventDefault(); if (!e.repeat) input.current?.click() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="ghost" className="text-ink-2 data-[state=open]:bg-hover data-[state=open]:text-ink">
            File<ChevronDown data-icon="inline-end" className="text-ink-3" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-[188px] rounded-[var(--pf-radius-panel)] border border-line bg-overlay shadow-[var(--pf-shadow-overlay)] ring-0">
          <DropdownMenuItem onSelect={() => savePlaybookFile()} className="text-xs">
            <FileDown />Save playbook<DropdownMenuShortcut className={shortcut}>{MOD}S</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={openLoad} className="text-xs">
            <FolderOpen />Load playbook…<DropdownMenuShortcut className={shortcut}>{MOD}O</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuSeparator className="bg-line" />
          <DropdownMenuItem onSelect={() => exportSopFile()} className="text-xs">
            <FileText />Export SOP<DropdownMenuShortcut className={shortcut}>.md</DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input ref={input} type="file" accept=".json,application/json" hidden data-testid="load-input" aria-label="Load playbook file"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = '' // so the same file can be loaded again
          if (file) void loadPlaybookFile(file)
        }} />
    </>
  )
}

function EditorRight() {
  const compareOpen = useAppStore((s) => s.compareOpen)
  const { toggleCompare } = useAppStore.getState()
  return (
    <>
      <LiveAiSwitch />
      <BridgePill />
      <Button size="sm" variant="ghost" className="text-ink-2 aria-pressed:bg-hover aria-pressed:text-ink" aria-pressed={compareOpen} onClick={toggleCompare}>
        {/* Below 1360px the icon goes, so the pill keeps its words at 1280 (Task 13 measurement). */}
        <Columns2 className="max-[1359px]:hidden" />Compare
      </Button>
      <FileMenu />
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
