/**
 * DashboardFocus — the "what is the AI currently looking at" state.
 *
 * Driven by tool-call results from the progress event stream
 * (useProgressEvents.ts → info.tools[].result). Each successful tool call
 * that produces visualizable data updates this atom; DashboardPanel reads
 * it to switch the right-side visualization.
 *
 * The atom stores the RAW tool result — DashboardPanel is responsible for
 * transforming it into the right renderable shape (e.g. brainToUnified for
 * concept graphs). This keeps the atom lean and the transform logic testable.
 */
import { atom } from 'jotai';

/** Visualization type — one per category of tool result. */
export type DashboardFocusType =
  | 'concept-graph'    // brain-get-network
  | 'search-results'   // search-online-papers / search-library
  | 'paper-card'       // summarize-paper / extract-paper-metrics
  | 'gap-list'         // brain-find-gaps
  | null;              // no visualizable tool called yet

export interface DashboardFocus {
  type: DashboardFocusType;
  /** Raw tool result data. Shape depends on `type`. */
  data: any;
  /** Tool name that produced this focus (for display/debugging). */
  toolName: string;
  /** When this focus was set (for debounce/staleness checks). */
  timestamp: number;
}

const NO_FOCUS: DashboardFocus = {
  type: null,
  data: null,
  toolName: '',
  timestamp: 0,
};

/** The single source of truth for what the Dashboard should show. */
export const dashboardFocusAtom = atom<DashboardFocus>(NO_FOCUS);

/**
 * Map a tool name + result to a DashboardFocus, or null if the tool doesn't
 * produce visualizable data (e.g. create-note, update-item-field).
 *
 * Only tools whose results have a clear visual representation are mapped.
 * Tools that return only success/status (write operations) are skipped.
 */
export function mapToolToFocus(
  toolName: string,
  result: any,
): DashboardFocus | null {
  if (!result || typeof result !== 'object') return null;
  const now = Date.now();

  switch (toolName) {
    case 'brain-get-network':
      if (result.disabled) return null;
      if (Array.isArray(result.nodes) && result.nodes.length > 0) {
        return { type: 'concept-graph', data: result, toolName, timestamp: now };
      }
      return null;

    case 'search-online-papers':
      if (Array.isArray(result.papers) && result.papers.length > 0) {
        return { type: 'search-results', data: { articles: result.papers }, toolName, timestamp: now };
      }
      if (Array.isArray(result.articles) && result.articles.length > 0) {
        return { type: 'search-results', data: { articles: result.articles }, toolName, timestamp: now };
      }
      return null;

    case 'search-library':
      if (Array.isArray(result.items) && result.items.length > 0) {
        return { type: 'search-results', data: { items: result.items }, toolName, timestamp: now };
      }
      return null;

    case 'summarize-paper':
    case 'extract-paper-metrics':
      if (result.itemId || result.title) {
        return { type: 'paper-card', data: result, toolName, timestamp: now };
      }
      return null;

    case 'brain-find-gaps':
      if (Array.isArray(result.gaps) && result.gaps.length > 0) {
        return { type: 'gap-list', data: result, toolName, timestamp: now };
      }
      return null;

    default:
      return null;
  }
}
