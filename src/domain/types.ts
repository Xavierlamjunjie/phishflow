export type NistPhase = 'detection-analysis' | 'containment-eradication-recovery' | 'post-incident';
export type NodeKind = 'reportIntake' | 'headerAnalysis' | 'urlAnalysis' | 'aiTriage' | 'humanVerdict'
  | 'decision' | 'containment' | 'userNotification' | 'lessonsLearned';
export type Verdict = 'malicious' | 'suspicious' | 'benign';
export type Provenance = 'sourced' | 'reconstructed';
/** source = URL, required when provenance is 'sourced' */
export interface Fact<T> { value: T; provenance: Provenance; source?: string }
export type ControlId = 'userWarned' | 'credentialsReset' | 'sessionsRevoked' | 'mfaEnforced' | 'domainBlocked' | 'emailPurged';

export interface PlaybookNode { id: string; kind: NodeKind; label: string; position: { x: number; y: number };
  durationMin: number; attackTags: string[]; config: Record<string, string | boolean | number> }
export interface PlaybookEdge { id: string; source: string; target: string; branch?: Verdict }
export interface Playbook { schemaVersion: 1; id: string; name: string; nodes: PlaybookNode[]; edges: PlaybookEdge[] }

export interface CaseLink {
  text: string;
  href: Fact<string>;
  /** Offline record of where a URL shortener actually resolved. */
  expandedHref?: Fact<string>;
}
export interface CaseEmail { from: Fact<string>; replyTo?: Fact<string>; returnPath?: Fact<string>;
  subject: Fact<string>; body: Fact<string>; links: CaseLink[];
  auth: { spf: Fact<'pass' | 'fail' | 'none'>; dkim: Fact<'pass' | 'fail' | 'none'>; dmarc: Fact<'pass' | 'fail' | 'none'> } }
/** displayNameMismatch: null when the evidence neither establishes nor rules out a mismatch (unverified). The check
 * then produces no finding and does not count as a clean analysis. */
export interface CaseSignals { linkShortener: boolean; lookalikeDomain: string | null; displayNameMismatch: boolean | null;
  replyToMismatch: boolean; credentialHarvestPage: boolean; mfaEnabled: boolean }
/** A signal the sources cannot establish, why, and the source that says so. */
export interface UnverifiedSignal { signal: keyof CaseSignals; reason: string; source?: string }
export interface AttackStep { id: string; label: string; attackId: string; preventedBy: ControlId[]; final?: boolean;
  afterClickMin?: number }               // steps after the click are timed relative to it
export type ClickRule = { mode: 'onBenignVerdict'; delayMin: number } | { mode: 'fixed'; atMin: number };
export interface Scenario { id: string; label: string; reportedAtMin: number | null; click: ClickRule }
export interface TriageResult { label: 'phishing' | 'suspicious' | 'benign'; score: number; reasons: string[];
  attackTags: string[]; provider: 'claude-code' | 'heuristic' | 'cached'; model?: string }
export interface CaseFile { schemaVersion: 1; id: string; title: string; date: string; summary: string;
  sources: Array<{ title: string; url: string }>; groundTruth: Verdict; email: CaseEmail; signals: CaseSignals;
  attackChain: AttackStep[];            // in order; exactly one step has id 'click'
  scenarios: Scenario[];
  recordedHumanError: { verdictText: Fact<string>; effectiveVerdict: Verdict } | null;
  cachedAi: TriageResult | null; historicalTimeline: Array<{ label: string; fact: Fact<string> }>;
  unverified?: UnverifiedSignal[] }

/** check: the analysis check that produced this finding ('urlAnalysis.lookalikeCheck'), when there is one. The replay
 * counts a finding from the same check once. */
export interface Evidence { nodeId: string; text: string; weight: number; provenance: Provenance; check?: string }
export type NodeStatus = 'caught' | 'neutral' | 'missed' | 'too-late' | 'not-reached';
