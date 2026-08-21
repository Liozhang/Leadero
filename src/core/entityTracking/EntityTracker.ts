/**
 * EntityTracker — 追踪领域实体的增量产出变化。
 *
 * 编排层：读取实体 tracking 配置 → 调用数据源 Client → 增量过滤 →
 *         OpenAlex 元数据补全 → 创建 DomainActivity → 更新实体状态。
 *
 * @module core/entityTracking/EntityTracker
 */

import { getPrefDynamic } from '../../utils/prefs';
import { toErrorMessage } from '../../utils/error';
import domainEntityStore from '../discovery/DomainEntityStore';
import { ORCIDClient } from './ORCIDClient';
import { OpenAlexAuthorClient } from './OpenAlexAuthorClient';

export interface TrackedPaper {
  title: string;
  doi?: string;
  year?: number;
  journalName?: string;
  citationCount?: number;
  url?: string;
  publicationDate?: string;  // "YYYY-MM-DD" — internal, used for incremental filtering
}

export interface TrackResult {
  entityId: number;
  entityName: string;
  source: string;
  checkedAt: number;
  newPapers: TrackedPaper[];
  added: number;
  error?: string;
}

export class EntityTracker {
  private openAlexClient: OpenAlexAuthorClient;

  constructor() {
    this.openAlexClient = new OpenAlexAuthorClient();
  }

  /**
   * Check an entity for new publications since last check.
   * @param entityId - Domain entity ID
   * @returns TrackResult with new papers and status
   */
  async check(entityId: number): Promise<TrackResult> {
    const entity = await domainEntityStore.getEntity(entityId);
    if (!entity) {
      return { entityId, entityName: '', source: '', checkedAt: Date.now(), newPapers: [], added: 0, error: 'entity not found' };
    }

    const metadata = (() => {
      try {
        return typeof entity.metadata === 'string' ? JSON.parse(entity.metadata) : entity.metadata;
      } catch (e) {
        Zotero.debug("[Leadero] src\core\entityTracking\EntityTracker: " + e);
        return {};
      }
    })();
    const tracking = metadata?.tracking;

    if (!tracking || !tracking.source || !tracking.identifier) {
      return {
        entityId,
        entityName: entity.name,
        source: 'none',
        checkedAt: Date.now(),
        newPapers: [],
        added: 0,
        error: 'no tracking source configured'
      };
    }

    const checkedAt = Date.now();
    const lastSeenDate = tracking.lastSeenDate ?? null;
    let newPapers: TrackedPaper[] = [];
    let source = tracking.source;
    let error: string | undefined;

    try {
      switch (tracking.source) {
        case 'orcid': {
          const orcidToken = this.getOrcidToken();
          const works = await ORCIDClient.fetchWorks(tracking.identifier, undefined, orcidToken);
          if (works.length === 0 && tracking.openalexId) {
            // ORCID returned no results — fall back to OpenAlex if ID available
            const papers = await this.openAlexClient.fetchWorksByAuthor(
              tracking.openalexId,
              lastSeenDate ? new Date(lastSeenDate) : undefined
            );
            newPapers = papers;
            source = 'openalex';
          } else {
            newPapers = await this.processOrcidWorks(works, lastSeenDate);
          }
          break;
        }
        case 'openalex': {
          const papers = await this.openAlexClient.fetchWorksByAuthor(
            tracking.identifier,
            lastSeenDate ? new Date(lastSeenDate) : undefined
          );
          newPapers = papers;
          break;
        }
        case 'openalex_institution': {
          const papers = await this.openAlexClient.fetchWorksByInstitution(
            tracking.identifier,
            lastSeenDate ? new Date(lastSeenDate) : undefined
          );
          newPapers = papers;
          break;
        }
        default:
          error = `unknown tracking source: ${tracking.source}`;
      }
    } catch (e: any) {
      error = toErrorMessage(e);
    }

    // Update entity state
    const maxDate = this.getMaxPublicationDate(newPapers);
    if (newPapers.length > 0 && maxDate) {
      await this.createActivities(entity, newPapers, maxDate);
      metadata.tracking = {
        ...tracking,
        lastCheckedAt: checkedAt,
        lastSeenDate: maxDate,
        status: 'active',
        error: null,
      };
    } else if (!error) {
      metadata.tracking = {
        ...tracking,
        lastCheckedAt: checkedAt,
        status: 'active',
        error: null,
      };
    } else {
      metadata.tracking = {
        ...tracking,
        lastCheckedAt: checkedAt,
        status: 'error',
        error,
      };
    }

    await domainEntityStore.updateEntity(entityId, {
      metadata: JSON.stringify(metadata),
    });

    // Update last_active_at directly (updateEntity doesn't support this field)
    if (maxDate) {
      try {
        await Zotero.DB.queryAsync(
          `UPDATE leadero_domain_entities SET last_active_at = ? WHERE id = ?`,
          [new Date(maxDate).getTime(), entityId]
        );
      } catch (e) {
        Zotero.debug("[Leadero] src\core\entityTracking\EntityTracker: " + e);
        // Non-critical: metadata.tracking already captures the date
      }
    }

    return {
      entityId,
      entityName: entity.name,
      source,
      checkedAt,
      newPapers,
      added: newPapers.length,
      error,
    };
  }

  /**
   * Process ORCID works: filter by lastSeenDate, enrich each with OpenAlex metadata.
   */
  private async processOrcidWorks(works: any[], lastSeenDate: string | null): Promise<TrackedPaper[]> {
    const newPapers: TrackedPaper[] = [];

    for (const work of works) {
      if (lastSeenDate && work.publicationDate <= lastSeenDate) continue;

      let enriched: TrackedPaper = {
        title: work.title,
        doi: work.doi,
        year: work.publicationDate ? (() => { const y = parseInt(work.publicationDate.slice(0, 4), 10); return !isNaN(y) ? y : undefined; })() : undefined,
        publicationDate: work.publicationDate,
      };

      if (work.doi) {
        try {
          const meta = await this.openAlexClient.enrichByDoi(work.doi);
          if (meta) {
            enriched = { ...enriched, ...meta };
          }
        } catch (e) {
          Zotero.debug("[Leadero] src\core\entityTracking\EntityTracker: " + e);
          // Non-critical: use basic info from ORCID
        }
      }

      newPapers.push(enriched);
    }

    return newPapers;
  }

  /**
   * Create DomainActivity entries for new papers.
   */
  private async createActivities(entity: any, papers: TrackedPaper[], _maxDate: string): Promise<void> {
    const importance = papers.length >= 3 ? 'high' : 'medium';

    const domain = await domainEntityStore.getDomain(entity.domain_id);
    if (!domain) return;

    for (const paper of papers.slice(0, 10)) {
      await domainEntityStore.addActivity({
        domainId: entity.domain_id,
        activityType: 'new_publication',
        title: `${entity.name} 新增论文: ${paper.title}`,
        description: paper.doi ? `DOI: ${paper.doi}` : undefined,
        importance,
        relatedEntityIds: [entity.id],
      });
    }
  }

  /**
   * Get the maximum publication date from papers.
   */
  private getMaxPublicationDate(papers: TrackedPaper[]): string | null {
    if (papers.length === 0) return null;
    const dates = papers.map(p => p.publicationDate).filter(Boolean) as string[];
    if (dates.length === 0) return null;
    return dates.sort().reverse()[0];
  }

  /**
   * Get ORCID access token from preferences.
   */
  private getOrcidToken(): string | undefined {
    return getPrefDynamic('apis.orcid.accessToken') as string ?? undefined;
  }
}
