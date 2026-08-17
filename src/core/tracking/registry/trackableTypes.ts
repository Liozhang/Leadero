/**
 * trackableTypes — the single registry of "what can be tracked".
 *
 * Every consumer of the Add flow reads from here:
 *   - AddTrackerDialog (via unifiedTracking.getTrackableTypes RPC): type pills,
 *     input mode, default schedule
 *   - unifiedTracking.suggestTrackers / addTracker RPCs: candidates + strategy
 *     construction
 *   - TrackFromItemService (context menu) and agent tools (phase 2): the same
 *     resolveInput() path — one behavior everywhere.
 *
 * Adding a type = appending one entry (plus a backend/resolver where needed);
 * no UI changes. Keep entries declarative; HTTP only inside suggest/resolve.
 *
 * @module core/tracking/registry/trackableTypes
 */

import type {
  EntityKind,
  TrackingFrequency,
  TrackingStrategy,
  TrackingSource,
} from '../types';
import type { TrackerCandidate } from './resolvers/SourceResolver';
import openAlexAuthorResolver from './resolvers/OpenAlexAuthorResolver';
import openAlexInstitutionResolver from './resolvers/OpenAlexInstitutionResolver';
import openAlexVenueResolver from './resolvers/OpenAlexVenueResolver';
import paperResolver from './resolvers/PaperResolver';
import { parseGithubRepo } from './resolvers/parseGithubRepo';
import { looksLikeDoi } from './resolvers/PaperResolver';
import { parseVersionTarget, parseNctId } from './resolvers/parseVersionTargets';

// ── Public shapes ───────────────────────────────────────────────────

export type TrackerInputMode = 'search' | 'url' | 'query' | 'form' | 'none';

/** What the dialog (or menu/tool) hands to resolveInput(). */
export interface AddTrackerInput {
  /** User-visible label; search modes default it to the candidate name. */
  name?: string;
  /** Raw identifier for url/query input modes (URL / search query). */
  identifier?: string;
  /** The candidate the user picked (search mode). */
  candidate?: TrackerCandidate;
  /** CSS selector (custom form). */
  selector?: string;
  /** Detector choice for the custom form. */
  detector?: 'content_hash' | 'llm';
  /** Semantic prompt when detector = 'llm'. */
  detectorPrompt?: string;
  schedule?: TrackingFrequency;
}

export interface ResolvedTracker {
  name: string;
  metadata: Record<string, any>;
  strategies: TrackingStrategy[];
}

export interface TrackableTypeDef {
  /** Dialog type id (stable wire value). */
  type: string;
  kind: EntityKind;
  /** Locale keys for the type pill + description. */
  labelKey: string;
  descKey: string;
  inputMode: TrackerInputMode;
  defaultSchedule: TrackingFrequency;
  /** Search mode: query → ranked candidates. Omitted for url/query/form modes. */
  suggest?: (query: string) => Promise<TrackerCandidate[]>;
  /** Validate + build the entity payload. Throws Error(message) on bad input. */
  resolveInput: (input: AddTrackerInput) => Promise<ResolvedTracker>;
}

// ── Shared helpers ──────────────────────────────────────────────────

const HTTP_URL_RE = /^https?:\/\/\S+$/i;

export function assertHttpUrl(input: string | undefined, what: string): string {
  const s = (input ?? '').trim();
  if (!s) throw new Error(`${what} is required`);
  if (!HTTP_URL_RE.test(s)) throw new Error(`${what} must be an http(s) URL`);
  return s;
}

let _seq = 0;
function strategy(
  source: TrackingSource,
  identifier: string,
  schedule: TrackingFrequency,
  extra?: Partial<TrackingStrategy>,
): TrackingStrategy {
  return {
    id: `manual_${Date.now()}_${_seq++}`,
    source,
    identifier,
    detector: 'incremental',
    schedule,
    priority: 0,
    enabled: true,
    isCustom: false,
    ...extra,
  };
}

/** The isCustom family (custom form / RSS) — co-managed in the Automation pane. */
function customFlag(): Partial<TrackingStrategy> {
  return { isCustom: true };
}

function requireCandidate(input: AddTrackerInput): TrackerCandidate {
  if (!input.candidate?.identifier) {
    throw new Error('candidate is required for search-mode types');
  }
  return input.candidate;
}

// ── Registry ────────────────────────────────────────────────────────

