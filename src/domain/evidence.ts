import type { Verdict } from './types'

/** Noisy-or: probability that at least one independent signal is right. Empty -> 0. */
export function combineEvidence(weights: number[]): number {
  return 1 - weights.reduce((p, w) => p * (1 - w), 1)
}

/** Weak evidence never yields a confident benign: benign needs strength < 0.1 and 2+ analyses. */
export function verdictFromStrength(strength: number, analysesRun: number): Verdict {
  if (strength >= 0.7) return 'malicious'
  if (strength < 0.1 && analysesRun >= 2) return 'benign'
  return 'suspicious'
}
