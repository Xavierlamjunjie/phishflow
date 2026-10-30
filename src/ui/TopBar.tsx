// Top bar (DESIGN.md: one row, reserved widths). The frame and the identity group are shared with the
// ?layout preview. The editor's centre (replay controls, Task 12) and right side (AI pill, Compare and the
// File menu, Tasks 12-13) are reserved here but not built yet.
import { useRef, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/components/ui/select'
import { useAppStore } from '@/state/store'
import { cap, scenarioShort } from '@/ui/vocab'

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

export function TopBar() {
  const caseTitle = useAppStore((s) => s.caseFile.title)
  const name = useAppStore((s) => s.playbook.name)
  const renamePlaybook = useAppStore((s) => s.renamePlaybook)
  return (
    <TopBarFrame
      left={<TopBarIdentity caseTitle={caseTitle} name={name} onRename={renamePlaybook} scenario={<ScenarioSelect />} />}
      // Reserved: replay controls (Task 12) hold the centre at the width the ?layout preview's group measures
      // (471px at 1280-1600), so the identity group already sits where it will. AI pill, Compare and the File
      // menu (Tasks 12-13) arrive on the right.
      centre={<div aria-hidden className="w-[471px]" />}
      right={null}
    />
  )
}