export const TRACKABLE_TYPES: TrackableTypeDef[] = [
  {
    type: 'person',
    kind: 'person',
    labelKey: 'tracker-type-person',
    descKey: 'tracker-type-person-desc',
    inputMode: 'search',
    defaultSchedule: 'weekly',
    suggest: (q) => openAlexAuthorResolver.search(q),
    async resolveInput(input) {
      const c = requireCandidate(input);
      const strategies = [strategy('openalex_author', c.identifier, input.schedule ?? 'weekly')];
      const tracking: Record<string, string> = { openalexId: c.identifier };
      if (c.meta?.orcid) {
        tracking.orcid = c.meta.orcid;
        strategies.push(
          strategy('orcid', c.meta.orcid, input.schedule ?? 'weekly', { priority: 1 }),
        );
      }
      return { name: c.name, metadata: { tracking }, strategies };
    },
  },
  {
    type: 'venue',
    kind: 'venue',
    labelKey: 'tracker-type-venue',
    descKey: 'tracker-type-venue-desc',
    inputMode: 'search',
    defaultSchedule: 'weekly',
    suggest: (q) => openAlexVenueResolver.search(q),
    async resolveInput(input) {
      const c = requireCandidate(input);
      return {
        name: c.name,
        metadata: c.meta?.issnL ? { issnL: c.meta.issnL } : {},
        strategies: [strategy('openalex_venue', c.identifier, input.schedule ?? 'weekly')],
      };
    },
  },
  {
    type: 'organization',
    kind: 'organization',
    labelKey: 'tracker-type-organization',
    descKey: 'tracker-type-organization-desc',
    inputMode: 'search',
    defaultSchedule: 'weekly',
    suggest: (q) => openAlexInstitutionResolver.search(q),
    async resolveInput(input) {
      const c = requireCandidate(input);
      return {
        name: c.name,
        metadata: {},
        strategies: [strategy('openalex_institution', c.identifier, input.schedule ?? 'weekly')],
      };
    },
  },
  {
    type: 'work',
    kind: 'work',
    labelKey: 'tracker-type-work',
    descKey: 'tracker-type-work-desc',
    inputMode: 'search',
    defaultSchedule: 'weekly',
    // PaperResolver.search handles DOI direct hits and title queries alike.
    suggest: (q) => paperResolver.search(q),
    async resolveInput(input) {
      const c = requireCandidate(input);
      return {
        name: c.name,
        metadata: c.meta?.doi ? { doi: c.meta.doi } : {},
        strategies: [
          strategy('semantic_scholar_citations', c.identifier, input.schedule ?? 'weekly'),
        ],
      };
    },
  },
  {
    type: 'custom',
    kind: 'custom',
    labelKey: 'tracker-type-custom',
    descKey: 'tracker-type-custom-desc',
    inputMode: 'form',
    defaultSchedule: 'daily',
    async resolveInput(input) {
      const url = assertHttpUrl(input.identifier, 'URL');
      const name = (input.name ?? '').trim() || url;
      if (input.detector === 'llm') {
        const prompt = (input.detectorPrompt ?? '').trim();
        if (!prompt) throw new Error('detectorPrompt is required for LLM detector');
        return {
          name,
          metadata: {},
          strategies: [
            strategy('llm', url, input.schedule ?? 'daily', {
              detector: 'llm',
              detectorPrompt: prompt,
              selector: input.selector?.trim() || undefined,
              ...customFlag(),
            }),
          ],
        };
      }
      return {
        name,
        metadata: {},
        strategies: [
          strategy('custom', url, input.schedule ?? 'daily', {
            detector: 'content_hash',
            selector: input.selector?.trim() || undefined,
            ...customFlag(),
          }),
        ],
      };
    },
  },
  {
    type: 'rss',
    kind: 'custom',
    labelKey: 'tracker-type-rss',
    descKey: 'tracker-type-rss-desc',
    inputMode: 'url',
    defaultSchedule: 'daily',
    async resolveInput(input) {
      const url = assertHttpUrl(input.identifier, 'Feed URL');
      return {
        name: (input.name ?? '').trim() || url,
        metadata: {},
        strategies: [strategy('rss', url, input.schedule ?? 'daily', customFlag())],
      };
    },
  },
  {
    type: 'github',
    kind: 'work',
    labelKey: 'tracker-type-github',
    descKey: 'tracker-type-github-desc',
    inputMode: 'url',
    defaultSchedule: 'daily',
    async resolveInput(input) {
      const ref = parseGithubRepo(input.identifier ?? '');
      if (!ref) throw new Error('Not a GitHub repository URL');
      return {
        name: (input.name ?? '').trim() || ref.fullName,
        metadata: { repoFullName: ref.fullName },
        strategies: [
          strategy('github', ref.fullName, input.schedule ?? 'daily', {
            detector: 'release_tags',
          }),
        ],
      };
    },
  },
  {
    type: 'topic',
    kind: 'topic',
    labelKey: 'tracker-type-topic',
    descKey: 'tracker-type-topic-desc',
    inputMode: 'query',
    defaultSchedule: 'weekly',
    async resolveInput(input) {
      const query = (input.identifier ?? '').trim();
      if (query.length < 2) throw new Error('query is required');
      const schedule = input.schedule ?? 'weekly';
      const name = (input.name ?? '').trim() || query;
      // Dual coverage: S2 (broad coverage) primary + arXiv (preprint speed) secondary.
      return {
        name,
        metadata: { query },
        strategies: [
          strategy('semantic_scholar', query, schedule),
          strategy('arxiv', query, schedule, { priority: 1 }),
        ],
      };
    },
  },
  {
    // Local-library watchers: zero-config (inputMode 'none'), managed like any
    // other tracker — pausable, deletable, event-visible in the feed.
    type: 'retractions',
    kind: 'custom',
    labelKey: 'tracker-type-retractions',
    descKey: 'tracker-type-retractions-desc',
    inputMode: 'none',
    defaultSchedule: 'weekly',
    async resolveInput(input) {
      return {
        name: (input.name ?? '').trim() || 'Library Retraction Watch',
        metadata: { watchType: 'retractions' },
        strategies: [
          strategy('library_watch', 'retractions', input.schedule ?? 'weekly', customFlag()),
        ],
      };
    },
  },
  {
    type: 'group',
    kind: 'custom',
    labelKey: 'tracker-type-group',
    descKey: 'tracker-type-group-desc',
    inputMode: 'none',
    defaultSchedule: 'weekly',
    async resolveInput(input) {
      return {
        name: (input.name ?? '').trim() || 'Group Library Digest',
        metadata: { watchType: 'group-digest' },
        strategies: [
          strategy('library_watch', 'group-digest', input.schedule ?? 'weekly', customFlag()),
        ],
      };
    },
  },
  {
    // Software versions: one URL type covering PyPI packages and HuggingFace
    // repos (parseVersionTarget routes to the right source).
    type: 'version',
    kind: 'work',
    labelKey: 'tracker-type-version',
    descKey: 'tracker-type-version-desc',
    inputMode: 'url',
    defaultSchedule: 'daily',
    async resolveInput(input) {
      const target = parseVersionTarget(input.identifier ?? '');
      if (!target) throw new Error('Not a PyPI package or HuggingFace repo URL');
      const name =
        (input.name ?? '').trim() ||
        (target.kind === 'pypi' ? target.package : `${target.org}/${target.name}`);
      const source = (target.kind === 'pypi' ? 'pypi' : 'huggingface') as TrackingSource;
      return {
        name,
        metadata: {},
        strategies: [strategy(source, target.identifier, input.schedule ?? 'daily')],
      };
    },
  },
  {
    type: 'clinical',
    kind: 'topic',
    labelKey: 'tracker-type-clinical',
    descKey: 'tracker-type-clinical-desc',
    inputMode: 'url',
    defaultSchedule: 'weekly',
    async resolveInput(input) {
      const nctId = parseNctId(input.identifier ?? '');
      if (!nctId) throw new Error('Not an NCT trial id or ClinicalTrials.gov URL');
      return {
        name: (input.name ?? '').trim() || nctId,
        metadata: { nctId },
        strategies: [strategy('clinicaltrials', nctId, input.schedule ?? 'weekly')],
      };
    },
  },
  {
    type: 'patent',
    kind: 'topic',
    labelKey: 'tracker-type-patent',
    descKey: 'tracker-type-patent-desc',
    inputMode: 'query',
    defaultSchedule: 'weekly',
    async resolveInput(input) {
      const query = (input.identifier ?? '').trim();
      if (query.length < 2) throw new Error('query is required');
      return {
        name: (input.name ?? '').trim() || query,
        metadata: { query },
        strategies: [strategy('patent', query, input.schedule ?? 'weekly')],
      };
    },
  },
];

export function getTrackableType(type: string): TrackableTypeDef | undefined {
  return TRACKABLE_TYPES.find(t => t.type === type);
}

/**
 * Suggest candidates for a type. Types without a search surface (url/query/
 * form modes) throw — callers should check `inputMode === 'search'` first.
 */
export async function suggestTrackers(
  type: string,
  query: string,
): Promise<TrackerCandidate[]> {
  const def = getTrackableType(type);
  if (!def) throw new Error(`Unknown tracker type: ${type}`);
  if (!def.suggest) throw new Error(`Type '${type}' has no search surface`);
  return def.suggest(query);
}

/** DOI quick-check reused by menu flows to decide whether a work resolve is worth firing. */
export function isDoiInput(s: string): boolean {
  return looksLikeDoi(s);
}
