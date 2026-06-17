/**
 * Jotai atoms for Research Design Workbench state management.
 */

import { atom } from 'jotai';

/** Session IDs for each panel (independent sessions avoid message routing) */
export const matchSessionIdAtom = atom<string | null>(null);
export const auditSessionIdAtom = atom<string | null>(null);

/** Currently active panel */
export const activePanelAtom = atom<'match' | 'audit'>('match');

/** Selected matched method from left panel */
export const matchedMethodAtom = atom<MethodCandidate | null>(null);

/** Parsed audit report from right panel */
export const auditReportAtom = atom<AuditReport | null>(null);

/** Loading state for each panel */
export const matchLoadingAtom = atom<boolean>(false);
export const auditLoadingAtom = atom<boolean>(false);

/** Error state */
export const workbenchErrorAtom = atom<string | null>(null);

/** Chat messages for each panel */
export const matchMessagesAtom = atom<ChatMessage[]>([]);
export const auditMessagesAtom = atom<ChatMessage[]>([]);

/** Types */
export interface MethodCandidate {
  name: string;
  matchConfidence: number;
  feasibilityConfidence: number;
  rationale: string;
  blockers: string;
  references: string;
}

export interface AuditFinding {
  severity: 'fatal' | 'major' | 'minor' | 'suggestion';
  dimension: string;
  title: string;
  detail: string;
  impact: string;
  recommendation: string;
}

export interface AuditReport {
  reportingStandard: string;
  findings: AuditFinding[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}
