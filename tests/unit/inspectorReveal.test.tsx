// C1 (checkpoint 3): the inspector obeys the reveal rule. Nothing ahead of the case clock shows: no times for a
// step that has not started, no end time before it finishes (only "until T+n" while running), no countdown, lead
// time or "Controls applied" before the controls are live, no evidence from steps still running, no verdict or
// routing text before the step finishes.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import caseJson from '../../src/cases/podesta-2016.json'
import improved from '../../src/playbooks/improved-credential-phish.json'
import { simulate, type ReplayResult } from '../../src/domain/replay'
import type { CaseFile, Playbook } from '../../src/domain/types'
import { Inspector } from '../../src/ui/Inspector'
import { tagKey } from '../../src/ui/vocab'

const CASE = caseJson as unknown as CaseFile
const PB = improved as unknown as Playbook
const out = simulate(PB, CASE, 'assume-breach', CASE.cachedAi!)
if (!out.ok) throw new Error('shipped playbook must simulate')
const R = out as ReplayResult

/** Visible text of the inspector for a node at a clock (editor mode and read-only mode). */
function render(nodeId: string, clock: number, editable: boolean) {
  const html = renderToStaticMarkup(
    <Inspector playbook={PB} caseFile={CASE} selectedNodeId={nodeId} output={R} clock={clock} complete={false}
      {...(editable ? { onUpdate: () => {} } : {})} />,
  )
  return { html, text: html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ') }
}

const RESULT = /data-testid="result-status"/
const VERDICT_WORDS = /reached the user|Verdict follows evidence|recorded error|Routed|Too late to prevent|too late/i
const EVIDENCE_COUNT = /\d+ items/
const LEAD = /Control lead time/
const APPLIED = /Controls applied/
const TIME = /T\+\d/

describe.each([true, false])('C1 reveal rule in the inspector (editable=%s), improved / assume breach', (editable) => {
  it('T+000: no times, verdicts, evidence counts, lead times or "Controls applied" for any node', () => {
    for (const n of PB.nodes) {
      const { html, text } = render(n.id, 0, editable)
      expect(text, n.id).not.toMatch(TIME)
      expect(html, n.id).not.toMatch(RESULT)
      expect(text, n.id).not.toMatch(VERDICT_WORDS)
      expect(text, n.id).not.toMatch(EVIDENCE_COUNT)
      expect(text, n.id).not.toMatch(LEAD)
      expect(text, n.id).not.toMatch(APPLIED)
      expect(html, n.id).not.toMatch(/data-testid="evidence-item"/)
      expect(html, n.id).not.toMatch(/data-measure="countdown"/)
    }
  })

  it('T+050: only finished nodes show results; waiting nodes show no times; evidence only from finished steps', () => {
    for (const n of PB.nodes) {
      const r = R.nodeResults[n.id]
      const { html, text } = render(n.id, 50, editable)
      const finished = r.endMin !== null && r.endMin <= 50
      if (finished) {
        expect(html, n.id).toMatch(RESULT)
        continue
      }
      expect(html, n.id).not.toMatch(RESULT)
      expect(text, n.id).not.toMatch(VERDICT_WORDS)
      expect(text, n.id).not.toMatch(LEAD)
      expect(text, n.id).not.toMatch(APPLIED)
      expect(html, n.id).not.toMatch(/data-measure="countdown"/)
      if (r.startMin === null || r.startMin > 50) expect(text, n.id).not.toMatch(TIME)
      else expect(text, n.id).toMatch(/until T\+60/) // URL analysis is running
    }
    // Containment's evidence: header analysis finished at T+50 (2 items: SPF and DMARC fail; the display-name
    // mismatch is unverified on this case, so it is no finding); URL analysis and AI triage have not.
    expect(render('contain', 50, editable).text).toMatch(/\b2 items\b/)
    expect(render('verdict', 50, editable).text).toMatch(/\b2 items\b/)
    // URL analysis is running: none of its findings show.
    expect(render('urls', 50, editable).html).not.toMatch(/data-testid="evidence-item"/)
  })

  it('T+101: Containment is running until T+102, with no lead time and no "Controls applied" yet', () => {
    const { text } = render('contain', 101, editable)
    expect(text).toMatch(/until T\+102/)
    expect(text).not.toMatch(LEAD)
    expect(text).not.toMatch(APPLIED)
    expect(text).not.toMatch(/Live since/)
    expect(text).not.toMatch(/before these controls/)
    // The verdict has finished by now: its result and evidence are revealed. It is a correct verdict that reached
    // nobody by itself (Fix 1), so it is Caught and never claims to have reached the user.
    const v = render('verdict', 101, editable).text
    expect(v).toMatch(/Caught Malicious/)
    expect(v).not.toMatch(/reached the user/)
    expect(v).toMatch(/\b6 items\b/)
  })

  it('T+105: Containment is live and pending; lead time and "Controls applied" appear', () => {
    const { text } = render('contain', 105, editable)
    expect(text).toMatch(/Controls applied/)
    expect(text).toMatch(/Control lead time: 18 min/)
  })
})

describe('I5: duplicate ATT&CK tags never collide as React keys', () => {
  it('tagKey (used by the node and the inspector chips) is unique for a repeated tag', () => {
    const tags = ['T1566.002', 'T1078', 'T1566.002']
    expect(new Set(tags.map(tagKey)).size).toBe(tags.length)
    expect(tagKey('T1078', 1)).toBe('1-T1078')
  })
})

describe('C1 wording: an empty evidence list after the verdict has finished', () => {
  it('2016 workflow, verdict finished with no analysis before it: says none ran, not "yet"', async () => {
    const actual = (await import('../../src/playbooks/actual-2016.json')).default as unknown as Playbook
    const R2 = simulate(actual, CASE, 'historical', CASE.cachedAi!) as ReplayResult
    const html = renderToStaticMarkup(<Inspector playbook={actual} caseFile={CASE} selectedNodeId="verdict" output={R2} clock={60} complete={false} />)
    const text = html.replace(/<[^>]+>/g, ' ')
    expect(text).toMatch(/No analysis step produced evidence/)
    expect(text).not.toMatch(/No evidence yet/)
    // Before it finishes, it is "yet".
    const early = renderToStaticMarkup(<Inspector playbook={actual} caseFile={CASE} selectedNodeId="verdict" output={R2} clock={50} complete={false} />)
    expect(early).toMatch(/No evidence yet/)
  })
})
