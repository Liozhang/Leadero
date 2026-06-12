/**
 * DiscoveryCronManager — Cron job management for domain discovery tracking.
 *
 * Sets up periodic cron jobs that re-run discovery mining on domains.
 * When a cron job fires, the DomainDiscoveryEngine runs a lightweight
 * update pass to discover new entities and relations since the last run.
 *
 * Integration with CronScheduler: discovery cron jobs have payload.kind = "agentTurn"
 * with a message instructing the agent to perform an incremental discovery update.
 *
 * @module core/discovery/DiscoveryCronManager
 */

import type { CronJob } from '../cron/types';
import domainEntityStore from './DomainEntityStore';

let _scheduler: any = null;

async function getScheduler(): Promise<any> {
  if (!_scheduler) {
    const { default: CronScheduler } = await import('../cron/CronScheduler');
    _scheduler = CronScheduler;
  }
  return _scheduler;
}

const CRON_JOB_MARKER = '__discovery_domain__';

export class DiscoveryCronManager {
  private static tickTimer: number | null = null;
  private static pendingJobs = new Map<string, { domainId: string; lastRunAt: number }>();

  /**
   * Enable cron tracking for a domain.
   * Creates a lightweight cron job for scheduling, then runs DomainDiscoveryEngine
   * directly (not via CronScheduler's agentTurn, which lacks agent mode + allowedTools).
   */
  static async enableTracking(
    domainId: string,
    cronExpr: string = '0 9 * * 1', // Default: every Monday at 9am
  ): Promise<CronJob | null> {
    try {
      const domain = await domainEntityStore.getDomain(domainId);
      if (!domain) return null;

      const scheduler = await getScheduler();

      // Check if a cron job already exists for this domain
      const existingJob = await DiscoveryCronManager.findDomainJob(domainId);
      if (existingJob) {
        return await scheduler.updateJob(existingJob.id, {
          schedule: { kind: 'cron', expr: cronExpr },
          enabled: true,
        });
      }

      // Use systemEvent for scheduling only — actual mining runs via our own tick
      const job = await scheduler.addJob({
        name: `Discovery: ${domain.name}`,
        description: `Periodic discovery mining for "${domain.name}" (${domainId}). ${CRON_JOB_MARKER}:${domainId}`,
        enabled: true,
        schedule: { kind: 'cron', expr: cronExpr },
        payload: {
          kind: 'systemEvent',
          text: `[Discovery] Trigger incremental mining for domain ${domainId}`,
        },
        context: 'command',
        deleteAfterRun: false,
      });

      // Update domain config
      const { default: domainManager } = await import('./DomainManager');
      await domainManager.setCronConfig(domainId, true, cronExpr);

      // Start our tick loop if not running
      DiscoveryCronManager.ensureTickLoop();

      return job;
    } catch (e: any) {
      return null;
    }
  }

  /**
   * Disable cron tracking for a domain.
   * Removes the associated cron job.
   */
  static async disableTracking(domainId: string): Promise<void> {
    try {
      const existingJob = await DiscoveryCronManager.findDomainJob(domainId);
      if (existingJob) {
        const scheduler = await getScheduler();
        await scheduler.updateJob(existingJob.id, { enabled: false });
      }

      const { default: domainManager } = await import('./DomainManager');
      await domainManager.setCronConfig(domainId, false);
    } catch { /* ignore */ }
  }

  /**
   * Remove cron tracking entirely.
   */
  static async removeTracking(domainId: string): Promise<void> {
    try {
      const existingJob = await DiscoveryCronManager.findDomainJob(domainId);
      if (existingJob) {
        const scheduler = await getScheduler();
        await scheduler.removeJob(existingJob.id);
      }
    } catch { /* ignore */ }
  }

  /**
   * Find the cron job associated with a domain.
   */
  private static async findDomainJob(domainId: string): Promise<CronJob | null> {
    try {
      const scheduler = await getScheduler();
      const jobs: CronJob[] = await scheduler.listJobs();
      const marker = `${CRON_JOB_MARKER}:${domainId}`;
      return jobs.find(j => j.description?.includes(marker)) || null;
    } catch {
      return null;
    }
  }

  /**
   * Poll enabled discovery jobs and run DomainDiscoveryEngine for overdue ones.
   * Runs every 60s (aligned with CronScheduler's pollInterval).
   */
  private static ensureTickLoop(): void {
    if (DiscoveryCronManager.tickTimer !== null) return;
    DiscoveryCronManager.tickTimer = setInterval(() => {
      DiscoveryCronManager.tickPendingJobs().catch(() => {});
    }, 60_000) as unknown as number;
  }

  private static async tickPendingJobs(): Promise<void> {
    const scheduler = await getScheduler();
    const jobs = await scheduler.listEnabled();
    for (const job of jobs) {
      if (!job.description?.includes(CRON_JOB_MARKER)) continue;
      if (!job.state.nextRunAt || job.state.nextRunAt > Date.now()) continue;

      const markerMatch = job.description.match(new RegExp(`${CRON_JOB_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:(\\S+)`));
      const domainId = markerMatch?.[1];
      if (!domainId) continue;

      // Check not already mining
      const domain = await domainEntityStore.getDomain(domainId);
      if (!domain || domain.status === 'mining') continue;

      // Run incremental mining (3-phase lightweight update)
      try {
        const { DomainDiscoveryEngine } = await import('./DomainDiscoveryEngine');
        const engine = new DomainDiscoveryEngine();
        await engine.runIncrementalDiscovery(domainId, () => {
          // Mining progress callbacks — no UI to push to in cron context
        });
      } catch { /* engine handles errors */ }
    }
  }

  /** Stop tick loop (for cleanup). */
  static destroy(): void {
    if (DiscoveryCronManager.tickTimer !== null) {
      clearInterval(DiscoveryCronManager.tickTimer as unknown as number);
      DiscoveryCronManager.tickTimer = null;
    }
  }
}

export default DiscoveryCronManager;