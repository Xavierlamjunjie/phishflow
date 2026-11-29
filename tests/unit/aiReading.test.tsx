// Fix 2: the AI triage inspector keeps three things apart: what the AI said (label and score), whether that counted as
// evidence (the threshold), and whether it agreed with the case's ground truth. It makes no accuracy claim.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import caseJson from '../../src/cases/podesta-2016.json'
import improved from '../../src/playbooks/improved-credential-phish.json'
import { simulate, type ReplayResult } from '../../src/domain/replay'
import type { CaseFile, Playbook, TriageResult } from '../../src/domain/types'
import { Inspector } from '../../src/ui/Inspector'

const CASE = caseJson as unknown as CaseFile
const PB = improved as unknown as Playbook
const AI = CASE.cachedAi!

function aiInspector(caseFile: CaseFile, ai: TriageResult, clock: number) {
  const out = simulate(PB, caseFile, 'assume-breach', ai)
  if (!out.ok) throw new Error('must simulate')
  const html = renderToStaticMarkup(
    <Inspector playbook={PB} caseFile={caseFile} selectedNodeId="ai" output={out as ReplayResult} clock={clock} complete={false} />,
  )
  return html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ')
}

describe('AI triage inspector: label, threshold and agreement are separate facts (Fix 2)', () => {
  it('a phishing label below the threshold reads as not counted, while still agreeing with the case', () => {
    const t = aiInspector(CASE, { ...AI, score: 0.6 }, 70)
    expect(t).toMatch(/AI said phishing 0\.60/)
    expect(t).toMatch(/Not counted: below the 0\.70 threshold, weight 0/)
    expect(t).toMatch(/Agrees with the case \(malicious\)/)
  })
  it('above the threshold the label counts at its score', () => {
    const t = aiInspector(CASE, AI, 70)
    expect(t).toMatch(/Counted at weight 0\.98 \(threshold 0\.70 ?\)/)
  })
  it('a benign example shows a false positive, never a Caught', () => {
    const benign = { ...CASE, groundTruth: 'benign' as const }
    const t = aiInspector(benign, { ...AI, score: 0.9 }, 70)
    expect(t).toMatch(/False positive: the case is benign/)
    expect(t).not.toMatch(/\bCaught\b/)
  })
  it('says one case is not a measure of accuracy, and never quotes an accuracy figure', () => {
    const t = aiInspector(CASE, AI, 70)
    expect(t).toMatch(/One case, one reading: not a measure of the AI's accuracy\./)
    expect(t).not.toMatch(/\d+\s?%|accurate in|accuracy of \d/i)
  })
  it('reveal rule: nothing of the reading shows before the step finishes', () => {
    const t = aiInspector(CASE, { ...AI, score: 0.6 }, 61)
    expect(t).not.toMatch(/AI said|Not counted|Counted at|Agrees with the case|False positive/)
  })
})
