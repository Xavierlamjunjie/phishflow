// Step palette (DESIGN.md): 232px expanded, or a 40px icon rail. Shared by the editor and the ?layout preview.
// In the editor, every step is draggable onto the canvas (HTML5 drag) and also adds on click / Enter.
import type { DragEvent } from 'react'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { Button } from '@/ui/components/ui/button'
import type { NodeKind } from '@/domain/types'
import { KIND_ICON, KINDS_BY_PHASE, PHASE, bandLabel } from '@/ui/vocab'

/** dataTransfer type that carries a NodeKind from the palette to the canvas. */
export const DND_KIND = 'application/x-phishflow-kind'

export interface PaletteProps {
  open: boolean
  onToggle?: () => void
  /** Enables dragging and click-to-add. Without it the palette is a static picture (the preview). */
  onAdd?: (kind: NodeKind) => void
}

export function Palette({ open, onToggle, onAdd }: PaletteProps) {
  const live = onAdd !== undefined
  const drag = (kind: NodeKind) => live
    ? {
        draggable: true,
        onDragStart: (e: DragEvent) => {
          e.dataTransfer.setData(DND_KIND, kind)
          e.dataTransfer.effectAllowed = 'copy'
        },
      }
    : {}

  if (!open) {
    return (
      <aside aria-label="Step palette" className="flex w-[var(--pf-palette-w-collapsed)] shrink-0 flex-col items-center gap-1 border-r border-line py-2">
        <Button size="icon-sm" variant="ghost" aria-label="Expand step palette" title="Expand step palette" className="text-ink-2" onClick={onToggle}><PanelLeftOpen /></Button>
        {KINDS_BY_PHASE.map(({ ph, kinds }) => (
          <div key={ph} className="mt-2 flex w-full flex-col items-center gap-0.5 border-t pt-1.5" style={{ borderColor: `var(--pf-phase-${PHASE[ph].css}-line)` }}>
            <span className="font-mono text-2xs font-semibold" style={{ color: `var(--pf-phase-${PHASE[ph].css})` }}>{PHASE[ph].code}</span>
            {kinds.map((d) => {
              const I = KIND_ICON[d.kind]
              return (
                <Button key={d.kind} size="icon-sm" variant="ghost" aria-label={live ? `Add ${d.title}` : d.title}
                  title={live ? `${d.title} · drag onto the canvas or click to add` : d.title}
                  className={`text-ink-2 ${live ? 'cursor-grab active:cursor-grabbing' : ''}`}
                  onClick={live ? () => onAdd(d.kind) : undefined} {...drag(d.kind)}><I /></Button>
              )
            })}
          </div>
        ))}
      </aside>
    )
  }
  return (
    <aside aria-label="Step palette" className="flex w-[var(--pf-palette-w)] shrink-0 flex-col border-r border-line">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-line pr-1 pl-3">
        <span className="text-sm font-semibold">Steps</span>
        <Button size="icon-sm" variant="ghost" aria-label="Collapse step palette" title="Collapse step palette" className="text-ink-2" onClick={onToggle}><PanelLeftClose /></Button>
      </div>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-2">
        {KINDS_BY_PHASE.map(({ ph, kinds }) => (
          <section key={ph}>
            <h3 className={`mb-1 flex h-[22px] items-center rounded-[var(--pf-radius-cell)] px-2 ${bandLabel}`}
              style={{ background: `var(--pf-phase-${PHASE[ph].css}-wash)`, color: `var(--pf-phase-${PHASE[ph].css})`, borderBottom: `1px solid var(--pf-phase-${PHASE[ph].css}-line)` }}>
              {PHASE[ph].short}
            </h3>
            <div className="flex flex-col gap-0.5">
              {kinds.map((d) => {
                const I = KIND_ICON[d.kind]
                const rowCls = 'flex h-8 items-center gap-2 rounded-[var(--pf-radius-control)] border border-line bg-raised px-2 text-sm hover:bg-hover'
                const body = (
                  <>
                    <I size={15} strokeWidth={1.75} className="text-ink-2" aria-hidden />
                    <span className="text-ink">{d.title}</span>
                    <span className="ml-auto font-mono text-2xs text-ink-3">{d.defaultDurationMin}m</span>
                  </>
                )
                return live ? (
                  <button key={d.kind} type="button" title={`${d.description} Drag onto the canvas or click to add.`}
                    className={`${rowCls} cursor-grab text-left active:cursor-grabbing`} onClick={() => onAdd(d.kind)} {...drag(d.kind)}>
                    {body}
                  </button>
                ) : <div key={d.kind} className={rowCls}>{body}</div>
              })}
            </div>
          </section>
        ))}
        <p className="px-1 text-xs text-ink-3">{live ? 'Drag a step onto the canvas, or click to add it.' : 'Drag a step onto the canvas.'}</p>
      </div>
    </aside>
  )
}
