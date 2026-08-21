/**
 * DomainManager — Domain lifecycle management.
 *
 * Orchestrates domain status transitions, mining progress tracking,
 * and domain-level operations. Thin layer over DomainEntityStore.
 *
 * @module core/discovery/DomainManager
 */

import type { ResearchDomain, DomainStatus, DomainConfig } from '../../types/discovery';
import domainEntityStore from './DomainEntityStore';

class DomainManager {
  /**
   * Valid status transitions.
   * Covers all legitimate paths used by Discovery UI + Pipeline presets:
   *   draft    → mining (start), archived (delete)
   *   mining   → active (complete/cancel/error), paused (pause), draft (reset)
   *   active   → paused (pause), archived (delete), mining (re-mine)
   *   paused   → active (resume), archived (delete), mining (re-mine from pause)
   *   archived → draft (restore)
   */
  private static readonly VALID_TRANSITIONS: Record<DomainStatus, DomainStatus[]> = {
    draft: ['mining', 'archived'],
    mining: ['active', 'paused', 'draft'],
    active: ['paused', 'archived', 'mining'],
    paused: ['active', 'archived', 'mining'],
    archived: ['draft'],
  };

  /**
   * Transition a domain to a new status with validation.
   * Throws with a clear error message if the transition is not allowed.
   */
  async transitionStatus(domainId: string, newStatus: DomainStatus): Promise<void> {
    const domain = await domainEntityStore.getDomain(domainId);
    if (!domain) {
      throw new Error(`[DomainManager.transitionStatus] Domain ${domainId} not found`);
    }

    const current = domain.status as DomainStatus;
    if (current === newStatus) return; // idempotent

    const allowed = DomainManager.VALID_TRANSITIONS[current];
    if (!allowed || !allowed.includes(newStatus)) {
      throw new Error(
        `[DomainManager.transitionStatus] Invalid transition for domain ${domainId}: ` +
        `${current} → ${newStatus}. Allowed from '${current}': ${(allowed || []).join(', ') || 'none'}`,
      );
    }

    await domainEntityStore.updateDomainStatus(domainId, newStatus);
  }

  /**
   * Start mining on a domain.
   *
   * Goes through transitionStatus so invalid transitions (e.g. archived → mining)
   * are caught and surfaced to the caller. Initializes mining_progress.
   *
   * Returns the refreshed domain. Callers (e.g. research-project preset) are
   * expected to follow up by creating a MiningRun via DomainEntityStore.
   */
  async startMining(domainId: string): Promise<ResearchDomain> {
    const domain = await domainEntityStore.getDomain(domainId);
    if (!domain) {
      throw new Error(`[DomainManager.startMining] Domain ${domainId} not found`);
    }

    // Validate transition BEFORE writing so callers see a clear error.
    // transitionStatus throws if e.g. domain is 'archived'.
    await this.transitionStatus(domainId, 'mining');

    await domainEntityStore.updateDomain(domainId, {
      mining_progress: JSON.stringify({
        phase: 'scoping',
        entitiesFound: 0,
        queriesRun: 0,
        startedAt: Date.now(),
      }),
    });

    return (await domainEntityStore.getDomain(domainId))!;
  }

  /**
   * Configure cron tracking for a domain.
   */
  async setCronConfig(domainId: string, cronEnabled: boolean, cronSchedule?: string): Promise<void> {
    const domain = await domainEntityStore.getDomain(domainId);
    if (!domain) throw new Error(`Domain ${domainId} not found`);

    let config: DomainConfig;
    try {
      config = JSON.parse(domain.config || '{}');
    } catch (e) {
      Zotero.debug("[Leadero] DomainManager: " + e);
      config = { cronEnabled: false, cronSchedule: '' };
    }

    config.cronEnabled = cronEnabled;
    if (cronSchedule) config.cronSchedule = cronSchedule;

    await domainEntityStore.updateDomain(domainId, {
      config: JSON.stringify(config),
    });
  }
}

export default new DomainManager();
