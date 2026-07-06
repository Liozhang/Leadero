/**
 * CrossDomain atoms — Jotai state for the cross-domain discovery pane.
 */

import { atom } from 'jotai';

export const cdSessionsAtom = atom<Array<{
  id: string; title: string; status: string;
  problemDescription: string; createdAt: number; updatedAt: number;
}>>([]);

export const cdCurrentSessionIdAtom = atom<string | null>(null);

export const cdMessagesAtom = atom<Array<{
  id: string; sessionId: string; role: string; content: string;
  messageType: string; metadata?: Record<string, unknown>; createdAt: number;
}>>([]);

export const cdReportAtom = atom<Record<string, unknown> | null>(null);

export const cdAnalysisPhaseAtom = atom<'input' | 'analyzing' | 'report' | 'discussion'>('input');

export const cdProgressAtom = atom<{ phase: string; message: string } | null>(null);

export const cdIsAnalyzingAtom = atom(false);

export const cdErrorAtom = atom<{ phase: string; message: string } | null>(null);
