// The node inspector (DESIGN.md "Inspector (follows the selected node's job)"). Two inputs:
//   1. the playbook node: its config, edited in place through `onUpdate` (the store's updateNode);
//   2. when present, the replay output plus the case clock: results are gated by the clock (reveal rule).
// With no replay output the inspector shows the config only, plus the "run a replay" hint. With no selection it
// shows the case summary, its sources and the reconstructed-facts legend.
// Without `onUpdate` it is read-only (the unit tests check the reveal rule in both modes).
import { useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, FileText, Hourglass, Timer, UserRoundCheck, X } from 'lucide-react'
import { Switch } from '@/ui/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/components/ui/select'
import { replayEnd, type ReplayOutput, type ReplayResult } from '@/domain/replay'
import { NODE_TYPES } from '@/domain/nodeTypes'
import { effectiveDuration, type AiReading } from '@/domain/evaluators'
import { combineEvidence } from '@/domain/evidence'
import type { AttackStep, CaseFile, Playbook, PlaybookNode } from '@/domain/types'
import { Glyph, KIND_ICON, PHASE, STATUS, bandLabel, cap, nodeCodes, t, tagKey, verdictMode } from '@/ui/vocab'
import { isResolved as resolved, type NodeLook } from '@/ui/PlaybookNodeView'
import { issueText } from '@/ui/replayView'
import {
  controlLabels as labels, controlText, evidenceAt, mins, replayFacts, stepEventName, stepShort, stepWaitName,
  type ReplayFacts,
} from '@/ui/replayFacts'
import {
  configControls, configFields, hostOf, parseDuration, parseNumber, parseTag, provenanceCounts,
  type ConfigField, type Parsed,
} from '@/ui/inspectorFields'

export type NodePatch = Partial<Omit<PlaybookNode, 'id' | 'kind'>>

export interface InspectorProps {
  playbook: Playbook
  caseFile: CaseFile
  selectedNodeId: string | null
  /** The store's `replay.output`. Null or omitted: config only, plus the "run a replay" hint. */
  output?: ReplayOutput | null
  /**
   * Case clock in minutes from delivery (-1 = Ready: nothing has happened yet). Results ahead of it stay hidden.
   * Omitted: the end of the replay, every result revealed. The replay is complete once the clock reaches the
   * last engine event.
   */
  clock?: number
  /** The replay has finished. Omitted: complete once the clock reaches the last engine event. */
  complete?: boolean
  /** The scenario the output was simulated for: a click that waits on the verdict has no time until then (R26). */
  scenarioId?: string
  /** Config edits (the store's `updateNode`). Omitted: read-only. */
  onUpdate?: (id: string, patch: NodePatch) => void
  /** Initial state of the collapsible evidence section. DESIGN.md: collapsed by default. */
  evidenceOpen?: boolean
}

/** Everything a section needs: the node, the case, clock-gated replay facts (null: no replay) and the editor. */
interface Ctx {
  n: PlaybookNode; playbook: Playbook; caseFile: CaseFile; facts: ReplayFacts | null
  edit?: (patch: NodePatch) => void; evidenceOpen: boolean; output: ReplayOutput | null
}
type RCtx = Ctx & { facts: ReplayFacts }

/* ================= small parts ================= */

function Section({ title, children, right, quiet }: { title: string; children: ReactNode; right?: ReactNode; quiet?: boolean }) {
  return (
    <section className="border-b border-line px-3 py-2.5">
      <h3 className={`mb-1.5 flex items-center justify-between gap-2 ${bandLabel} ${quiet ? 'text-ink-3' : 'text-ink-2'}`}>{title}{right}</h3>
      {children}
    </section>
  )
}
const Meta = ({ children }: { children: ReactNode }) =>
  <span className="font-mono text-2xs font-normal normal-case tracking-normal text-ink-3">{children}</span>

/**
 * A step's case times, gated by its look (reveal rule): nothing before it starts, "T+87 → until T+102" while it
 * runs, "T+87 → T+102" once it has finished. The duration is config, so it always shows when given.
 */
function StepTimes({ look, start, end, dur }: { look: NodeLook; start: number | null; end: number | null; dur?: number }) {
  const d = dur !== undefined ? mins(dur) : null
  if (look === 'waiting' || start === null || end === null) return d ? <Meta>{d}</Meta> : null
  if (look === 'running') return <Meta>{t(start)} → until {t(end)}{d && ` · ${d}`}</Meta>
  return <Meta>{t(start)} → {t(end)}{d && ` · ${d}`}</Meta>
}

/** Inline time with optional emphasis. */
const T = ({ m, strong }: { m: number; strong?: boolean }) =>
  <span className={`font-mono ${strong ? 'text-ink' : ''}`}>{t(m)}</span>

function LookChip({ look, end }: { look: NodeLook; end: number | null }) {
  const base = `inline-flex h-[22px] w-fit items-center gap-1.5 rounded-[var(--pf-radius-cell)] px-1.5 ${bandLabel} font-bold`
  if (look === 'running') return <span className={`${base} border border-running bg-running-wash text-running`}><Timer size={12} aria-hidden />Running · until <span className="font-mono">{t(end!)}</span></span>
  if (look === 'waiting') return <span className={`${base} border border-line-strong text-ink-3`}><Hourglass size={12} aria-hidden />Waiting</span>
  if (look === 'pending') {
    return (
      <span className={`${base} border border-pending-line bg-pending-wash text-pending`}>
        <Hourglass size={12} aria-hidden /><span className="normal-case tracking-normal">Controls applied · outcome pending</span>
      </span>
    )
  }
  const S = STATUS[look]
  return (
    <span data-testid="result-status" className={base} style={{ background: `var(--pf-status-${S.css}-wash)`, color: `var(--pf-status-${S.css})`, border: `1px solid var(--pf-status-${S.css}-line)` }}>
      <Glyph status={look} size={12} />{S.label}
    </span>
  )
}

