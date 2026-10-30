import { parsePlaybook, serializePlaybook } from '../domain/playbookIO'
import type { CaseFile, Playbook } from '../domain/types'

export const AUTOSAVE_KEY = 'phishflow.autosave.v1'
export const PREFS_KEY = 'phishflow.prefs.v1'

/** Per-viewer UI preferences that survive a reload. */
export interface Prefs { scenarioId: string; paletteOpen: boolean }

/** The default storage, or null when it is missing or its getter throws (blocked site data, private mode). */
function defaultStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function read(key: string, storage: Storage | null | undefined): string | null {
  try {
    const s = storage === undefined ? defaultStorage() : storage
    return s ? s.getItem(key) : null
  } catch {
    return null
  }
}

function write(key: string, value: string, storage: Storage | null | undefined): void {
  try {
    const s = storage === undefined ? defaultStorage() : storage
    s?.setItem(key, value)
  } catch {
    /* quota, blocked or missing storage: autosave is best effort */
  }
}

/** The autosaved playbook, or null on any problem (nothing stored, blocked storage, corrupt or foreign data). */
export function loadAutosave(storage?: Storage): Playbook | null {
  try {
    const text = read(AUTOSAVE_KEY, storage)
    if (text === null) return null
    const r = parsePlaybook(text)
    return r.ok ? r.playbook : null
  } catch {
    return null
  }
}

/** Best-effort save. Never throws. */
export function saveAutosave(p: Playbook, storage?: Storage): void {
  try {
    write(AUTOSAVE_KEY, serializePlaybook(p), storage)
  } catch {
    /* serialisation of a malformed in-memory playbook must not crash the editor */
  }
}

/**
 * Stored prefs, validated against the case: an unknown scenario id falls back to the first scenario,
 * because simulate() throws on an unknown id.
 */
export function loadPrefs(c: CaseFile, storage?: Storage): Prefs {
  const fallback: Prefs = { scenarioId: c.scenarios[0].id, paletteOpen: false }
  try {
    const text = read(PREFS_KEY, storage)
    if (text === null) return fallback
    const raw: unknown = JSON.parse(text)
    if (typeof raw !== 'object' || raw === null) return fallback
    const o = raw as Record<string, unknown>
    const scenarioId = typeof o.scenarioId === 'string' && c.scenarios.some((s) => s.id === o.scenarioId)
      ? o.scenarioId : fallback.scenarioId
    const paletteOpen = typeof o.paletteOpen === 'boolean' ? o.paletteOpen : fallback.paletteOpen
    return { scenarioId, paletteOpen }
  } catch {
    return fallback
  }
}

export function savePrefs(p: Prefs, storage?: Storage): void {
  write(PREFS_KEY, JSON.stringify({ scenarioId: p.scenarioId, paletteOpen: p.paletteOpen }), storage)
}
