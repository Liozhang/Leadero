/**
 * DomainManager — Domain lifecycle management.
 *
 * Orchestrates domain status transitions, mining progress tracking,
 * and domain-level operations. Thin layer over DomainEntityStore.
 *
 * @module core/discovery/DomainManager
 */

import type { ResearchDomain, DomainStatus, MiningProgress, DomainConfig } from '../../types/discovery';
import domainEntityStore from './DomainEntityStore';

class DomainManager {
  /**
   * Transition a domain to a new status with validation.
   */
  async transitionStatus(domainId: string, newStatus: DomainStatus): Promise<void> {
    const domain = await domainEntityStore.getDomain(domainId);
    if (!domain) throw new Error(`Domain ${domainId} not found`);

    const validTransitions: Record<DomainStatus, DomainStatus[]> = {
      draft: ['mining', 'archived'],
      mining: ['active', 'paused', 'draft'],
      active: ['paused', 'archived', 'mining'],
      paused: ['active', 'archived'],
      archived: ['draft'],
    };

    const allowed = validTransitions[domain.status];
    if (!allowed.includes(newStatus)) {
      throw new Error(`Cannot transition from ${domain.status} to ${newStatus}`);
    }

    await domainEntityStore.updateDomainStatus(domainId, newStatus);
  }

  /**
   * Update mining progress for a domain.
   */
  async updateMiningProgress(domainId: string, progress: Partial<MiningProgress>): Promise<void> {
    const domain = await domainEntityStore.getDomain(domainId);
    if (!domain) throw new Error(`Domain ${domainId} not found`);

    let current: MiningProgress;
    try {
      current = JSON.parse(domain.mining_progress || '{}');
    } catch {
      current = { phase: '', entitiesFound: 0, queriesRun: 0, startedAt: 0 };
    }

    const updated = { ...current, ...progress };
    await domainEntityStore.updateDomain(domainId, {
      mining_progress: JSON.stringify(updated),
    });
  }

  /**
   * Start mining on a domain (sets status to mining + initializes progress).
   */
  async startMining(domainId: string): Promise<ResearchDomain> {
    const domain = await domainEntityStore.getDomain(domainId);
    if (!domain) throw new Error(`Domain ${domainId} not found`);

    await domainEntityStore.updateDomain(domainId, {
      status: 'mining',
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
    } catch {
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