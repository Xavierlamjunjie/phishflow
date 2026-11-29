// Inspector config forms, generated from the value types in each kind's defaultConfig (task 11 brief):
// boolean -> Switch, a string with known options -> Select, any other string -> Textarea, number -> Input.
// Pure helpers only; the React side lives in Inspector.tsx.
import { NODE_TYPES } from '@/domain/nodeTypes'
import { CONTAINMENT_CONTROLS } from '@/domain/evaluators'
import { CONTROL_LABEL } from '@/domain/replay'
import type { CaseFile, ControlId, PlaybookNode } from '@/domain/types'
import { cap } from '@/ui/vocab'

export type FieldKind = 'switch' | 'select' | 'textarea' | 'number'
export interface FieldOption { value: string; label: string }
export interface ConfigField {
  key: string; label: string; kind: FieldKind; value: string | boolean | number
  options?: FieldOption[]; min?: number; max?: number; step?: number
}

/** Strings with a known set of values (anything else is free text). */
const OPTIONS: Record<string, FieldOption[]> = {
  verdictInput: [{ value: 'forced-choice', label: 'Forced choice' }, { value: 'free-text', label: 'Free text' }],
  channel: [{ value: 'report-button', label: 'Report button' }, { value: 'forward-to-it', label: 'Forward to IT' }],
}
const RANGE: Record<string, { min?: number; max?: number; step?: number }> = {
  threshold: { min: 0, max: 1, step: 0.05 },
}
const CONTROL_OF = Object.fromEntries(CONTAINMENT_CONTROLS)
const LABEL: Record<string, string> = {
  channel: 'Report channel', verdictInput: 'Verdict input', twoPersonApproval: 'Two-person approval',
  threshold: 'Advisory threshold', notes: 'Notes', notifyReporter: 'Notify reporter', orgWideWarning: 'Org-wide warning',
}

/** "checkDisplayName" -> "Display name", "checkSpf" -> "SPF" (the approved check labels). */
export const niceKey = (k: string) => cap(k.replace(/^check/, '').replace(/([A-Z])/g, ' $1').trim().toLowerCase())
  .replace(/\b(spf|dkim|dmarc|url)\b/gi, (m) => m.toUpperCase())

export function fieldLabel(key: string): string {
  const control = CONTROL_OF[key] as ControlId | undefined
  return control ? CONTROL_LABEL[control] : LABEL[key] ?? niceKey(key)
}

export function configFields(n: PlaybookNode): ConfigField[] {
  return Object.entries(NODE_TYPES[n.kind].defaultConfig).map(([key, def]) => {
    const cur = n.config[key]
    const value = typeof cur === typeof def ? cur : def
    const label = fieldLabel(key)
    if (typeof def === 'boolean') return { key, label, kind: 'switch', value }
    if (typeof def === 'number') return { key, label, kind: 'number', value, ...RANGE[key] }
    if (OPTIONS[key]) return { key, label, kind: 'select', value, options: OPTIONS[key] }
    return { key, label, kind: 'textarea', value }
  })
}

/** Controls a node's config would apply when it finishes (config view, before any replay). */
export function configControls(n: PlaybookNode): ControlId[] {
  if (n.kind === 'containment') return CONTAINMENT_CONTROLS.filter(([k]) => n.config[k] === true).map(([, id]) => id)
  // After a Malicious or Suspicious verdict this step warns the user through the reporter notice or the org-wide
  // warning; with both off it warns nobody (Fix 1).
  if (n.kind === 'userNotification') return n.config.notifyReporter === true || n.config.orgWideWarning === true ? ['userWarned'] : []
  return []
}

/* ---------- parsing for the commit-on-blur fields ---------- */

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string }

export function parseDuration(s: string): Parsed<number> {
  const v = s.trim()
  if (!/^\d+$/.test(v)) return { ok: false, error: 'Enter whole minutes, 0 or more' }
  return { ok: true, value: Number(v) }
}

export function parseNumber(s: string, r: { min?: number; max?: number }): Parsed<number> {
  const v = s.trim()
  const x = Number(v)
  const span = r.max !== undefined ? `between ${r.min ?? 0} and ${r.max}` : `${r.min ?? 0} or more`
  if (v === '' || !Number.isFinite(x) || (r.min !== undefined && x < r.min) || (r.max !== undefined && x > r.max)) {
    return { ok: false, error: `Enter a number ${span}` }
  }
  return { ok: true, value: x }
}

const TECHNIQUE = /^T\d{4}(\.\d{3})?$/
export function parseTag(s: string, existing: string[]): Parsed<string> {
  const v = s.trim().toUpperCase()
  if (!TECHNIQUE.test(v)) return { ok: false, error: 'Use an ATT&CK technique ID, like T1566.002' }
  if (existing.includes(v)) return { ok: false, error: `${v} is already tagged` }
  return { ok: true, value: v }
}

/* ---------- case summary ---------- */

/** Every Fact in the case file, counted by provenance (the reconstructed-facts legend). */
export function provenanceCounts(c: CaseFile): { sourced: number; reconstructed: number } {
  const out = { sourced: 0, reconstructed: 0 }
  const walk = (v: unknown) => {
    if (Array.isArray(v)) { v.forEach(walk); return }
    if (v === null || typeof v !== 'object') return
    const o = v as Record<string, unknown>
    if ('value' in o && (o.provenance === 'sourced' || o.provenance === 'reconstructed')) out[o.provenance]++
    Object.values(o).forEach(walk)
  }
  walk(c)
  return out
}

/** A source's host name for display; never throws on a malformed URL (case files can be loaded from disk). */
export const hostOf = (url: string, stripWww = true) => {
  try {
    const h = new URL(url).hostname
    return stripWww ? h.replace(/^www\./, '') : h
  } catch { return url }
}
