// Shared output-contract check. No Node imports: the browser imports this file too.
import type { TriageResult } from '../src/domain/types';

const LABELS = ['phishing', 'suspicious', 'benign'] as const;
const isStringArray = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');

export function validateTriage(
  x: unknown,
): { ok: true; value: Omit<TriageResult, 'provider' | 'model'> } | { ok: false; error: string } {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return { ok: false, error: 'triage is not an object' };
  const o = x as Record<string, unknown>;
  if (typeof o.label !== 'string' || !(LABELS as readonly string[]).includes(o.label)) return { ok: false, error: 'invalid label' };
  if (typeof o.score !== 'number' || !Number.isFinite(o.score)) return { ok: false, error: 'score must be a finite number' };
  if (!isStringArray(o.reasons)) return { ok: false, error: 'reasons must be string[]' };
  if (!isStringArray(o.attackTags)) return { ok: false, error: 'attackTags must be string[]' };
  return {
    ok: true,
    value: {
      label: o.label as TriageResult['label'],
      score: Math.min(1, Math.max(0, o.score)),
      reasons: o.reasons,
      attackTags: o.attackTags,
    },
  };
}
