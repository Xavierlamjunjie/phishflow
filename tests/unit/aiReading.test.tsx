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

describe('a second AI node reusing the same reading shows its effective contribution: adds 0', () => {
  // Header and URL checks off, AI threshold 0.5, and a second AI node between the first and the verdict. The engine
  // counts the 0.60 phishing reading once, so the verdict uses 0.60 (Suspicious), not 0.84 (Malicious).
  const twoAi = (): Playbook => {
    const p = structuredClone(PB)
    for (const n of p.nodes) {
      if (n.id === 'headers' || n.id === 'urls') for (const k of Object.keys(n.config)) n.config[k] = false
      if (n.id === 'ai') n.config.threshold = 0.5
    }
    const ai = p.nodes.find((n) => n.id === 'ai')!
    p.nodes.push({ ...structuredClone(ai), id: 'ai2', label: 'AI triage 2', position: { x: 0, y: 260 } })
    p.edges.find((e) => e.id === 'e-ai-verdict')!.target = 'ai2'
    p.edges.push({ id: 'e-ai2-verdict', source: 'ai2', target: 'verdict' })
    return p
  }
  const reading = { ...AI, label: 'phishing' as const, score: 0.6 }
  const render = (selectedNodeId: string) => {
    const p = twoAi()
    const out = simulate(p, CASE, 'assume-breach', reading) as ReplayResult
    const html = renderToStaticMarkup(
      <Inspector playbook={p} caseFile={CASE} selectedNodeId={selectedNodeId} output={out} clock={200} complete />,
    )
    return { out, t: html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ') }
  }

  it('the replay result stores the effective contribution of each AI step', () => {
    const { out } = render('ai2')
    expect(out.nodeResults.verdict.verdict).toBe('suspicious')
    expect(out.nodeResults.ai.aiReading).toMatchObject({ counted: true, weight: 0.6 })
    expect(out.nodeResults.ai2.aiReading).toMatchObject({ counted: true, weight: 0, alreadyCountedBy: 'ai' })
    expect(out.nodeResults.ai2.evidence.map((e) => e.weight)).toEqual([0])
  })
  it('the second AI node reads "Already counted · adds 0", not a second 0.60 contribution', () => {
    const { t } = render('ai2')
    expect(t).toMatch(/Already counted by AI triage · adds 0/)
    expect(t).not.toMatch(/Counted at weight 0\.60/)
  })
  it('the first AI node still reads as counted at its weight', () => {
    expect(render('ai').t).toMatch(/Counted at weight 0\.60 \(threshold 0\.50 ?\)/)
  })
  it("the verdict's combined strength matches the engine: 0.60, not 0.84", () => {
    const { t } = render('verdict')
    expect(t).toMatch(/combined strength 0\.60/)
    expect(t).not.toMatch(/0\.84/)
  })
})
