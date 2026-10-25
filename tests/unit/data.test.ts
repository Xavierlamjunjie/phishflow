import { describe, expect, it } from 'vitest';
import { NODE_TYPES } from '../../src/domain/nodeTypes';
import type { CaseFile, Playbook } from '../../src/domain/types';
import caseJson from '../../src/cases/podesta-2016.json';
import actualJson from '../../src/playbooks/actual-2016.json';
import improvedJson from '../../src/playbooks/improved-credential-phish.json';

// TS infers JSON as unions with optional-undefined members (not comparable to Record<string,...>), so cast via unknown; shape is asserted by the tests below.
const podesta = caseJson as unknown as CaseFile;
const playbooks: Playbook[] = [actualJson as unknown as Playbook, improvedJson as unknown as Playbook];

const KINDS = ['reportIntake', 'headerAnalysis', 'urlAnalysis', 'aiTriage', 'humanVerdict',
  'decision', 'containment', 'userNotification', 'lessonsLearned'];

function isFact(v: unknown): v is { value: unknown; provenance: string; source?: string } {
  return typeof v === 'object' && v !== null && 'value' in v && 'provenance' in v;
}
function collectFacts(v: unknown, out: Array<{ provenance: string; source?: string }> = []) {
  if (isFact(v)) out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => collectFacts(x, out));
  else if (typeof v === 'object' && v !== null) Object.values(v).forEach((x) => collectFacts(x, out));
  return out;
}

describe('data', () => {
  it('every node kind has a registry entry', () => {
    expect(Object.keys(NODE_TYPES).sort()).toEqual([...KINDS].sort());
    for (const [k, def] of Object.entries(NODE_TYPES)) expect(def.kind).toBe(k);
  });

  it('registry defaults match the spec durations', () => {
    const d = Object.fromEntries(Object.values(NODE_TYPES).map((t) => [t.kind, t.defaultDurationMin]));
    expect(d).toEqual({ reportIntake: 5, headerAnalysis: 5, urlAnalysis: 10, aiTriage: 2, humanVerdict: 15,
      decision: 0, containment: 15, userNotification: 5, lessonsLearned: 0 });
  });

  it('case facts carry provenance', () => {
    const facts = collectFacts(podesta);
    expect(facts.length).toBeGreaterThan(10);
    for (const f of facts) {
      expect(['sourced', 'reconstructed']).toContain(f.provenance);
      if (f.provenance === 'sourced') expect(f.source).toMatch(/^https:\/\//);
    }
    expect(facts.some((f) => f.provenance === 'sourced')).toBe(true);
    expect(facts.some((f) => f.provenance === 'reconstructed')).toBe(true);
  });

  it('case has no leak-archive links', () => {
    const urls = JSON.stringify(podesta).match(/https?:\/\/[^"\s]+/g) ?? [];
    expect(urls.length).toBeGreaterThan(0);
    for (const u of urls) expect(u.toLowerCase()).not.toContain('wikileaks');
  });

  it('recorded human error is the exact sourced quote (I4)', () => {
    expect(podesta.recordedHumanError!.verdictText.value).toBe('This is a legitimate email.');
    expect(podesta.recordedHumanError!.verdictText.provenance).toBe('sourced');
  });

  it('case names people by role', () => {
    const text = JSON.stringify(podesta);
    expect(text).not.toContain('Delavan');
    expect(text).not.toContain("Podesta's aide");
  });

  it('attack chain has exactly one click and one final step', () => {
    expect(podesta.attackChain.filter((s) => s.id === 'click')).toHaveLength(1);
    expect(podesta.attackChain.filter((s) => s.final)).toHaveLength(1);
    expect(podesta.attackChain.map((s) => s.id)).toEqual(
      ['delivered', 'click', 'credentialsEntered', 'attackerLogin', 'mailboxCollection']);
  });

  it('shipped playbooks reference only known kinds and existing node ids', () => {
    for (const pb of playbooks) {
      expect(pb.schemaVersion).toBe(1);
      const ids = new Set(pb.nodes.map((n) => n.id));
      expect(ids.size).toBe(pb.nodes.length);
      for (const n of pb.nodes) expect(KINDS).toContain(n.kind);
      for (const e of pb.edges) {
        expect(ids.has(e.source)).toBe(true);
        expect(ids.has(e.target)).toBe(true);
      }
    }
  });
});
