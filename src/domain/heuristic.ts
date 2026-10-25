import type { CaseEmail, TriageResult } from './types'
import { combineEvidence } from './evidence'

const SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd']
const BRANDS = [
  { name: 'google', domain: 'google.com' },
  { name: 'microsoft', domain: 'microsoft.com' },
  { name: 'apple', domain: 'apple.com' },
  { name: 'paypal', domain: 'paypal.com' },
]
const URGENCY = ['immediately', 'urgent', 'someone has your password', 'suspended', 'within 24 hours']
const CREDENTIAL = ['password', 'sign in', 'verify your account']

function hostOf(url: string): string | null {
  try {
    return new URL(url.includes('://') ? url : `https://${url}`).hostname.toLowerCase()
  } catch {
    return null
  }
}

const onDomain = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`)

function isLookalike(host: string): boolean {
  return BRANDS.some(b => !onDomain(host, b.domain) && host.includes(b.name))
}

/** Offline heuristic triage from email content only. */
export function scoreEmail(email: CaseEmail): TriageResult {
  const fired: Array<{ w: number; reason: string; link?: boolean }> = []
  const add = (w: number, reason: string, link = false) => fired.push({ w, reason, link })

  if (email.auth.spf.value === 'fail') add(0.3, 'SPF check failed: the sending server is not authorised for this domain.')
  if (email.auth.dkim.value === 'fail') add(0.25, 'DKIM check failed: the message signature is invalid.')
  if (email.auth.dmarc.value === 'fail') add(0.3, 'DMARC check failed: the message does not align with the sender domain policy.')

  let shortener = false, mismatch = false, lookalike: string | null = null
  for (const link of email.links) {
    const hrefHost = hostOf(link.href.value)
    const hosts = [hrefHost, link.expandedHref ? hostOf(link.expandedHref.value) : null]
      .filter((h): h is string => !!h)
    if (hrefHost && SHORTENERS.some(s => onDomain(hrefHost, s))) shortener = true
    const textHost = /^\S+\.\S+$/.test(link.text.trim()) ? hostOf(link.text.trim()) : null
    if (textHost && hosts.length && !hosts.includes(textHost)) mismatch = true
    const bad = hosts.find(isLookalike)
    if (bad && !lookalike) lookalike = bad
  }
  if (shortener) add(0.25, 'A link uses a URL shortener, which hides the real destination.', true)
  if (mismatch) add(0.3, 'Link text shows a different host than where the link actually goes.', true)
  if (lookalike) add(0.6, `A link points to a lookalike host (${lookalike}) that imitates a trusted brand.`, true)

  const text = `${email.subject.value} ${email.body.value}`.toLowerCase()
  if (URGENCY.some(k => text.includes(k))) add(0.2, 'The message uses urgent or threatening language to rush the reader.')
  if (CREDENTIAL.some(k => text.includes(k))) add(0.2, 'The message asks the reader to sign in or provide credentials.')

  const score = combineEvidence(fired.map(s => s.w))
  const label = score >= 0.7 ? 'phishing' : score >= 0.4 ? 'suspicious' : 'benign'
  return {
    label, score,
    reasons: fired.map(s => s.reason),
    attackTags: fired.some(s => s.link) ? ['T1566.002'] : [],
    provider: 'heuristic',
  }
}
