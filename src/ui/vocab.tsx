// Shared visual vocabulary for the editor and the ?layout preview: phases, statuses, kind icons, node geometry,
// node codes and the node summary line. Extracted from LayoutPreview so both render from one source.
import type { ComponentType } from 'react'
import {
  CircleDashed, CircleMinus, ClockAlert, FileSearch, Gauge, Inbox, Link2, LockKeyhole, Megaphone, NotebookPen,
  ShieldCheck, ShieldX, Split, UserCheck, type LucideProps,
} from 'lucide-react'
import { NODE_TYPES, type NodeTypeDef } from '@/domain/nodeTypes'
import type { NodeResult } from '@/domain/replay'
import type { NistPhase, NodeKind, NodeStatus, PlaybookNode, TriageResult } from '@/domain/types'

export type Icon = ComponentType<LucideProps>

export const PHASE: Record<NistPhase, { short: string; full: string; code: string; css: string }> = {
  'detection-analysis': { short: 'Detection & Analysis', full: 'Detection & Analysis', code: 'DA', css: 'da' },
  'containment-eradication-recovery': { short: 'Containment & Recovery', full: 'Containment, Eradication & Recovery', code: 'CER', css: 'cer' },
  'post-incident': { short: 'Post-Incident', full: 'Post-Incident Activity', code: 'PI', css: 'pi' },
}
export const STATUS: Record<NodeStatus, { label: string; icon: Icon; css: string }> = {
  caught: { label: 'Caught', icon: ShieldCheck, css: 'caught' },
  neutral: { label: 'Neutral', icon: CircleMinus, css: 'neutral' },
  missed: { label: 'Missed', icon: ShieldX, css: 'missed' },
  'too-late': { label: 'Too late', icon: ClockAlert, css: 'too-late' },
  'not-reached': { label: 'Not reached', icon: CircleDashed, css: 'not-reached' },
}
export const KIND_ICON: Record<NodeKind, Icon> = {
  reportIntake: Inbox, headerAnalysis: FileSearch, urlAnalysis: Link2, aiTriage: Gauge, humanVerdict: UserCheck,
  decision: Split, containment: LockKeyhole, userNotification: Megaphone, lessonsLearned: NotebookPen,
}

export const PHASE_ORDER: NistPhase[] = ['detection-analysis', 'containment-eradication-recovery', 'post-incident']
export const KINDS_BY_PHASE: Array<{ ph: NistPhase; kinds: NodeTypeDef[] }> =
  PHASE_ORDER.map((ph) => ({ ph, kinds: Object.values(NODE_TYPES).filter((d) => d.phase === ph) }))

export const isNodeKind = (k: unknown): k is NodeKind =>
  typeof k === 'string' && Object.prototype.hasOwnProperty.call(NODE_TYPES, k)

/** Band-label type: 11px semibold, condensed, uppercase, tracked. */
export const bandLabel = 'text-2xs font-semibold uppercase tracking-[var(--pf-tracking-label)] [font-stretch:var(--pf-stretch-condensed)]'

/** I5: React key for an ATT&CK tag chip; the index keeps a repeated tag (in memory) from colliding. */
export const tagKey = (tag: string, i: number) => `${i}-${tag}`

export const t = (m: number) => `T+${m}`
export const t3 = (m: number) => `T+${String(Math.max(0, m)).padStart(3, '0')}`
export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)

/** Short scenario names for the selector and the strip; the full label is the tooltip. */
export const scenarioShort = (id: string, label: string) =>
  id === 'assume-breach' ? 'Assume breach' : id === 'historical' ? 'Historical' : label.replace(/:.*/, '')

/* ---------- node geometry (DESIGN.md: fixed 216x124 cells) ---------- */

export const NODE_W = 216
export const NODE_H = 124
/** Side handles sit level with the title row, so edges along a row run straight. */
export const HANDLE_Y = 38
/** Decision ports: Malicious and Benign leave from the bottom, Suspicious from the right. */
export const PORT_X = { malicious: 40, benign: 176 }
/** Snap grid = the canvas dot pattern (DESIGN.md: 16px). */
export const GRID = 16
/** How far a not-taken branch steps outside the grid (--pf-edge-detour). */
export const EDGE_DETOUR = 12

/** Stable node codes (DA-01, CER-02, ...) numbered per phase in playbook order. */
export function nodeCodes(nodes: PlaybookNode[]): Record<string, string> {
  const counters: Record<string, number> = {}
  const out: Record<string, string> = {}
  for (const n of nodes) {
    const c = PHASE[NODE_TYPES[n.kind].phase].code
    counters[c] = (counters[c] ?? 0) + 1
    out[n.id] = `${c}-${String(counters[c]).padStart(2, '0')}`
  }
  return out
}

/* ---------- node summary line (<= 34 chars: what the node checks or, once revealed, decided) ---------- */

/** DESIGN.md: the node summary line is written to fit, at most 34 characters (216px node, 12px text). */
export const SUMMARY_MAX = 34

/**
 * The first variant whose present parts fit the summary line, joined by " · " with the first letter capitalised.
 * Absent parts (null) are dropped, so a missing finding never leaves a gap. Variants go from fullest to tightest;
 * the tightest is used if none fits.
 */
