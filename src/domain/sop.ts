import type { NistPhase, Playbook, PlaybookNode, Verdict } from './types'
import { NODE_TYPES } from './nodeTypes'
import { findEntry } from './graph'
import { effectiveDuration } from './evaluators'

const PHASE: Record<NistPhase, string> = {
  'detection-analysis': 'Detection and analysis',
  'containment-eradication-recovery': 'Containment, eradication and recovery',
  'post-incident': 'Post-incident activity',
}
const VERDICT_LABEL: Record<Verdict, string> = { malicious: 'Malicious', suspicious: 'Suspicious', benign: 'Benign' }
const ORDER: Verdict[] = ['malicious', 'suspicious', 'benign']

const yes = (v: unknown) => v === true
const list = (items: string[]) => (items.length ? items.join(', ') : 'none')
const picked = (c: PlaybookNode['config'], defs: Array<[string, string]>) =>
  defs.filter(([k]) => yes(c[k])).map(([, l]) => l)

/** Config as readable sentences. Unknown/extra keys are ignored. */
function configSentences(n: PlaybookNode): string[] {
  const c = n.config
  const out: string[] = []
  switch (n.kind) {
    case 'reportIntake':
      out.push(`Reports arrive via: ${String(c.channel ?? 'unspecified')}.`)
      break
    case 'headerAnalysis':
      out.push(`Checks: ${list(picked(c, [['checkSpf', 'SPF'], ['checkDkim', 'DKIM'], ['checkDmarc', 'DMARC'],
        ['checkDisplayName', 'display-name mismatch'], ['checkReplyTo', 'Reply-To mismatch']]))}.`)
      break
    case 'urlAnalysis':
      out.push(`Actions: ${list(picked(c, [['expandShorteners', 'expand URL shorteners'],
        ['lookalikeCheck', 'check for lookalike domains'], ['detonate', 'detonate in a sandbox']]))}.`)
      break
    case 'aiTriage':
      out.push(`Advisory only. Scores below ${String(c.threshold ?? 0.7)} add no evidence weight.`)
      break
    case 'humanVerdict':
      out.push(c.verdictInput === 'free-text'
        ? 'Verdict is entered as free text.'
        : 'Verdict must be chosen from: Malicious / Suspicious / Benign;')
      out.push(yes(c.twoPersonApproval) ? 'requires two approvers.' : 'needs a single approver.')
      break
    case 'containment':
      out.push(`Controls: ${list(picked(c, [['resetCredentials', 'reset credentials'],
        ['revokeSessions', 'revoke sessions'], ['enforceMfa', 'enforce MFA'], ['blockDomain', 'block the domain'],
        ['purgeEmail', 'purge the email']]))}.`)
      break
    case 'userNotification':
      out.push(yes(c.notifyReporter) ? 'Tells the reporter.' : 'Does not tell the reporter.')
      out.push(yes(c.orgWideWarning) ? 'Sends an organisation-wide warning.' : 'No organisation-wide warning.')
      break
    case 'lessonsLearned':
      if (typeof c.notes === 'string' && c.notes.trim()) out.push(`Notes: ${c.notes.trim()}`)
      break
    case 'decision':
      break
  }
  return out
}

/** Depth-first order from the entry, each node once. Branch edges are followed in malicious, suspicious, benign order. */
function walk(p: Playbook, entry: string): string[] {
  const ids = new Set(p.nodes.map((n) => n.id))
  const rank = (b?: Verdict) => (b ? ORDER.indexOf(b) : -1)
  const seen = new Set<string>()
  const order: string[] = []
  const visit = (id: string) => {
    if (seen.has(id) || !ids.has(id)) return
    seen.add(id); order.push(id)
    const out = p.edges.filter((e) => e.source === id).sort((a, b) => rank(a.branch) - rank(b.branch))
    for (const e of out) visit(e.target)
  }
  visit(entry)
  return order
}

export function playbookToSop(p: Playbook): string {
  const entry = findEntry(p)
  const lines: string[] = [`# ${p.name}`, '']
  let main: string[]
  let rest: string[] = []
  if (entry) {
    main = walk(p, entry)
    const inMain = new Set(main)
    rest = p.nodes.map((n) => n.id).filter((id) => !inMain.has(id))
  } else {
    lines.push('> Warning: this playbook has no single entry node, so steps are listed in the order they were created, not in walk order.', '')
    main = p.nodes.map((n) => n.id)
  }
  lines.push('Standard operating procedure for handling a reported phishing email, exported from PhishFlow.', '')

  const byId = new Map(p.nodes.map((n) => [n.id, n]))
  const stepNo = new Map(main.map((id, i) => [id, i + 1]))

  const render = (n: PlaybookNode, heading: string): void => {
    const def = NODE_TYPES[n.kind]
    lines.push(`## ${heading}`, '')
    lines.push(`- **Purpose:** ${def.description}`)
    lines.push(`- **NIST phase:** ${PHASE[def.phase]}`)
    lines.push(`- **ATT&CK:** ${list(n.attackTags)}`)
    const cfg = configSentences(n)
    if (cfg.length) lines.push(`- **Configuration:** ${cfg.join(' ')}`)
    lines.push(`- **Duration:** ${effectiveDuration(n)} min`)
    const groups = new Map<string, Verdict[]>()
    const plain: string[] = []
    for (const e of p.edges.filter((x) => x.source === n.id)) {
      const label = stepNo.has(e.target)
        ? `step ${stepNo.get(e.target)}`
        : `"${byId.get(e.target)?.label ?? e.target}" (not in the numbered steps)`
      if (e.branch) groups.set(label, [...(groups.get(label) ?? []), e.branch])
      else plain.push(label)
    }
    const branchLines: string[] = []
    const sorted = [...groups.entries()].sort(
      (a, b) => Math.min(...a[1].map((v) => ORDER.indexOf(v))) - Math.min(...b[1].map((v) => ORDER.indexOf(v))))
    for (const [label, vs] of sorted) {
      const names = [...vs].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((v) => VERDICT_LABEL[v])
      branchLines.push(`If ${names.join(' or ')} → ${label}`)
    }
    for (const label of plain) branchLines.push(`Next → ${label}`)
    if (branchLines.length) {
      lines.push('- **Branches:**')
      for (const b of branchLines) lines.push(`  - ${b}`)
    } else {
      lines.push('- **Branches:** end of procedure')
    }
    lines.push('')
  }

  main.forEach((id, i) => { const n = byId.get(id); if (n) render(n, `Step ${i + 1}: ${n.label}`) })
  if (rest.length) {
    lines.push('---', '', '# Unconnected steps', '',
      'These steps are not reachable from the entry node and are not part of the procedure above.', '')
    for (const id of rest) { const n = byId.get(id); if (n) render(n, n.label) }
  }
  return lines.join('\n')
}
