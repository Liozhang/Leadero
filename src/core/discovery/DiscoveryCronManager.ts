/**
 * DiscoveryCronManager — Cron job management for domain discovery tracking.
 *
 * Sets up periodic cron jobs that re-run pipeline-based incremental mining
 * on domains to discover new entities and relations since the last run.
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

/**
 * Max mining duration before the cron manager forcibly resets a stuck
 * 'mining' status (H4). Normal project mining can take 30+ minutes, so
 * the threshold must be generous — 2 hours covers large domains while
 * still recovering from genuine hangs (deadlocked processes, crashed
 * pipelines that never restored the status).
 */
const STALE_MINING_MS = 2 * 60 * 60 * 1000; // 2 hours

interface PendingJobEntry {
  domainId: string;
  /** Wall-clock time at which mining was last triggered for this domain. */
  triggeredAt: number;
  /** Wall-clock time at which mining actually started (domain status flipped to 'mining'). */
  miningStartedAt?: number;
}

export class DiscoveryCronManager {
  private static tickTimer: number | null = null;
  /**
   * In-flight job tracking (H5). Keyed by domainId — once a tick has
   * decided to trigger mining for a domain, the entry stays until the
   * next tick observes the domain is no longer 'mining'. This prevents
   * back-to-back 60s ticks from each firing a new pipeline for the same
   * overdue job (CronScheduler's nextRunAt is only updated after the
   * job fires, leaving a window where our tick + scheduler tick both
   * see the job as due).
   */
  private static pendingJobs = new Map<string, PendingJobEntry>();