export function fitSummary(variants: Array<Array<string | null>>): string {
  const lines = variants.map((v) => cap(v.filter((x): x is string => !!x).join(' · ')))
  return lines.find((l) => l.length <= SUMMARY_MAX) ?? lines[lines.length - 1]
}

export const verdictMode = (n: PlaybookNode) =>
  `${n.config.verdictInput === 'free-text' ? 'Free text' : 'Forced choice'} · ${n.config.twoPersonApproval === true ? '2 approvers' : '1 approver'}`

export const providerName = (ai: TriageResult) =>
  ai.provider === 'cached' ? 'Cached' : ai.provider === 'heuristic' ? 'Heuristic' : 'Claude Code'

export interface SummaryContext {
  /** The node's replay result, when a replay exists. */
  result?: NodeResult
  /** The node has finished on the case clock (its findings may be shown). */
  done: boolean
  /** The AI triage the replay used, or the one it will use. Null: not known yet. */
  ai: TriageResult | null
  /** Decision only: label of the node the taken branch routed to. */
  routedTo?: string
}

export function nodeSummary(n: PlaybookNode, ctx: SummaryContext): string {
  const r = ctx.result
  const done = ctx.done && r !== undefined
  switch (n.kind) {
    case 'reportIntake': return n.config.channel === 'report-button' ? 'User report via report button' : 'Forwarded to IT'
    case 'headerAnalysis': {
      if (!done) return 'Checks SPF · DKIM · DMARC · spoof'
      // Built only from the findings present (I3): auth failures, then a display-name spoof, then Reply-To.
      const auth = r.evidence.map((e) => /^(SPF|DKIM|DMARC) fail$/.exec(e.text)?.[1]).filter((x): x is string => !!x)
      const spoof = r.evidence.some((e) => e.text.startsWith('Display name'))
      const reply = r.evidence.some((e) => e.text.startsWith('Reply-To'))
      if (!auth.length && !spoof && !reply) return 'No header findings'
      const variant = (authSep: string, spoofWord: string, replyWord: string) => [
        auth.length ? `${auth.join(authSep)} fail` : null, spoof ? spoofWord : null, reply ? replyWord : null]
      return fitSummary([
        variant(' + ', 'name spoof', auth.length || spoof ? 'reply-to' : 'reply-to mismatch'),
        variant('/', 'spoof', 'reply-to'),
        [auth.length ? `${auth.length} auth fails` : null, spoof ? 'spoof' : null, reply ? 'reply-to' : null],
      ])
    }
    case 'urlAnalysis': {
      if (!done) return 'Expand · lookalike · sandbox'
      // Built only from the findings present (I3); the lookalike's TLD comes from the finding itself.
      const has = (prefix: string) => r.evidence.some((e) => e.text.startsWith(prefix))
      const look = r.evidence.find((e) => e.text.startsWith('Lookalike domain'))
      const domain = look ? look.text.replace(/^Lookalike domain:?\s*/, '') : ''
      const tld = /\.[a-z0-9-]+$/i.exec(domain)?.[0]
      const short = has('Link uses a URL shortener')
      const harvest = has('Sandbox detonation found a credential harvest')
      if (!short && !look && !harvest) return r.evidence.length ? `${r.evidence.length} URL findings` : 'No URL findings'
      const lookalike = look ? (tld ? `lookalike ${tld}` : 'lookalike domain') : null
      return fitSummary([
        [short ? 'shortener' : null, lookalike, harvest ? 'harvest page' : null],
        [short ? 'redirect' : null, lookalike, harvest ? 'harvest' : null],
        [short ? 'shortener' : null, look ? 'lookalike' : null, harvest ? 'harvest' : null],
      ])
    }
    case 'aiTriage': {
      const ai = ctx.ai
      return ai ? `${providerName(ai)}${ai.model ? ` · ${ai.model}` : ''}` : 'Claude Code · cached fallback'
    }
    case 'humanVerdict': return verdictMode(n)
    case 'decision': {
      if (!done) return 'Routes on the human verdict'
      return ctx.routedTo ? `${r.note} → ${ctx.routedTo}` : r.note
    }
    case 'containment': {
      const short: Record<string, string> = { resetCredentials: 'reset', revokeSessions: 'revoke', enforceMfa: 'MFA', blockDomain: 'block', purgeEmail: 'purge' }
      const on = Object.keys(short).filter((k) => n.config[k] === true).map((k) => short[k])
      return on.length ? cap(on.join(', ')) : 'No controls enabled'
    }
    case 'userNotification':
      return `${n.config.notifyReporter === true ? 'Notify reporter' : 'No reporter notice'} · ${n.config.orgWideWarning === true ? 'org warning' : 'no org warning'}`
    case 'lessonsLearned': return 'Notes feed the SOP export'
  }
}

export function Glyph({ status, size = 13 }: { status: NodeStatus; size?: number }) {
  const S = STATUS[status]
  return <S.icon size={size} strokeWidth={2} className="shrink-0" style={{ color: `var(--pf-status-${S.css})` }} aria-hidden />
}