export function Provenance({ p }: { p: 'sourced' | 'reconstructed' }) {
  return p === 'sourced'
    ? <span className="rounded-[var(--pf-radius-cell)] border border-phase-da-line px-1 text-2xs text-phase-da">Sourced</span>
    : <span title="Reconstructed for simulation" className="rounded-[var(--pf-radius-cell)] border border-line-strong px-1 text-2xs text-ink-3">Reconstructed</span>
}

function EvidenceList({ items }: { items: ReplayResult['nodeResults'][string]['evidence'] }) {
  return (
    <ul className="flex flex-col gap-1.5">
      {items.map((e, i) => (
        <li key={i} className="grid grid-cols-[1fr_auto] items-start gap-2 text-xs">
          <span className="break-words text-ink">{controlText(e.text)}</span>
          <span className="flex items-center gap-1.5">
            <span className="font-mono text-2xs text-ink-2">{e.weight.toFixed(2)}</span>
            <Provenance p={e.provenance} />
          </span>
        </li>
      ))}
    </ul>
  )
}

function ProvenanceNote({ caseFile }: { caseFile: CaseFile }) {
  const source = caseFile.sources.find((s) => s.url.includes('p3isys')) ?? caseFile.sources[0]
  return (
    <Section title="Provenance" quiet>
      <p className="text-xs text-ink-2">
        {/* Text nodes kept as approved at the Task 9 review (a split ")" "." shapes differently). */}
        {source
          ? <><Provenance p="sourced" /> facts cite public reporting, e.g. {source.title.replace(/:.*/, '')} ({hostOf(source.url, false)}).{' '}</>
          : <><Provenance p="sourced" /> facts cite public reporting.{' '}</>}
        <Provenance p="reconstructed" /> values fill gaps for the simulation, including the scenario's attack times.
      </p>
    </Section>
  )
}

function InspectorHeader({ n, code, edit }: { n: PlaybookNode; code: string; edit?: Ctx['edit'] }) {
  const def = NODE_TYPES[n.kind]
  const P = PHASE[def.phase]
  const KindIcon = KIND_ICON[n.kind]
  return (
    <>
      {/* The phase band is the read-only phase badge: full phase name, node code on the right. */}
      <div data-testid="inspector-phase" className={`flex h-[22px] shrink-0 items-center justify-between px-3 ${bandLabel}`}
        style={{ background: `var(--pf-phase-${P.css}-wash)`, color: `var(--pf-phase-${P.css})`, borderBottom: `1px solid var(--pf-phase-${P.css}-line)` }}>
        <span>{P.full}</span><span className="font-mono font-medium normal-case tracking-normal text-ink-3">{code}</span>
      </div>
      <div className="flex items-start gap-2 border-b border-line px-3 py-2">
        <KindIcon size={18} strokeWidth={1.75} className="mt-0.5 shrink-0 text-ink-2" aria-hidden />
        <div className="flex min-w-0 flex-1 flex-col">
          {edit
            ? <LabelInput key={n.id} label={n.label} onCommit={(label) => edit({ label })} />
            : <span className="text-lg font-semibold">{n.label}</span>}
          <span className="text-xs text-ink-3">{def.description}</span>
        </div>
      </div>
    </>
  )
}

/* ================= edit controls ================= */

const fieldCls = 'h-7 w-full min-w-0 rounded-[var(--pf-radius-control)] border bg-raised px-2 text-xs text-ink caret-signal outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal'
const errorCls = (bad: boolean) => (bad ? 'border-missed-line' : 'border-line-strong')

function FieldError({ id, error }: { id: string; error: string | null }) {
  return error ? <span id={id} role="alert" className="text-2xs text-missed">{error}</span> : null
}

/** The node title, editable in place: commits on Enter or blur, Escape reverts, an empty label reverts. */
function LabelInput({ label, onCommit }: { label: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const cancelled = useRef(false)
  const commit = () => {
    const v = draft?.trim()
    if (!cancelled.current && v && v !== label) onCommit(v)
    cancelled.current = false
    setDraft(null)
  }
  return (
    <input aria-label="Step label" spellCheck={false} maxLength={60} value={draft ?? label} title={label}
      onFocus={() => setDraft(label)} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') { cancelled.current = true; e.currentTarget.blur() }
      }}
      className="h-[22px] w-full min-w-0 truncate rounded-[var(--pf-radius-cell)] bg-transparent p-0 text-lg font-semibold text-ink caret-signal outline-offset-1 hover:bg-hover focus:bg-raised" />
  )
}

/**
 * A text or number field that keeps a draft while focused and commits on Enter or blur when it parses.
 * Escape reverts. An invalid draft keeps the missed line and an inline message that names the problem.
 */