  /**
   * Enable cron tracking for a domain.
   * Creates a cron job for scheduling; actual mining runs via PipelineEngine tick.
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

      // Update domain config — 若失败须回滚已创建的 job，避免 cron 已注册但
      // config.cronEnabled 未翻转（否则 UI 显示"未关注"实际在挖矿）
      const { default: domainManager } = await import('./DomainManager');
      try {
        await domainManager.setCronConfig(domainId, true, cronExpr);
      } catch (_cfgErr) {
        try {
          const created = await DiscoveryCronManager.findDomainJob(domainId);
          if (created) await scheduler.removeJob(created.id);
        } catch (e) {           Zotero.debug("[Leadero] DiscoveryCronManager: " + e);  /* 回滚 best-effort */ }
        return null;
      }

      // Start our tick loop if not running
      DiscoveryCronManager.ensureTickLoop();

      return job;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (e: any) {
      return null;
    }
  }

  /**
   * Disable cron tracking for a domain.
   * Removes the associated cron job.
   */
  static async disableTracking(domainId: string): Promise<void> {
    // 不吞异常：让调用方（HubWindowBridge 外层 catch）能感知
    // 失败并反馈用户，否则 disable 失败时 UI 无任何提示（job 未删 / config 未翻转）。
    const existingJob = await DiscoveryCronManager.findDomainJob(domainId);
    if (existingJob) {
      const scheduler = await getScheduler();
      await scheduler.updateJob(existingJob.id, { enabled: false });
    }

    const { default: domainManager } = await import('./DomainManager');
    await domainManager.setCronConfig(domainId, false);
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
    } catch (e) {       Zotero.debug("[Leadero] DiscoveryCronManager: " + e);  /* ignore */ }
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
    } catch (e) {
      Zotero.debug("[Leadero] DiscoveryCronManager: " + e);
      return null;
    }
  }

  /**
   * Poll enabled discovery jobs and run PipelineEngine incremental mining for overdue ones.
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

      const now = Date.now();
      const pending = DiscoveryCronManager.pendingJobs.get(domainId);

      const domain = await domainEntityStore.getDomain(domainId);
      if (!domain) {
        // Domain vanished — drop any in-flight tracking for it.
        DiscoveryCronManager.pendingJobs.delete(domainId);
        continue;
      }

      // ── Stale-mining recovery (H4) ──
      // If the domain is still 'mining', never re-trigger. Instead, check
      // whether mining has exceeded the stale threshold; if so, reset the
      // status so a future tick can pick the domain up again.
      if (domain.status === 'mining') {
        // Ensure we have a pending entry with a miningStartedAt baseline
        // so future ticks can measure elapsed time.
        if (!pending) {
          DiscoveryCronManager.pendingJobs.set(domainId, {
            domainId,
            triggeredAt: now,
            miningStartedAt: now,
          });
        } else if (pending.miningStartedAt == null) {
          pending.miningStartedAt = now;
        }
        const entry = DiscoveryCronManager.pendingJobs.get(domainId)!;
        const elapsed = now - (entry.miningStartedAt ?? entry.triggeredAt);
        if (elapsed > STALE_MINING_MS) {
          try {
            await domainEntityStore.updateDomainStatus(domainId, 'active');
            Zotero.debug(`[Leadero] Reset stale mining status for ${domainId} (exceeded ${STALE_MINING_MS}ms)`);
            DiscoveryCronManager.pendingJobs.delete(domainId);
          } catch (e) {
           
            Zotero.debug('[Leadero] DiscoveryCronManager: stale reset failed: ' + e);
          }
        }
        continue;
      }

      // ── Dedup (H5) ──
      // If we already triggered mining for this domain recently and it
      // hasn't transitioned out of 'mining' yet (handled above), skip.
      // This guards against the CronScheduler's 60s tick and our own 60s
      // tick both observing the overdue job within the same window.
      if (pending && now - pending.triggeredAt < STALE_MINING_MS) {
        continue;
      }

      // PipelineEngine singleton mutual exclusion — skip if busy
      let pipelineEngine: any;
      try {
        const mod = await import('../pipeline/PipelineEngine') as any;
        pipelineEngine = mod.default.getInstance();
      } catch (e) {         Zotero.debug("[Leadero] DiscoveryCronManager: " + e);  continue; }
      if (pipelineEngine.isRunning()) {
        Zotero.debug(`[Leadero] Skipping cron mining for ${domainId}: pipeline busy`);
        continue;
      }

      // Mark as triggered BEFORE firing — closes the dedup window so the
      // next 60s tick (ours or the scheduler's) won't re-enter.
      DiscoveryCronManager.pendingJobs.set(domainId, {
        domainId,
        triggeredAt: now,
        miningStartedAt: now,
      });

      // Run incremental mining via PipelineEngine (fire-and-forget)
      try {
        const domainConfig = JSON.parse(domain.config || '{}');
        const miningMode = domainConfig.miningMode || 'quick-scan';
        const sessionId = pipelineEngine.generateSessionId('incremental-project');
        const { incrementalProjectPreset } = await import('../pipeline/presets/research-project');

        pipelineEngine.startPipeline(incrementalProjectPreset, {
          question: `Incremental mining: ${domain.name}`,
          params: { domainId, miningMode },
        } as any, undefined, sessionId).catch((e: any) => {
          Zotero.debug(`[Leadero] cron mining pipeline failed for ${domainId}: ${e}`);
          // Pipeline failed to even start — clear the pending entry so the
          // next tick can retry instead of waiting out STALE_MINING_MS.
          const entry = DiscoveryCronManager.pendingJobs.get(domainId);
          if (entry && entry.triggeredAt === now) {
            DiscoveryCronManager.pendingJobs.delete(domainId);
          }
        });
      } catch (e) {
       
        Zotero.debug(`[Leadero] cron mining trigger failed for ${domainId}: ${e}`);
        DiscoveryCronManager.pendingJobs.delete(domainId);
      }
    }
  }

  /** Stop tick loop and clear in-flight tracking (for cleanup). */
  static destroy(): void {
    if (DiscoveryCronManager.tickTimer !== null) {
      clearInterval(DiscoveryCronManager.tickTimer as unknown as number);
      DiscoveryCronManager.tickTimer = null;
    }
    DiscoveryCronManager.pendingJobs.clear();
  }
}

export default DiscoveryCronManager;