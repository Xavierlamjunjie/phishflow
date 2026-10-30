// Ruling R27: idle stretches fast-forward. When no node is running and no event (attack or defence, or a node
// starting) falls within the next 5 case-minutes, the clock runs at 4x the current speed until 5 minutes before the
// next event. The clock stays continuous, no event is skipped, and every shipped playbook x scenario replays in
// at most 35 s at 1x.
import { beforeEach, describe, expect, it } from 'vitest'
import caseJson from '../../src/cases/podesta-2016.json'
import improved from '../../src/playbooks/improved-credential-phish.json'
import actual from '../../src/playbooks/actual-2016.json'
import { simulate, type ReplayResult } from '../../src/domain/replay'
import type { CaseFile, Playbook } from '../../src/domain/types'
import { CLOCK_RATE_MIN_PER_S, FAST_FORWARD, FAST_FORWARD_LEAD_MIN, advanceReplayClock, replayEnd, useAppStore, type Speed } from '../../src/state/store'

const CASE = caseJson as unknown as CaseFile
const PLAYBOOKS = { improved, actual } as unknown as Record<string, Playbook>
const SCENARIOS = ['historical', 'assume-breach']
const sim = (p: Playbook, sc: string) => simulate(p, CASE, sc, CASE.cachedAi!) as ReplayResult

/** Play a replay to the end with fixed frames; the real time it took and every clock value seen. */
function play(R: ReplayResult, speed: Speed, frameMs = 1000 / 60) {
  const end = replayEnd(R)
  let clock = 0, ms = 0
  const seen = [0]
  while (clock < end && ms < 600_000) {
    clock = advanceReplayClock(R, clock, frameMs, speed)
    ms += frameMs
    seen.push(clock)
  }
  return { seconds: ms / 1000, seen, end }
}
/** Event times plus node start times: the moments a fast-forward must stop short of. */
const marks = (R: ReplayResult) => [...new Set([...R.events.map((e) => e.tMin),
  ...Object.values(R.nodeResults).flatMap((r) => (r.startMin === null ? [] : [r.startMin]))])].sort((a, b) => a - b)

beforeEach(() => useAppStore.setState(useAppStore.getInitialState(), true))

describe('R27: fast-forward idle stretches', () => {
  it('constants: 4x the current speed, stopping 5 case-minutes short of the next event', () => {
    expect(FAST_FORWARD).toBe(4)
    expect(FAST_FORWARD_LEAD_MIN).toBe(5)
  })

  it.each(Object.keys(PLAYBOOKS).flatMap((p) => SCENARIOS.map((s) => [p, s] as const)))('%s / %s replays in <= 35 s at 1x', (p, sc) => {
    const R = sim(PLAYBOOKS[p], sc)
    const { seconds, end } = play(R, 1)
    console.log(`R27 measured ${p} / ${sc}: end T+${end}, ${seconds.toFixed(2)} s at 1x`)
    expect(seconds).toBeLessThanOrEqual(35)
    expect(seconds).toBeGreaterThan(10) // still a race to watch, not a jump to the end
  })

  it('no event is skipped: every mark is crossed at 1x, and within 5 minutes before it the clock runs at 1x', () => {
    for (const p of Object.values(PLAYBOOKS)) for (const sc of SCENARIOS) {
      const R = sim(p, sc)
      const frame = 1000 / 60
      const { seen } = play(R, 2, frame)
      const normalStep = (frame / 1000) * CLOCK_RATE_MIN_PER_S * 2
      for (let i = 1; i < seen.length; i++) {
        const [a, b] = [seen[i - 1], seen[i]]
        expect(b).toBeGreaterThanOrEqual(a) // continuous and monotonic
        for (const m of marks(R)) {
          // A frame inside the last 5 minutes before a mark advances at the normal rate...
          if (b < m && m - a <= FAST_FORWARD_LEAD_MIN) expect(b - a).toBeLessThanOrEqual(normalStep + 1e-9)
          // ...so the frame that crosses a mark starts at most one normal step before it (nothing jumps it).
          if (a < m && b >= m) expect(m - a).toBeLessThanOrEqual(normalStep + 1e-9)
        }
      }
    }
  })

  it('a running node is never fast-forwarded', () => {
    const R = sim(PLAYBOOKS.improved, 'assume-breach')
    // The human verdict runs T+62 to T+87: one second at 1x moves the clock exactly 4 minutes.
    expect(advanceReplayClock(R, 70, 1000, 1)).toBeCloseTo(74)
  })

  it('an idle stretch runs at 4x: improved / assume breach, T+12 to T+35 (intake starts at T+40)', () => {
    const R = sim(PLAYBOOKS.improved, 'assume-breach')
    // 23 minutes at 16 min/s takes 1.4375 s; then the clock is at T+35 and runs at 1x.
    expect(advanceReplayClock(R, 12, 1437.5, 1)).toBeCloseTo(35)
    expect(advanceReplayClock(R, 35, 1000, 1)).toBeCloseTo(39)
  })

  it('the store tick uses it', async () => {
    useAppStore.getState().setScenario('assume-breach')
    await useAppStore.getState().runReplay()
    useAppStore.setState({ replay: { ...useAppStore.getState().replay, clockMin: 12 } })
    useAppStore.getState().tick(1437.5)
    expect(useAppStore.getState().replay.clockMin).toBeCloseTo(35)
  })
})
