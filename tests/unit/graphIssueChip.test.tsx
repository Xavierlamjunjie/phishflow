// Checkpoint 3, M8: a node named by a graph issue keeps its red ring and also says so in words with an icon, so
// colour is never the only signal.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { NodeFooter } from '../../src/ui/PlaybookNodeView'

describe('M8: graph-issue chip', () => {
  it('a flagged node footer reads "Graph issue" with an icon instead of Waiting', () => {
    const html = renderToStaticMarkup(<NodeFooter look="waiting" flagged />)
    expect(html).toContain('Graph issue')
    expect(html).toMatch(/<svg[^>]*lucide/)
    expect(html).toContain('data-testid="graph-issue"')
    expect(html).not.toContain('Waiting')
  })
  it('an unflagged node is unchanged', () => {
    const html = renderToStaticMarkup(<NodeFooter look="waiting" />)
    expect(html).toContain('Waiting')
    expect(html).not.toContain('Graph issue')
  })
})
