/**
 * TrackingSourceRegistry — resolves a TrackingStrategy to its backend.
 *
 * Phase 1: a thin adapter that routes `source: 'url'` / `'github'` strategies to
 * the existing ResourceBackend implementations (Translator / Scrape / Repo).
 * Phase 2 adds resolvers + new sources (orcid, openalex, arxiv, ...); phase 3
 * adds custom + llm backends.
 *
 * The registry decouples TrackingScheduler from backend selection: the scheduler
 * calls resolve(strategy) and gets a snapshot/incremental checker, without
 * knowing whether the underlying backend is a HiddenBrowser translator, an HTTP
 * API client, or a user-defined parameterized scraper.
 *
 * @module core/tracking/registry/TrackingSourceRegistry
 */

import type { TrackingStrategy, TrackedEntity, ChangeType } from '../types';
import {
  selectBackend,
  getFallbackBackend,
} from '../backends/selectBackend';
import { BackendError } from '../backends/ResourceBackend';
import { OpenAlexAuthorBackend, OpenAlexInstitutionBackend, OpenAlexVenueBackend, OrcidBackend } from './backends/AcademicIncrementalBackends';
import { ArxivBackend, SemanticScholarBackend, PatentBackend, RssBackend } from './backends/ExternalBackends';
import { GithubReleaseBackend } from './backends/GithubReleaseBackend';
import { LibraryWatchBackend } from './backends/LibraryWatchBackend';
import {
  PyPIBackend,
  HuggingFaceBackend,
  ClinicalTrialsBackend,
} from './backends/VersionVerticalBackends';
import { CustomBackend, LlmBackend } from './backends/CustomLlmBackends';
import { CitationBackend } from './backends/CitationBackend';
import type {
  ResourceBackend,
  ZoteroItemRef,
  BackendSnapshot,
  ChangeResult,
} from '../backends/ResourceBackend';

// ── Unified backend interface (phase-1 bridge) ─────────────────────

export interface CheckResult {
  /** Whether anything changed since lastSync. */
  changed: boolean;
  /** Type of change, mapped to TrackingEvent.changeType. */
  changeType: ChangeType;
  /** Human-readable summary for the event. */
  summary: string;
  /** Structured detail for the event payload. */
  detail?: ChangeResult;
  /** New cursor/hash to persist as strategy.lastSync. */
  newCursor: string;
  /** Optional content snapshot (≤10k, for re-diff next time). */
  snapshotContent?: string;
  /** Optional event importance override (e.g. LLM judgment). */
  importance?: 'high' | 'medium' | 'low';
}

/**
 * Unified backend: one `check()` method that fetches + diffs in one shot.
 * Phase 1 wraps the existing ResourceBackend (fetch + detectChange pair) into
 * this shape so the scheduler has a uniform interface. Phase 2 incremental
 * backends implement this directly.
 */
export interface UnifiedBackend {
  /**
   * Check a strategy for changes. `oldCursor` is the previous hash/cursor
   * (empty string on first check = baseline seed).
   * Returns null if the source could not be reached (both primary + fallback
   * failed) — the scheduler treats this as a transient error.
   */
  check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null>;
}

// ── ResourceBackend → UnifiedBackend adapter ───────────────────────

/**
 * Wraps a ResourceBackend (fetch + detectChange) behind the unified check()
 * interface. Used for 'url' and 'github' sources in phase 1.
 */
class SnapshotBackendAdapter implements UnifiedBackend {
  constructor(
    private readonly getBackend: (ref: ZoteroItemRef) => ResourceBackend,
    private readonly getFallback: () => ResourceBackend,
  ) {}

  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    // Resolve the Zotero Item ref from entity metadata.
    const zoteroItemId = entity.metadata?.zoteroItemId;
    if (typeof zoteroItemId !== 'number') return null;

