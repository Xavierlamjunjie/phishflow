/** Noisy-or: probability that at least one independent signal is right. Empty -> 0. */
export function combineEvidence(weights: number[]): number {
  return 1 - weights.reduce((p, w) => p * (1 - w), 1)
}