function CommitField<V>({ value, parse, onCommit, label, multiline, ...rest }: {
  value: string; parse: (s: string) => Parsed<V>; onCommit: (v: V) => void; label: string; multiline?: boolean
  type?: string; min?: number; max?: number; step?: number; inputMode?: 'numeric' | 'decimal'; testId?: string
}) {
  const errId = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const parsed = draft === null ? null : parse(draft)
  const error = parsed && !parsed.ok ? parsed.error : null
  const commit = () => {
    if (draft === null) return
    if (parsed?.ok) {
      if (draft.trim() !== value.trim()) onCommit(parsed.value)
      setDraft(null)
    }
  }
  const common = {
    'aria-label': label, 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? errId : undefined,
    'data-testid': rest.testId,
    value: draft ?? value,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: commit,
  }
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      {multiline
        ? <textarea {...common} rows={3} spellCheck
            onKeyDown={(e) => { if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur() } }}
            className={`${fieldCls} ${errorCls(!!error)} h-auto min-h-16 resize-y py-1.5 leading-[18px]`} />
        : <input {...common} type={rest.type} min={rest.min} max={rest.max} step={rest.step} inputMode={rest.inputMode}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit()
              if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur() }
            }}
            className={`${fieldCls} ${errorCls(!!error)} font-mono`} />}
      <FieldError id={errId} error={error} />
    </span>
  )
}

function SwitchRow({ label, checked, onChange }: { label: string; checked: boolean; onChange?: (v: boolean) => void }) {
  return (
    <label className="flex h-6 items-center gap-2 text-xs text-ink">
      <Switch size="sm" checked={checked} onCheckedChange={onChange} aria-label={label} />{label}
    </label>
  )
}

