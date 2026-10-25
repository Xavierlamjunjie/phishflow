import type { NistPhase, NodeKind, PlaybookNode } from './types';

export interface NodeTypeDef { kind: NodeKind; title: string; phase: NistPhase; defaultDurationMin: number;
  defaultAttackTags: string[]; defaultConfig: PlaybookNode['config']; description: string }

const DA: NistPhase = 'detection-analysis';
const CER: NistPhase = 'containment-eradication-recovery';
const PI: NistPhase = 'post-incident';

export const NODE_TYPES: Record<NodeKind, NodeTypeDef> = {
  reportIntake: { kind: 'reportIntake', title: 'Report intake', phase: DA, defaultDurationMin: 5,
    defaultAttackTags: [], defaultConfig: { channel: 'report-button' },
    description: 'Receives the user report. Checks whether the email was reported and how fast.' },
  headerAnalysis: { kind: 'headerAnalysis', title: 'Header analysis', phase: DA, defaultDurationMin: 5,
    defaultAttackTags: ['T1566.002'],
    defaultConfig: { checkSpf: true, checkDkim: true, checkDmarc: true, checkDisplayName: true, checkReplyTo: true },
    description: 'Checks SPF, DKIM, DMARC, display-name mismatch and Reply-To mismatch.' },
  urlAnalysis: { kind: 'urlAnalysis', title: 'URL analysis', phase: DA, defaultDurationMin: 10,
    defaultAttackTags: ['T1566.002'],
    defaultConfig: { expandShorteners: true, lookalikeCheck: true, detonate: true },
    description: 'Expands shorteners, checks lookalike domains, simulated sandbox detonation.' },
  aiTriage: { kind: 'aiTriage', title: 'AI triage', phase: DA, defaultDurationMin: 2,
    defaultAttackTags: [], defaultConfig: { threshold: 0.7 },
    description: 'Advisory AI score and reasons. Never contains or closes a case.' },
  humanVerdict: { kind: 'humanVerdict', title: 'Human verdict', phase: DA, defaultDurationMin: 15,
    defaultAttackTags: [], defaultConfig: { verdictInput: 'forced-choice', twoPersonApproval: false },
    description: 'A person decides the verdict. Two-person approval adds 10 minutes.' },
  decision: { kind: 'decision', title: 'Decision', phase: DA, defaultDurationMin: 0,
    defaultAttackTags: [], defaultConfig: {},
    description: 'Routes the token along the Malicious, Suspicious or Benign branch.' },
  containment: { kind: 'containment', title: 'Containment', phase: CER, defaultDurationMin: 15,
    defaultAttackTags: [],
    defaultConfig: { resetCredentials: true, revokeSessions: true, enforceMfa: true, blockDomain: true, purgeEmail: true },
    description: 'Simulated containment controls. Takes effect when the node finishes.' },
  userNotification: { kind: 'userNotification', title: 'User notification', phase: CER, defaultDurationMin: 5,
    defaultAttackTags: [], defaultConfig: { notifyReporter: true, orgWideWarning: false },
    description: 'Tells the reporter and optionally the whole organisation.' },
  lessonsLearned: { kind: 'lessonsLearned', title: 'Lessons learned', phase: PI, defaultDurationMin: 0,
    defaultAttackTags: [], defaultConfig: { notes: '' },
    description: 'Post-incident notes. Always passes and feeds the SOP export.' },
};