    let item: ZoteroItemRef;
    try {
      const zoteroItem = await Zotero.Items.getAsync(zoteroItemId);
      if (!zoteroItem) return null;
      const url = (zoteroItem.getField?.('url') as string) || strategy.identifier;
      if (!url || !/^https?:\/\//i.test(url)) return null;
      item = {
        itemId: zoteroItemId,
        itemType: (zoteroItem as any).itemType || '',
        url,
        title: (zoteroItem.getField?.('title') as string) || entity.name,
      };
    } catch (e) {
      Zotero.debug("[Leadero] TrackingSourceRegistry: " + e);
      return null;
    }

    const backend = this.getBackend(item);
    let snapshot: BackendSnapshot | null = null;
    try {
      snapshot = await backend.fetch(item);
    } catch (err) {
      if (err instanceof BackendError && !err.retryable) return null;
    }

    // Fallback backend on null or retryable error.
    if (!snapshot) {
      try {
        snapshot = await this.getFallback().fetch(item);
      } catch (e) {
        Zotero.debug("[Leadero] TrackingSourceRegistry: " + e);
        return null;
      }
    }
    if (!snapshot || !snapshot.hash) return null;

    const oldSnapshot: BackendSnapshot = {
      hash: oldCursor,
      content: '',
      metadata: undefined,
      releaseTags: undefined,
    };
    const result = backend.detectChange(oldSnapshot, snapshot);

    return {
      changed: result.changed,
      changeType: result.changeType,
      summary: result.changeType === 'release' && result.releaseTags?.length
        ? `New release(s): ${result.releaseTags.slice(0, 3).join(', ')}`
        : result.changeType === 'metadata' && result.fieldChanges?.length
          ? result.fieldChanges.slice(0, 2)
              .map(c => `${c.field}: ${c.from || '∅'} → ${c.to || '∅'}`).join('; ')
          : 'Content changed',
      detail: result,
      newCursor: snapshot.hash,
      snapshotContent: snapshot.content,
    };
  }
}

// ── Registry ───────────────────────────────────────────────────────

class TrackingSourceRegistry {
  /** Snapshot-mode backends for url/github sources (phase 1). */
  private readonly urlBackend: UnifiedBackend = new SnapshotBackendAdapter(
    selectBackend,
    getFallbackBackend,
  );
  /** Incremental academic backends (T6). */
  private readonly openalexAuthorBackend = new OpenAlexAuthorBackend();
  private readonly openalexInstitutionBackend = new OpenAlexInstitutionBackend();
  private readonly openalexVenueBackend = new OpenAlexVenueBackend();
  private readonly orcidBackend = new OrcidBackend();
  /** Standalone repo-release backend for item-less github entities. */
  private readonly githubReleaseBackend = new GithubReleaseBackend();
  /** Local-library watchers (retractions / group digest). */
  private readonly libraryWatchBackend = new LibraryWatchBackend();
  /** Version + vertical sources (PyPI / HuggingFace / ClinicalTrials.gov). */
  private readonly pypiBackend = new PyPIBackend();
  private readonly huggingfaceBackend = new HuggingFaceBackend();
  private readonly clinicalTrialsBackend = new ClinicalTrialsBackend();
  /** External backends (T14). */
  private readonly arxivBackend = new ArxivBackend();
  private readonly semanticScholarBackend = new SemanticScholarBackend();
  private readonly patentBackend = new PatentBackend();
  private readonly rssBackend = new RssBackend();
  /** User-extensible backends (T17/T18, phase 3). */
  private readonly customBackend = new CustomBackend();
  private readonly llmBackend = new LlmBackend();
  /** Citation monitoring backend (E3, phase 2 extension). */
  private readonly citationBackend = new CitationBackend();

  /**
   * Resolve a strategy to its unified backend. All sources now implemented.
   *
   * `entity` is optional context for sources whose backend depends on the
   * entity shape: 'github' routes to the item-bound SnapshotBackendAdapter when
   * the entity carries a zoteroItemId (legacy path), and to the standalone
   * GithubReleaseBackend for free repos added via the Add dialog.
   */
  resolve(strategy: TrackingStrategy, entity?: TrackedEntity): UnifiedBackend | null {
    switch (strategy.source) {
      case 'url':
        return this.urlBackend;
      case 'github':
        return typeof entity?.metadata?.zoteroItemId === 'number'
          ? this.urlBackend
          : this.githubReleaseBackend;
      case 'openalex_author':
        return this.openalexAuthorBackend;
      case 'openalex_institution':
        return this.openalexInstitutionBackend;
      case 'openalex_venue':
        return this.openalexVenueBackend;
      case 'orcid':
        return this.orcidBackend;
      case 'arxiv':
        return this.arxivBackend;
      case 'semantic_scholar':
        return this.semanticScholarBackend;
      case 'semantic_scholar_citations':
        return this.citationBackend;
      case 'patent':
        return this.patentBackend;
      case 'rss':
        return this.rssBackend;
      case 'library_watch':
        return this.libraryWatchBackend;
      case 'pypi':
        return this.pypiBackend;
      case 'huggingface':
        return this.huggingfaceBackend;
      case 'clinicaltrials':
        return this.clinicalTrialsBackend;
      case 'custom':
        return this.customBackend;
      case 'llm':  // 'llm' is a detector mode, but usable as a standalone source too
        return this.llmBackend;
      default:
        return null;
    }
  }
}

export default new TrackingSourceRegistry();