function SelectField({ f, onChange }: { f: ConfigField; onChange: (v: string) => void }) {
  return (
    <Select value={String(f.value)} onValueChange={onChange}>
      <SelectTrigger size="sm" aria-label={f.label}
        className="h-7 w-full gap-1 rounded-[var(--pf-radius-control)] border-line-strong bg-raised px-2 text-xs text-ink dark:bg-raised dark:hover:bg-hover [&>svg]:!size-[13px] [&>svg]:text-ink-3">
        <SelectValue />
      </SelectTrigger>
      {/* nokey: keys typed in the menu never reach the canvas (Backspace would delete the node). */}
      <SelectContent position="popper" align="start" className="nokey rounded-[var(--pf-radius-panel)] shadow-[var(--pf-shadow-overlay)]">
        {f.options!.map((o) => <SelectItem key={o.value} value={o.value} className="text-xs">{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

/** A labelled row: band-free 12px label over the control. */
function Row({ label, children, htmlFor }: { label: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="grid grid-cols-[104px_minmax(0,1fr)] items-start gap-2">
      <label htmlFor={htmlFor} className="flex h-7 items-center text-xs text-ink-2">{label}</label>
      {children}
    </div>
  )
}

/** The generated config form: switches in a two-column grid, then one row per Select / Textarea / Input. */
function ConfigForm({ n, edit, skip = [] }: { n: PlaybookNode; edit: NonNullable<Ctx['edit']>; skip?: string[] }) {
  const fields = configFields(n).filter((f) => !skip.includes(f.key))
  const set = (key: string, v: string | boolean | number) => edit({ config: { ...n.config, [key]: v } })
  const switches = fields.filter((f) => f.kind === 'switch')
  const rows = fields.filter((f) => f.kind !== 'switch')
  return (
    <div className="flex flex-col gap-2">
      {switches.length > 0 && (
        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
          {switches.map((f) => <SwitchRow key={f.key} label={f.label} checked={f.value === true} onChange={(v) => set(f.key, v)} />)}
        </div>
      )}
      {rows.map((f) => (
        <Row key={f.key} label={f.label}>
          {f.kind === 'select' && <SelectField f={f} onChange={(v) => set(f.key, v)} />}
          {f.kind === 'textarea' && (
            <CommitField key={n.id} label={f.label} multiline value={String(f.value)}
              parse={(s) => ({ ok: true, value: s })} onCommit={(v) => set(f.key, v)} />
          )}
          {f.kind === 'number' && (
            <CommitField key={n.id} label={f.label} type="number" inputMode="decimal" min={f.min} max={f.max} step={f.step}
              value={String(f.value)} parse={(s) => parseNumber(s, f)} onCommit={(v) => set(f.key, v)} />
          )}
        </Row>
      ))}
    </div>
  )
}

/** ATT&CK technique tags: square mono chips with a remove button, and an input that adds on Enter. */
function TagEditor({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const errId = useId()
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const add = () => {
    if (!draft.trim()) return
    const p = parseTag(draft, tags)
    if (!p.ok) { setError(p.error); return }
    onChange([...tags, p.value])
    setDraft('')
    setError(null)
  }
  return (
    <span className="flex min-w-0 flex-col gap-1">
      {tags.length > 0 && (
        <ul aria-label="ATT&CK techniques" className="flex flex-wrap gap-1">
          {tags.map((tag, i) => (
            <li key={tagKey(tag, i)} className="inline-flex h-[22px] items-center gap-0.5 rounded-[var(--pf-radius-cell)] bg-overlay pl-1.5 font-mono text-2xs text-ink-2">
              {tag}
              <button type="button" aria-label={`Remove ${tag}`} onClick={() => onChange(tags.filter((_, j) => j !== i))}
                className="grid size-[18px] place-items-center rounded-[var(--pf-radius-cell)] text-ink-3 hover:bg-hover hover:text-ink">
                <X size={11} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input aria-label="Add ATT&CK technique" placeholder="Add T1566.002" spellCheck={false} value={draft}
        aria-invalid={error ? true : undefined} aria-describedby={error ? errId : undefined}
        onChange={(e) => { setDraft(e.target.value); setError(null) }}
        onBlur={() => { if (!draft.trim()) setError(null) }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add() }
          if (e.key === 'Backspace' && draft === '' && tags.length) onChange(tags.slice(0, -1))
          if (e.key === 'Escape') { setDraft(''); setError(null) }
        }}
        className={`${fieldCls} ${errorCls(!!error)} font-mono placeholder:text-ink-3`} />
      <FieldError id={errId} error={error} />
    </span>
  )
}

/** Duration and ATT&CK tags: editable for every step. */
function StepSettings({ n, edit }: { n: PlaybookNode; edit: NonNullable<Ctx['edit']> }) {
  const extra = effectiveDuration(n) - n.durationMin
  return (
    <Section title="Step settings">
      <div className="flex flex-col gap-2">
        <Row label="Duration (min)">
          <span className="flex items-start gap-2">
            <span className="w-[72px] shrink-0">
              <CommitField key={n.id} label="Duration in minutes" testId="duration-input" type="number" inputMode="numeric" min={0} step={1}
                value={String(n.durationMin)} parse={parseDuration} onCommit={(durationMin) => edit({ durationMin })} />
            </span>
            {extra > 0 && <span title={`Includes ${mins(extra)} for the second approval`} className="flex h-7 items-center whitespace-nowrap text-xs text-ink-3">Total {mins(effectiveDuration(n))}</span>}
          </span>
        </Row>
        <Row label="ATT&CK tags"><TagEditor tags={n.attackTags} onChange={(attackTags) => edit({ attackTags })} /></Row>
      </div>
    </Section>
  )
}

/** The empty "run a replay" hint (or why the last replay could not run). */
function ReplayHint({ output, playbook }: { output: ReplayOutput | null | undefined; playbook: Playbook }) {
  return (
    <Section title="Result">
      {output && !output.ok
        ? <p className="text-xs text-ink-2">The replay could not run: {output.issues.map((i) => issueText(i, playbook)).join(' ')}</p>
        : <p className="text-xs text-ink-3">No replay yet. Run a replay to see this step's result, its case times and the evidence it found.</p>}
    </Section>
  )
}

/* ================= evidence supporting the human verdict (collapsible) ================= */

function VerdictEvidence({ c, title }: { c: RCtx; title: string }) {
  const [open, setOpen] = useState(c.evidenceOpen)
  const kindOf = (id: string) => c.playbook.nodes.find((x) => x.id === id)?.kind
  // Reveal rule: only evidence from steps that have finished on the case clock.
  const items = evidenceAt(c.facts, kindOf, c.n.id)
  const strength = combineEvidence(items.map((e) => e.weight))
  const C = open ? ChevronDown : ChevronRight
  const bodyId = useId()
  if (items.length === 0) {
    // Settled: the verdict this evidence fed has been given (the verdict finished, or a later step started), so
    // an empty list means no analysis ran before it, not that its findings are still to come.
    const look = c.facts.nodeLook(c.n.id)
    const settled = c.n.kind === 'humanVerdict' ? look !== 'waiting' && look !== 'running' : look !== 'waiting'
    return (
      <Section title={title} quiet>
        <p className="text-xs text-ink-3">
          {settled ? 'None. No analysis step produced evidence before the verdict.' : 'No evidence yet. It comes in as the analysis steps finish.'}
        </p>
      </Section>
    )
  }
  return (
    <section className="border-b border-line px-3 py-2">
      <h3 className={`${bandLabel} text-ink-2`}>
        <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}
          className="flex w-full items-center gap-1.5 text-left uppercase hover:text-ink">
          <C size={13} className="shrink-0 text-ink-3" aria-hidden />{title}
        </button>
      </h3>
      <p className="mt-0.5 pl-[19px] text-xs text-ink-3">{items.length} items · combined strength <span className="font-mono">{strength.toFixed(2)}</span> · {open ? 'collapse' : 'expand'} to read</p>
      {open && <div id={bodyId} className="mt-2"><EvidenceList items={items} /></div>}
    </section>
  )
}

/* ================= role variants ================= */

const isResponse = (n: PlaybookNode) => n.kind === 'containment' || n.kind === 'userNotification'

/** Execution switches: the containment controls or the notification options. */
function ControlSwitches({ n, edit }: { n: PlaybookNode; edit?: Ctx['edit'] }) {
  return (
    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5">
      {configFields(n).filter((f) => f.kind === 'switch').map((f) => (
        <SwitchRow key={f.key} label={f.label} checked={f.value === true}
          onChange={edit ? (v) => edit({ config: { ...n.config, [f.key]: v } }) : undefined} />
      ))}
    </div>
  )
}

/**
 * Why a pending node has no result yet (T14). Built only from what the clock already shows (the next raced step and
 * its scheduled time), never from the engine's final status, so the wording is the same whatever the outcome is.
 */
function PendingOutcome({ F, next, waitsOnVerdict }: {
  F: ReplayFacts; next: { s: AttackStep; at: number } | undefined; waitsOnVerdict: boolean
}) {
  if (next) return <>The outcome is decided at <T m={next.at} strong />, when the {stepEventName(next.s).toLowerCase()} is made. It is not credited before then.</>
  if (waitsOnVerdict) return <>The outcome is decided when the {stepEventName(F.stepById('click')).toLowerCase()} is made; its time waits on a reply reaching the user. It is not credited before then.</>
  return <>No attack step these controls race is still ahead. The outcome is decided when the replay completes. It is not credited before then.</>
}

/** Containment and notification: execution → next attack → timing and outcome → past steps → evidence. */
function ResponseInspector({ c }: { c: RCtx }) {
  const { n, facts: F } = c
  const r = F.result.nodeResults[n.id]
  const look = F.nodeLook(n.id)
  const started = look !== 'waiting'
  // Finished: the controls are live (pending or a result). Only then do the end time's consequences show: lead
  // times, earlier steps measured against the controls, and "Controls applied".
  const live = started && look !== 'running'
  // The controls this node applies: from the engine once it has started (a waiting node may never get them, e.g.
  // a notification that sees no verdict), from the config before then.
  const controls = started ? r.controls : configControls(n)
  // stepTime: a step whose time still depends on the verdict has none yet (R26), so it is never counted down to.
  const raced = F.racedSteps(r.controls).map((s) => ({ s, at: F.stepTime(s.id) })).filter((x): x is { s: AttackStep; at: number } => x.at !== null)
  const waitsOnVerdict = !F.chainOver() && F.racedSteps(r.controls).some((s) => F.stepTime(s.id) === null && F.stepAt(s.id) !== null)
  const upcoming = F.chainOver() ? [] : raced.filter((x) => x.at > F.clock && x.at >= (r.endMin ?? 0))
  const next = started ? upcoming[0] : undefined
  // A warning that stopped the chain means the user never tried the click: no step from then on was attempted, so
  // there is no lead time to measure against it.
  const warnedAt = F.result.outcome.warnedAt
  const ahead = live ? raced.filter((x) => r.endMin !== null && x.at >= r.endMin && (warnedAt === undefined || x.at < warnedAt)) : []
  // Only steps that actually happened: a step the defence prevented never reached the user (T14).
  const before = live
    ? raced.filter((x) => r.endMin !== null && x.at < r.endMin && F.shown(x.at) && F.stepEvent(x.s.id)?.status === 'happened')
    : []
  const d = F.decider(n.id)
  const stop = F.stopEvent
  const blockedBy = (s: AttackStep) => s.preventedBy.filter((k) => r.controls.includes(k))
  const prevented = (s: AttackStep, at: number) => F.stepEvent(s.id)?.status === 'prevented' && F.shown(at)
  return (
    <>
      <Section title="Execution" right={<StepTimes look={look} start={r.startMin} end={r.endMin} dur={effectiveDuration(n)} />}>
        <LookChip look={look} end={r.endMin} />
        <ControlSwitches n={n} edit={c.edit} />
        <p className="mt-1.5 text-xs text-ink-2">
          {live ? <>Live since <T m={r.endMin!} strong />: {labels(r.controls)}.</>
            : started ? <>Takes effect at <T m={r.endMin!} strong />: {labels(r.controls)}.</>
              : controls.length ? <>Applies {labels(controls)} when the step finishes.</> : <>No controls enabled.</>}
        </p>
      </Section>

      <Section title="Next relevant attack">
        {!started ? (
          <span className="text-xs text-ink-3">Shown once this step starts.</span>
        ) : next ? (
          <div className="flex flex-col gap-0.5">
            <span data-measure="countdown" className="text-sm text-ink">
              {stepEventName(next.s)} in <span className="font-mono font-semibold text-signal">{mins(next.at - Math.max(0, F.clock))}</span> · <T m={next.at} strong />
            </span>
            <span className="text-xs text-ink-2">
              {next.s.label} ({next.s.attackId}).{' '}
              {prevented(next.s, next.at) ? <>Prevented by {labels(blockedBy(next.s))}.</>
                : live ? <>Controls applied: {labels(blockedBy(next.s))}.</>
                  : <>Raced by {labels(blockedBy(next.s))}, once this step finishes.</>}
            </span>
          </div>
        ) : waitsOnVerdict ? (
          <span className="text-sm text-ink">{stepWaitName(F.stepById('click'))} · waiting for a reply</span>
        ) : <span className="text-xs text-ink-2">{F.chainOver() && stop ? <>None. The attack chain stopped at <T m={stop.tMin} />.</> : <>No attack step raced by these controls is still ahead of the clock.</>}</span>}
      </Section>

      <Section title="Timing and outcome">
        <div className="flex flex-col gap-1">
          {r.endMin !== null && ahead.map(({ s, at }) => {
            const neverRan = F.complete && !F.stepEvent(s.id)
            return (
              <div key={s.id} className="flex flex-col text-xs">
                <span data-measure="lead-time" className="text-sm text-ink">Control lead time: <span className="font-mono font-semibold">{mins(at - r.endMin!)}</span></span>
                <span className="text-ink-2">Live <T m={r.endMin!} />, before the {stepEventName(s).toLowerCase()} at <T m={at} />{neverRan ? ' (never ran: the chain stopped earlier)' : ''}</span>
              </div>
            )
          })}
          <p className="mt-1 text-xs text-ink-2">
            {look === 'pending' && <PendingOutcome F={F} next={next} waitsOnVerdict={waitsOnVerdict} />}
            {look === 'caught' && stop && <>Caught at <T m={stop.tMin} strong />: {controlText(stop.text)}.</>}
            {look === 'neutral' && warnedAt !== undefined && <>Not tested. A warning reached the user at <T m={warnedAt} strong />, so the link click was never attempted.</>}
            {look === 'too-late' && d.stepId && <>Too late to prevent {F.stepById(d.stepId).label} (<T m={F.stepAt(d.stepId)!} />). {labels(r.controls)} went live at <T m={r.endMin!} />, {mins(r.endMin! - F.stepAt(d.stepId)!)} after it.</>}
            {(look === 'running' || look === 'waiting') && <>No outcome until the controls are live and the attack step they race is attempted.</>}
            {look === 'not-reached' && <>{controlText(r.note) || 'The token never reached this step.'}</>}
          </p>
        </div>
      </Section>

      {before.length > 0 && (
        <Section title="Earlier attack steps" quiet>
          <ul className="flex flex-col gap-0.5">
            {before.map(({ s, at }) => (
              <li key={s.id} className="grid grid-cols-[1fr_auto] items-baseline gap-2 text-xs text-ink-3">
                <span className="truncate">{stepShort(s)} <T m={at} /></span>
                <span>{mins(r.endMin! - at)} before these controls</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <VerdictEvidence c={c} title="Evidence supporting the human verdict" />
      {c.edit && <StepSettings n={n} edit={c.edit} />}
      <ProvenanceNote caseFile={c.caseFile} />
    </>
  )
}

/** Human gate marker, as on the node: UserRoundCheck + band-label word, strong outline, never a result colour. */
function HumanGate() {
  return (
    <span data-testid="human-gate" className={`inline-flex h-[18px] items-center gap-1 rounded-[var(--pf-radius-cell)] border border-line-strong px-1.5 text-ink ${bandLabel}`}>
      <UserRoundCheck size={12} aria-hidden />Human gate
    </span>
  )
}

function ApprovalRequirements({ c }: { c: Ctx }) {
  const { n, edit } = c
  const extra = effectiveDuration(n) - n.durationMin
  if (!edit) {
    return (
      <Section title="Approval requirements" right={<Meta>{mins(effectiveDuration(n))}</Meta>}>
        <ul className="flex flex-col gap-0.5 text-xs text-ink">
          <li>{n.config.verdictInput === 'free-text' ? 'Free-text verdict' : 'Forced choice: Malicious / Suspicious / Benign'}</li>
          <li>{n.config.twoPersonApproval === true ? '2 approvers' : '1 approver'}{extra > 0 && <span className="text-ink-2"> · second approval adds {mins(extra)}</span>}</li>
          <li className="text-ink-2">Human gate: the AI score is advisory input only.</li>
        </ul>
      </Section>
    )
  }
  const two = n.config.twoPersonApproval === true
  const second = effectiveDuration({ ...n, config: { ...n.config, twoPersonApproval: true } }) - n.durationMin
  return (
    <Section title="Approval requirements" right={<Meta>{mins(effectiveDuration(n))}</Meta>}>
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <HumanGate /><span data-testid="verdict-mode" className="text-xs text-ink">{verdictMode(n)}</span>
        </div>
        <ConfigForm n={n} edit={edit} skip={['twoPersonApproval']} />
        <div className="flex flex-col">
          <SwitchRow label="Two-person approval" checked={two} onChange={(v) => edit({ config: { ...n.config, twoPersonApproval: v } })} />
          <span className="text-xs text-ink-3">{two ? `The second approval adds ${mins(extra)}.` : `One approver. A second approval adds ${mins(second)}.`}</span>
        </div>
        <p className="text-xs text-ink-2">
          {n.config.verdictInput === 'free-text' ? 'Free text lets a typo flip the verdict, as in 2016.' : 'Malicious / Suspicious / Benign: no free text to misread.'}{' '}
          The AI score is advisory input only.
        </p>
      </div>
    </Section>
  )
}

/** Human verdict: approval requirements → verdict → too-late explanation → evidence considered. */
function VerdictInspector({ c }: { c: Ctx }) {
  const { n, facts: F } = c
  if (!F) {
    return (
      <>
        <ApprovalRequirements c={c} />
        {c.edit && <StepSettings n={n} edit={c.edit} />}
        <ReplayHint output={c.output} playbook={c.playbook} />
        <ProvenanceNote caseFile={c.caseFile} />
      </>
    )
  }
  const r = F.result.nodeResults[n.id]
  const look = F.nodeLook(n.id)
  const facts = r.endMin !== null && r.status === 'too-late' ? F.tooLateFacts(n.id) : null
  return (
    <>
      <ApprovalRequirements c={c} />
      <Section title="Verdict" right={<StepTimes look={look} start={r.startMin} end={r.endMin} />}>
        <div className="flex flex-col gap-1">
          <LookChip look={look} end={r.endMin} />
          {resolved(look) && <span className="text-sm text-ink">{cap(r.verdict ?? 'none')} <span className="text-xs text-ink-2">· {controlText(r.note)}</span></span>}
        </div>
      </Section>
      {facts && resolved(look) && (
        <Section title="Why too late">
          <ul className="flex flex-col gap-1 text-xs text-ink">
            {facts.missed.map((e) => (
              <li key={e.stepId} data-measure="too-late">Too late to prevent {F.stepById(e.stepId!).label} (<T m={e.tMin} />). Verdict completed and reached the user at <T m={facts.end} strong />, {mins(facts.end - e.tMin)} after the {stepEventName(F.stepById(e.stepId!)).toLowerCase()} (<T m={e.tMin} />).</li>
            ))}
            {(facts.alsoDone.length > 0 || facts.still) && (
              <li className="text-ink-2">
                {facts.alsoDone.map((e) => `${stepShort(F.stepById(e.stepId!))} already at ${t(e.tMin)}`).join('; ')}
                {facts.still && <>{facts.alsoDone.length ? '; ' : ''}{stepEventName(facts.still.s).toLowerCase()} at <T m={facts.still.at!} /> can still be stopped.</>}
              </li>
            )}
          </ul>
        </Section>
      )}
      <VerdictEvidence c={c as RCtx} title="Evidence considered" />
      {c.edit && <StepSettings n={n} edit={c.edit} />}
      <ProvenanceNote caseFile={c.caseFile} />
    </>
  )
}

/** Section title for an analysis-role node's config form. */
const FORM_TITLE: Partial<Record<PlaybookNode['kind'], string>> = {
  reportIntake: 'Intake', headerAnalysis: 'Checks', urlAnalysis: 'Checks', aiTriage: 'Advisory', lessonsLearned: 'Notes',
}

/** Decision: its branches, from the playbook edges. */
function Routes({ c }: { c: Ctx }) {
  const out = c.playbook.edges.filter((e) => e.source === c.n.id)
  const label = (id: string) => c.playbook.nodes.find((x) => x.id === id)?.label ?? id
  return (
    <Section title="Routes">
      {out.length ? (
        <ul className="flex flex-col gap-0.5 text-xs text-ink">
          {out.map((e) => <li key={e.id}>{e.branch ? cap(e.branch) : 'No branch'} → {label(e.target)}</li>)}
        </ul>
      ) : <p className="text-xs text-ink-3">No branches yet. Connect a Malicious, Suspicious or Benign port to a step.</p>}
    </Section>
  )
}

/** The analysis-role config section: the generated form when editing, the static check switches otherwise. */
function AnalysisConfig({ c }: { c: Ctx }) {
  const { n, edit } = c
  if (n.kind === 'decision') return edit ? <Routes c={c} /> : null
  if (edit) {
    if (configFields(n).length === 0) return null
    return <Section title={FORM_TITLE[n.kind] ?? 'Settings'}><ConfigForm n={n} edit={edit} /></Section>
  }
  const checks = configFields(n).filter((f) => f.kind === 'switch')
  if (!checks.length) return null
  return (
    <Section title="Checks">
      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
        {checks.map((f) => <SwitchRow key={f.key} label={f.label} checked={f.value === true} />)}
      </div>
    </Section>
  )
}

/**
 * AI triage's result as three separate facts (Fix 2): what the AI said, whether it counted as evidence at this node's
 * threshold, and whether it agreed with this case. One case says nothing about the AI's accuracy, and the panel says so.
 */
function AiReadingFacts({ a, countedByLabel }: { a: AiReading; countedByLabel?: string }) {
  const agree = a.agreement === 'agrees' ? <>Agrees with the case ({a.groundTruth})</>
    : a.agreement === 'false-positive' ? <>False positive: the case is {a.groundTruth}</>
    : <>False negative: the case is {a.groundTruth}</>
  const term = `${bandLabel} pt-px text-ink-3`
  return (
    <div data-testid="ai-reading" className="flex flex-col gap-1.5">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
        <dt className={term}>Label</dt>
        <dd className="text-ink">AI said <span className="font-mono">{a.label} {a.score.toFixed(2)}</span></dd>
        <dt className={term}>Evidence</dt>
        <dd className="text-ink-2">{a.alreadyCountedBy
          ? <>Already counted by {countedByLabel ?? 'an earlier AI step'} · adds <span className="font-mono">0</span></>
          : a.counted
          ? <>Counted at weight <span className="font-mono">{a.weight.toFixed(2)}</span> (threshold <span className="font-mono">{a.threshold.toFixed(2)}</span>)</>
          : <>Not counted: below the <span className="font-mono">{a.threshold.toFixed(2)}</span> threshold, weight <span className="font-mono">0</span></>}</dd>
        <dt className={term}>Case</dt>
        <dd className="text-ink-2">{agree}</dd>
      </dl>
      <p className="text-xs text-ink-3">One case, one reading: not a measure of the AI's accuracy.</p>
    </div>
  )
}

/** Analysis nodes (and Decision, Lessons learned): evidence first, then checks, then result and timing. */
function AnalysisInspector({ c }: { c: Ctx }) {
  const { n, facts: F } = c
  if (!F) {
    return (
      <>
        <AnalysisConfig c={c} />
        {c.edit && <StepSettings n={n} edit={c.edit} />}
        <ReplayHint output={c.output} playbook={c.playbook} />
        <ProvenanceNote caseFile={c.caseFile} />
      </>
    )
  }
  const r = F.result.nodeResults[n.id]
  const look = F.nodeLook(n.id)
  return (
    <>
      <Section title="Evidence" right={resolved(look) && r.evidence.length ? <Meta>{r.evidence.length} items</Meta> : undefined}>
        {resolved(look)
          ? r.evidence.length ? <EvidenceList items={r.evidence} /> : <span className="text-xs text-ink-2">{controlText(r.note) || 'The token never reached this step.'}</span>
          : <span className="text-xs text-ink-3">No evidence until the step finishes.</span>}
      </Section>
      <AnalysisConfig c={c} />
      <Section title="Result and timing" right={<StepTimes look={look} start={r.startMin} end={r.endMin} dur={effectiveDuration(n)} />}>
        <div className="flex flex-col gap-2">
          <LookChip look={look} end={r.endMin} />
          {resolved(look) && r.aiReading && <AiReadingFacts a={r.aiReading}
            countedByLabel={c.playbook.nodes.find((x) => x.id === r.aiReading!.alreadyCountedBy)?.label} />}
        </div>
      </Section>
      {c.edit && <StepSettings n={n} edit={c.edit} />}
      <ProvenanceNote caseFile={c.caseFile} />
    </>
  )
}

/** Containment / User notification before any replay: the switches and what they will apply. */
function ResponseConfig({ c }: { c: Ctx }) {
  const { n } = c
  const controls = configControls(n)
  return (
    <>
      <Section title="Execution" right={<Meta>{mins(effectiveDuration(n))}</Meta>}>
        <ControlSwitches n={n} edit={c.edit} />
        <p className="mt-1.5 text-xs text-ink-2">
          {n.kind === 'userNotification'
            ? <>Applies {labels(controls)} when the step finishes, once a Malicious or Suspicious verdict reaches it.</>
            : controls.length ? <>Applies {labels(controls)} when the step finishes.</> : <>No controls enabled.</>}
        </p>
      </Section>
      {c.edit && <StepSettings n={n} edit={c.edit} />}
      <ReplayHint output={c.output} playbook={c.playbook} />
      <ProvenanceNote caseFile={c.caseFile} />
    </>
  )
}

/* ================= empty state: the case ================= */

function CaseSummary({ caseFile }: { caseFile: CaseFile }) {
  const counts = provenanceCounts(caseFile)
  return (
    <>
      <div className={`flex h-[22px] shrink-0 items-center justify-between border-b border-line bg-raised px-3 text-ink-2 ${bandLabel}`}>
        <span>Case file</span><span className="font-mono font-medium normal-case tracking-normal text-ink-3">{caseFile.date}</span>
      </div>
      <div className="flex items-start gap-2 border-b border-line px-3 py-2">
        <FileText size={18} strokeWidth={1.75} className="mt-0.5 shrink-0 text-ink-2" aria-hidden />
        <div className="flex min-w-0 flex-col">
          <span className="text-lg font-semibold">{caseFile.title}</span>
          <span className="text-xs text-ink-3">Select a step on the canvas to see and edit it.</span>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Section title="Summary">
          <p className="text-xs text-ink">{caseFile.summary}</p>
        </Section>
        <Section title="What happened">
          <ul className="flex flex-col gap-1.5">
            {caseFile.historicalTimeline.map((h, i) => (
              <li key={i} className="grid grid-cols-[1fr_auto] items-start gap-2 text-xs">
                <span className="text-ink">{h.label}<span className="block text-ink-3">{h.fact.value}</span></span>
                <Provenance p={h.fact.provenance} />
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Sources" right={<Meta>{caseFile.sources.length}</Meta>}>
          <ol className="flex flex-col gap-1.5">
            {caseFile.sources.map((s) => (
              <li key={s.url} className="flex flex-col text-xs">
                <a href={s.url} target="_blank" rel="noreferrer noopener" className="text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink">{s.title}</a>
                <span className="font-mono text-2xs text-ink-3">{hostOf(s.url)}</span>
              </li>
            ))}
          </ol>
        </Section>
        <Section title="Provenance">
          <dl data-testid="provenance-legend" className="grid grid-cols-[auto_1fr] items-start gap-x-2 gap-y-1.5 text-xs">
            <dt><Provenance p="sourced" /></dt>
            <dd className="text-ink-2">Cites public reporting, listed above. <span className="font-mono">{counts.sourced}</span> facts in this case file.</dd>
            <dt><Provenance p="reconstructed" /></dt>
            <dd className="text-ink-2">Reconstructed for simulation where reporting is silent, including the scenario's attack times. <span className="font-mono">{counts.reconstructed}</span> facts.</dd>
          </dl>
          <p className="mt-2 text-xs text-ink-3">People are named by role. Leaked mailbox contents are never used as a source.</p>
        </Section>
      </div>
    </>
  )
}

/* ================= the panel ================= */

export function Inspector({ playbook, caseFile, selectedNodeId, output, clock, complete, scenarioId, onUpdate, evidenceOpen = false }: InspectorProps) {
  const n = selectedNodeId ? playbook.nodes.find((x) => x.id === selectedNodeId) : undefined
  const codes = useMemo(() => nodeCodes(playbook.nodes), [playbook.nodes])
  const result = output?.ok ? output : null
  const facts = useMemo(
    () => {
      if (!result) return null
      const at = clock ?? replayEnd(result)
      return replayFacts(caseFile, result, at, complete ?? at >= replayEnd(result), scenarioId)
    },
    [caseFile, result, clock, complete, scenarioId],
  )
  // A result that does not cover this node (should not happen: edits clear the replay) reads as no replay.
  const nodeFacts = n && facts && facts.result.nodeResults[n.id] ? facts : null
  const edit = n && onUpdate ? (patch: NodePatch) => onUpdate(n.id, patch) : undefined

  let body: ReactNode = null
  if (n) {
    const c: Ctx = { n, playbook, caseFile, facts: nodeFacts, edit, evidenceOpen, output: output ?? null }
    body = isResponse(n)
      ? nodeFacts ? <ResponseInspector c={c as RCtx} /> : <ResponseConfig c={c} />
      : n.kind === 'humanVerdict' ? <VerdictInspector c={c} /> : <AnalysisInspector c={c} />
  }
  return (
    // nokey: typing in the panel never reaches the canvas's Delete/Backspace handler (React Flow skips .nokey).
    <aside data-measure="inspector" aria-label="Inspector" className="nokey flex w-[var(--pf-inspector-w)] shrink-0 flex-col overflow-hidden border-l border-line">
      {n ? (
        <>
          <InspectorHeader n={n} code={codes[n.id]} edit={edit} />
          {/* Keyed by node so drafts and the evidence toggle reset when the selection changes. */}
          <div key={n.id} className="min-h-0 flex-1 overflow-y-auto">{body}</div>
        </>
      ) : <CaseSummary caseFile={caseFile} />}
    </aside>
  )
}
