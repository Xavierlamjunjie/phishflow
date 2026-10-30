import { afterEach, describe, expect, it, vi } from 'vitest'
import improved from '../../src/playbooks/improved-credential-phish.json'
import caseJson from '../../src/cases/podesta-2016.json'
import { AUTOSAVE_KEY, PREFS_KEY, loadAutosave, loadPrefs, saveAutosave, savePrefs } from '../../src/state/autosave'
import { serializePlaybook } from '../../src/domain/playbookIO'
import type { CaseFile, Playbook } from '../../src/domain/types'

const base = () => structuredClone(improved) as unknown as Playbook
const CASE = caseJson as unknown as CaseFile

/** In-memory Storage for tests. */
function memory(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init))
  return {
    get length() { return m.size },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => { m.delete(k) },
    setItem: (k, v) => { m.set(k, String(v)) },
  }
}
const throwing = (): Storage => ({
  ...memory(),
  getItem: () => { throw new Error('SecurityError: storage blocked') },
  setItem: () => { throw new Error('QuotaExceededError') },
})

afterEach(() => { vi.unstubAllGlobals() })

describe('loadAutosave', () => {
  it('returns null when the storage throws', () => {
    expect(loadAutosave(throwing())).toBeNull()
  })
  it('returns null when the localStorage getter itself throws', () => {
    const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked') } })
    try {
      expect(loadAutosave()).toBeNull()
    } finally {
      if (desc) Object.defineProperty(globalThis, 'localStorage', desc)
      else delete (globalThis as { localStorage?: Storage }).localStorage
    }
  })
  it('returns null for invalid JSON', () => {
    expect(loadAutosave(memory({ [AUTOSAVE_KEY]: '{not json' }))).toBeNull()
  })
  it('returns null for an unknown node kind', () => {
    const p = base() as unknown as { nodes: Array<{ kind: string }> }
    p.nodes[0].kind = 'teleport'
    expect(loadAutosave(memory({ [AUTOSAVE_KEY]: JSON.stringify(p) }))).toBeNull()
  })
  it('returns null when nothing is stored', () => {
    expect(loadAutosave(memory())).toBeNull()
  })
  it('returns the playbook for valid data', () => {
    expect(loadAutosave(memory({ [AUTOSAVE_KEY]: serializePlaybook(base()) }))).toEqual(base())
  })
})

describe('saveAutosave', () => {
  it('round-trips through loadAutosave under the v1 key', () => {
    const s = memory()
    saveAutosave(base(), s)
    expect(AUTOSAVE_KEY).toBe('phishflow.autosave.v1')
    expect(s.getItem(AUTOSAVE_KEY)).not.toBeNull()
    expect(loadAutosave(s)).toEqual(base())
  })
  it('never throws, even when the storage does', () => {
    expect(() => saveAutosave(base(), throwing())).not.toThrow()
  })
  it('never throws when there is no localStorage at all', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(() => saveAutosave(base())).not.toThrow()
    expect(loadAutosave()).toBeNull()
  })
})

describe('prefs', () => {
  it('falls back to the first scenario for an unknown stored scenario id', () => {
    const s = memory({ [PREFS_KEY]: JSON.stringify({ scenarioId: 'no-such-scenario', paletteOpen: true }) })
    expect(loadPrefs(CASE, s)).toEqual({ scenarioId: CASE.scenarios[0].id, paletteOpen: true })
  })
  it('keeps a valid stored scenario id', () => {
    const s = memory()
    savePrefs({ scenarioId: 'assume-breach', paletteOpen: false }, s)
    expect(loadPrefs(CASE, s)).toEqual({ scenarioId: 'assume-breach', paletteOpen: false })
  })
  it('returns defaults for corrupt or blocked prefs, and saving never throws', () => {
    const d = { scenarioId: CASE.scenarios[0].id, paletteOpen: false }
    expect(loadPrefs(CASE, memory({ [PREFS_KEY]: '][' }))).toEqual(d)
    expect(loadPrefs(CASE, memory({ [PREFS_KEY]: JSON.stringify({ scenarioId: 7, paletteOpen: 'yes' }) }))).toEqual(d)
    expect(loadPrefs(CASE, throwing())).toEqual(d)
    expect(() => savePrefs(d, throwing())).not.toThrow()
  })
})
