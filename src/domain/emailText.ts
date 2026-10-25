import type { CaseEmail } from './types'

/** Canonical plain-text rendering of an email, sent to the bridge for triage. */
export function emailToText(email: CaseEmail): string {
  const lines: string[] = [`From: ${email.from.value}`]
  if (email.replyTo) lines.push(`Reply-To: ${email.replyTo.value}`)
  if (email.returnPath) lines.push(`Return-Path: ${email.returnPath.value}`)
  lines.push(`Subject: ${email.subject.value}`)
  lines.push(`Authentication-Results: spf=${email.auth.spf.value}; dkim=${email.auth.dkim.value}; dmarc=${email.auth.dmarc.value}`)
  lines.push('', email.body.value, '', 'Links:')
  for (const l of email.links) {
    lines.push(`${l.text} <${l.href.value}>` + (l.expandedHref ? ` → ${l.expandedHref.value}` : ''))
  }
  return lines.join('\n')
}
