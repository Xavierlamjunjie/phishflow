// The File menu's actions: Save (playbook JSON), Load (a .json file, parsed as untrusted input) and Export SOP
// (Markdown). Downloads go through a temporary object URL; nothing leaves the machine.
import { toast } from 'sonner'
import { parsePlaybook, serializePlaybook } from '@/domain/playbookIO'
import { playbookToSop } from '@/domain/sop'
import type { Playbook } from '@/domain/types'
import { useAppStore } from '@/state/store'

/** A playbook file over this size is refused before it is read (a real playbook is a few kilobytes). */
export const MAX_LOAD_BYTES = 1_000_000

/** File-name stem for a playbook: lowercase ASCII words joined by hyphens, "playbook" when nothing is left. */
export function playbookSlug(name: string): string {
  const slug = name
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 60).replace(/-+$/, '')
  return slug || 'playbook'
}

export const playbookFileName = (p: Playbook) => `${playbookSlug(p.name)}.playbook.json`
export const sopFileName = (p: Playbook) => `${playbookSlug(p.name)}-sop.md`

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Revoke after the click has been handled, so the download has started.
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/** Commit an open inline edit (the playbook name commits on blur) so the file holds what is on screen. */
function commitActiveField() {
  const el = document.activeElement
  if (el instanceof HTMLElement && el !== document.body) el.blur()
}

export function savePlaybookFile() {
  commitActiveField()
  const p = useAppStore.getState().playbook
  const name = playbookFileName(p)
  download(name, serializePlaybook(p), 'application/json')
  toast.success(`Saved ${name}`, { id: 'file' })
}

export function exportSopFile() {
  commitActiveField()
  const p = useAppStore.getState().playbook
  const name = sopFileName(p)
  download(name, playbookToSop(p), 'text/markdown')
  toast.success(`Exported ${name}`, { id: 'file' })
}

/**
 * Load a playbook from text. A file that does not parse leaves the current playbook untouched and says why; one
 * that parses replaces it as an undoable edit and clears the replay. Graph problems (no entry, a cycle) are left
 * to the replay, which names them.
 */
export function loadPlaybookText(text: string, fileName: string): boolean {
  const r = parsePlaybook(text)
  if (!r.ok) {
    toast.error(`Couldn't load ${fileName}`, { id: 'file', duration: 10_000, description: `${r.error}. The playbook on the canvas is unchanged.` })
    return false
  }
  const { loadPlaybook } = useAppStore.getState()
  loadPlaybook(r.playbook)
  // M3: the toast's Undo undoes this load only while nothing else has changed the history since.
  const after = useAppStore.getState().playbook
  toast.success(`Loaded ${r.playbook.name}`, { id: 'file', action: { label: 'Undo', onClick: () => { useAppStore.getState().undoIf(after) } } })
  return true
}

export async function loadPlaybookFile(file: File): Promise<boolean> {
  if (file.size > MAX_LOAD_BYTES) {
    toast.error(`Couldn't load ${file.name}`, { id: 'file', duration: 10_000,
      description: `The file is ${Math.round(file.size / 1000)} kB; a playbook file is at most ${MAX_LOAD_BYTES / 1000} kB. The playbook on the canvas is unchanged.` })
    return false
  }
  let text: string
  try {
    text = await file.text()
  } catch {
    toast.error(`Couldn't read ${file.name}`, { id: 'file', description: 'The playbook on the canvas is unchanged.' })
    return false
  }
  return loadPlaybookText(text, file.name)
}
