/**
 * DiscoveryWindowBridge — Communication bridge for Domain Discovery iframe.
 *
 * Follows BrainWindowBridge pattern. Handles discovery API + locale routing.
 * Protocol:
 *   request:  { type: 'leadero-req', id, method, payload }
 *   response: { type: 'leadero-res', id, payload }   (payload wraps { success, data/error })
 *   notify:   { type: 'leadero-notify', event, payload }
 *
 * @module ui/discovery/DiscoveryWindowBridge
 */

import { buildLeaderoAPI } from '../../bridge/LeaderoAPI';
import { BaseWindowBridge, restoreUndefined } from '../../bridge/BaseWindowBridge';
import { resolveAllLocaleKeys } from '../../bridge/localeBatch';

export class DiscoveryWindowBridge extends BaseWindowBridge {
  /**
   * Tracks active mining per domain so cancel/cleanup can target the right
   * pipeline session and MiningRun.
   *
   * previousStatus records the domain status BEFORE startMining flipped it
   * to 'mining' so cancel/error can roll back to the correct user-facing
   * status (H3) instead of always forcing 'active'.
   */
  private miningSessions = new Map<string, {
    sessionId: string;
    miningRunId: string | null;
    previousStatus: import('../../types/discovery').DomainStatus;
  }>();

  initialize(win: Window): void {
    super.initialize(win, 'discoveryBridge');
  }

  /** Override: throttle mining progress (executing, non-phase) at 200ms */
  override sendNotifyToIframe(event: string, payload: any): void {
    if (this.destroyed) return;
    const isThrottleable = event === 'discovery.miningProgress'
      && payload?.stage === 'executing'
      && payload?.type !== 'phase';
    this.throttleNotify(event, payload, isThrottleable);
  }

  protected async handleRequest(
    method: string,
    payload: any,
    id: string | number,
    source: Window,
  ): Promise<void> {
    let result: any = null;
    let error: string | null = null;

    try {
      switch (method) {
        // === Domain CRUD ===
        case 'discovery.listDomains': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          try {
            result = await Promise.race([
              store.listDomains(),
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('DB query timed out')), 5000)
              ),
            ]);
          } catch (dbErr: any) {
            // DB query failed or timed out — surface the error to the UI
            // rather than silently returning an empty list. Users must see
            // feedback when their data can't be loaded.
            error = dbErr?.message || 'Failed to load domains';
          }
          break;
        }
        case 'discovery.createDomain': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          // Embed mining mode and follow frequency into domain config
          const configPayload = {
            ...payload,
            config: JSON.stringify({
              cronEnabled: false,
              cronSchedule: '',
              miningMode: payload?.miningMode || 'deep-mining',
              followFrequency: payload?.followFrequency || 'manual',
            }),
          };
          result = await store.createDomain(configPayload);
          break;
        }
        case 'discovery.updateDomain': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          await store.updateDomain(payload?.id, payload?.patch);
          result = true;
          break;
        }
        case 'discovery.deleteDomain': {
          if (!payload?.id) { error = 'deleteDomain: missing domain id'; break; }
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          await store.deleteDomain(payload.id);
          result = true;
          break;
        }
        case 'discovery.pauseDomain': {
          // F2: route through DomainManager for validated transition
          const { default: domainManager } = await import('../../core/discovery/DomainManager');
          await domainManager.transitionStatus(payload?.id, 'paused');
          result = true;
          break;
        }
        case 'discovery.resumeDomain': {
          // F2: route through DomainManager for validated transition
          const { default: domainManager } = await import('../../core/discovery/DomainManager');
          await domainManager.transitionStatus(payload?.id, 'active');
          result = true;
          break;
        }

        // === Mining ===
        case 'discovery.startMining': {
          const { default: engine } = await import('../../core/pipeline/PipelineEngine');
          const pipelineEngine = engine.getInstance();

          if (pipelineEngine.isRunning()) {
            error = `Mining already running (pipeline busy)`;
            break;
          }

          const domainId = payload?.domainId;
          if (!domainId) { error = 'domainId is required'; break; }

          // H3: capture previousStatus BEFORE startMining flips it to 'mining'.
          // Preset's beforePipeline performs the actual transition via
          // domainManager.startMining, which validates via transitionStatus.
          const { default: domainEntityStore } = await import('../../core/discovery/DomainEntityStore');
          const existingDomain = await domainEntityStore.getDomain(domainId);
          if (!existingDomain) {
            error = `Domain ${domainId} not found`;
            break;
          }
          const previousStatus = existingDomain.status as import('../../types/discovery').DomainStatus;

          const miningMode = payload?.miningMode || 'deep-mining';
          const sessionId = pipelineEngine.generateSessionId('research-project');
          this.miningSessions.set(domainId, { sessionId, miningRunId: null, previousStatus });

          const config: Record<string, any> = {
            question: `Mining domain: ${domainId}`,
            params: { domainId, miningMode },
          };

          // Respond immediately, then fire-and-forget pipeline
          result = { started: true, sessionId };
          this.sendResponse(id, result, null, source);

          (async () => {
            try {
              const { researchProjectPreset } = await import('../../core/pipeline/presets/research-project');
              const pipelineResult = await pipelineEngine.startPipeline(
                researchProjectPreset,
                config as any,
                (event: any) => {
                  // Capture miningRunId emitted by preset via mutable state on success.
                  // The preset reports sessionId in progress events; the actual
                  // MiningRun id is stored on RunState._miningRunId. Since we
                  // can't read RunState from here, we rely on the session → run
                  // lookup done lazily in cancelMining.
                  this.sendNotifyToIframe('discovery.miningProgress', { ...event, domainId });
                  if (event.stage === 'done') {
                    this.sendNotifyToIframe('discovery.miningComplete', { domainId });
                    this.miningSessions.delete(domainId);
                  } else if (event.stage === 'error') {
                    this.sendNotifyToIframe('discovery.miningError', { domainId, error: event.detail });
                    this.miningSessions.delete(domainId);
                    // H3: roll back to previousStatus (not hardcoded 'active').
                    // H1: also close any running MiningRun for this domain.
                    this.handleMiningFailure(domainId, event.detail).catch(() => { /* best effort */ });
                  }
                },
                sessionId,
              );
              // M1: PipelineEngine returns a fake-success result with
              // data.error='already_running' when another pipeline is busy.
              // The pre-check `isRunning()` above can race with another
              // caller between the check and startPipeline. Detect the
              // sentinel and roll back domain status so UI doesn't stay
              // stuck on 'mining'.
              if (pipelineResult?.data?.error === 'already_running') {
                this.sendNotifyToIframe('discovery.miningError', {
                  domainId,
                  error: 'Mining already running (pipeline busy)',
                });
                this.miningSessions.delete(domainId);
                // best-effort rollback; ignored on failure
                this.handleMiningFailure(domainId, 'already_running').catch(() => { /* best effort */ });
              }
            } catch (e: any) {
              this.sendNotifyToIframe('discovery.miningError', { domainId, error: e.message });
              this.miningSessions.delete(domainId);
              this.handleMiningFailure(domainId, e.message).catch(() => { /* best effort */ });
            }
          })();

          return; // Skip unified sendResponse
        }
        case 'discovery.cancelMining': {
          const domainId = payload?.domainId;
          if (!domainId) { error = 'domainId is required'; break; }
          const session = this.miningSessions.get(domainId);
          if (session) {
            const { default: engine } = await import('../../core/pipeline/PipelineEngine');
            await engine.getInstance().cancel(session.sessionId);
            // H1: mark the MiningRun as cancelled via completeMiningRun so it
            // doesn't stay 'running' forever.
            // H3: restore domain to previousStatus (not hardcoded 'active').
            await this.handleMiningFailure(domainId, 'cancelled');
            this.miningSessions.delete(domainId);
          } else {
            // H1: zombie mining — domain stuck in 'mining' but no active session.
            // Roll back and close orphaned runs.
            await this.handleMiningFailure(domainId, 'cancelled');
          }
          result = true;
          break;
        }

        // === Domain State ===
        case 'discovery.getDomainState': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          const domain = await store.getDomain(payload?.domainId);
          if (!domain) { error = `Domain ${payload?.domainId} not found`; break; }
          const [entityCounts, activities] = await Promise.all([
            store.getDomainEntityCounts(payload?.domainId),
            store.getActivities(payload?.domainId, 1, 10),
          ]);
          result = { domain, entityCounts, recentActivities: activities.items };
          break;
        }

        // === Cron Tracking ===
        case 'discovery.enableTracking': {
          const { default: DiscoveryCronManager } = await import('../../core/discovery/DiscoveryCronManager');
          const job = await DiscoveryCronManager.enableTracking(
            payload?.domainId,
            payload?.cronExpr,
          );
          result = job;
          break;
        }
        case 'discovery.disableTracking': {
          const { default: DiscoveryCronManager } = await import('../../core/discovery/DiscoveryCronManager');
          await DiscoveryCronManager.disableTracking(payload?.domainId);
          result = true;
          break;
        }
        case 'discovery.updateDomainConfig': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          await store.updateDomain(payload?.domainId, { config: payload?.config });
          result = true;
          break;
        }

        // === Entities ===
        case 'discovery.getEntities': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          result = await store.getEntities(
            payload?.domainId,
            payload?.entityType,
            payload?.page || 1,
            payload?.pageSize || 20,
            payload?.sortBy,
          );
          break;
        }
        case 'discovery.searchEntities': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          result = await store.searchEntities(payload?.domainId, payload?.query);
          break;
        }
        case 'discovery.addEntity': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          result = await store.addEntity(payload);
          break;
        }
        case 'discovery.updateEntity': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          await store.updateEntity(payload?.entityId, payload?.patch);
          // Return updated entity so discRequest recognizes success (L17)
          const updated = await store.getEntity(payload?.entityId);
          result = updated;
          break;
        }
        case 'discovery.deleteEntity': {
          if (!payload?.entityId) { error = 'deleteEntity: missing entity id'; break; }
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          await store.deleteEntity(payload.entityId);
          result = { deleted: true };
          break;
        }
        case 'discovery.getEntityDetail': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          const entity = await store.getEntity(payload?.entityId);
          if (!entity) { error = `Entity ${payload?.entityId} not found`; break; }
          const [relations, evidence] = await Promise.all([
            store.getRelationsForEntity(payload?.entityId),
            store.getEvidenceForEntity(payload?.entityId),
          ]);
          result = { entity, relations, evidence };
          break;
        }

        // === Evidence ===
        case 'discovery.getEvidenceForEntity': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          result = await store.getEvidenceForEntity(payload?.entityId);
          break;
        }

        // === Relations ===
        case 'discovery.getEntityGraph': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          result = await store.getEntityGraph(payload?.domainId, payload?.entityType);
          break;
        }

        // === Activities ===
        case 'discovery.getActivities': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          result = await store.getActivities(
            payload?.domainId,
            payload?.page || 1,
            payload?.pageSize || 20,
          );
          break;
        }
        case 'discovery.markActivityRead': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          await store.markActivityRead(payload?.activityId);
          result = true;
          break;
        }

        // === Library Cross-Reference ===
        case 'discovery.checkLibrary': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          result = await store.checkLibrary(payload?.entityNames, payload?.entityType);
          break;
        }

        // === Entity Tracking ===
        case 'entityTracker.check': {
          const { entityTracker } = await import('../../core/entityTracking');
          result = await entityTracker.check(payload?.entityId);
          break;
        }

        // === URL / URI opening (runs in XUL context) ===
        case 'discovery.openUrl': {
          if (payload?.url) {
            Zotero.launchURL(payload.url);
            result = true;
          }
          break;
        }
        case 'discovery.openZoteroUri': {
          if (payload?.uri) {
            Zotero.launchURL(payload.uri);
            result = true;
          }
          break;
        }
        case 'discovery.importArticle': {
          const { article } = payload;
          if (!article) { error = 'article is required'; break; }
          try {
            const item = new (Zotero as any).Item('journalArticle');
            if (article.title) item.setField('title', article.title);
            if (article.doi) item.setField('DOI', article.doi);
            if (article.abstract) item.setField('abstractNote', article.abstract);
            if (article.url) item.setField('url', article.url);
            await item.saveTx();
            result = { imported: true, itemId: item.id };
          } catch (e: any) {
            error = e.message || String(e);
          }
          break;
        }

        case 'discovery.startDeepResearch': {
          // Launch Deep Research (task mode) from Discovery context.
          // Non-blocking: progress forwarded as discovery.taskProgress events.
          const { default: engine } = await import('../../core/pipeline/PipelineEngine');
          const pipelineEngine = engine.getInstance();

          if (pipelineEngine.isRunning()) {
            this.sendNotifyToIframe('discovery.taskProgress', { error: 'already_running' });
            result = { rejected: true };
            break;
          }

          const sessionId = pipelineEngine.generateSessionId('research-task');
          const question = payload?.question
            || `Deep investigation: ${payload?.entityName || 'unknown'} (${payload?.entityType || 'entity'})`;
          const domainId = payload?.domainId;
          const domainName = payload?.domainName || '';

          // Build config with parent domain context
          const config: Record<string, any> = { question };
          if (domainId) config.parentDomainId = domainId;
          if (domainName) config.parentDomainName = domainName;
          if (payload?.topicName) config.topicName = payload?.topicName;
          if (payload?.keywords) config.keywords = payload?.keywords;
          if (payload?.field) config.field = payload?.field;

          // Respond immediately with sessionId
          this.sendResponse(id, { started: true, sessionId, domainId }, null, source);

          // Load preset and fire-and-forget
          (async () => {
            const { researchTaskPreset } = await import('../../core/pipeline/presets/research-task');
            pipelineEngine.startPipeline(researchTaskPreset, config as Parameters<typeof pipelineEngine.startPipeline>[1], (event: any) => {
              this.sendNotifyToIframe('discovery.taskProgress', { ...event, domainId });
            }, sessionId).then((pipelineResult: any) => {
              const report = pipelineResult?.data?.report;
              if (report?.fullContent) {
                this.sendNotifyToIframe('discovery.taskProgress', { stage: 'done', sessionId, domainId, report });
              } else {
                this.sendNotifyToIframe('discovery.taskProgress', { stage: 'done', sessionId, domainId });
              }
            }).catch((e: any) => {
              this.sendNotifyToIframe('discovery.taskProgress', { stage: 'error', sessionId, domainId, error: e.message || String(e) });
            });
          })();

          return; // Skip unified sendResponse
        }

        // === Task Session (PipelineEngine delegation) ===
        case 'discovery.getTaskSession': {
          const sid = payload?.sessionId;
          if (!sid) { error = 'sessionId is required'; break; }
          const { default: engine } = await import('../../core/pipeline/PipelineEngine');
          const session = await engine.getInstance().getSession(sid);
          if (!session) { error = `Session ${sid} not found`; break; }
          result = {
            sessionId: session.sessionId,
            question: session.question,
            status: session.status,
            createdAt: session.createdAt,
            updatedAt: session.updatedAt,
            report: null, // Report stored in PipelineResult, not on session
            error: session.error,
            researchCollectionId: session.outputCollectionId,
          };
          break;
        }
        case 'discovery.resumeTask': {
          const sid = payload?.sessionId;
          if (!sid) { error = 'sessionId is required'; break; }
          const { default: engine } = await import('../../core/pipeline/PipelineEngine');
          const pipelineEngine = engine.getInstance();
          if (pipelineEngine.isRunning()) {
            this.sendNotifyToIframe('discovery.taskProgress', { error: 'already_running' });
            result = { rejected: true };
            break;
          }
          const domainId = payload?.domainId;
          pipelineEngine.resumePipeline(sid, (event: any) => {
            this.sendNotifyToIframe('discovery.taskProgress', { ...event, domainId });
          }).then((pipelineResult: any) => {
            const report = pipelineResult?.data?.report;
            if (report?.fullContent) {
              this.sendNotifyToIframe('discovery.taskProgress', { stage: 'done', sessionId: sid, domainId, report });
            } else {
              this.sendNotifyToIframe('discovery.taskProgress', { stage: 'done', sessionId: sid, domainId });
            }
          }).catch((e: any) => {
            this.sendNotifyToIframe('discovery.taskProgress', { stage: 'error', sessionId: sid, domainId, error: e.message || String(e) });
          });
          result = { started: true, sessionId: sid };
          break;
        }
        case 'discovery.cancelTask': {
          const sid = payload?.sessionId;
          if (!sid) { error = 'sessionId is required'; break; }
          const { default: engine } = await import('../../core/pipeline/PipelineEngine');
          await engine.getInstance().cancel(sid);
          result = { success: true };
          break;
        }
        case 'discovery.openItem': {
          const itemId = payload?.itemId;
          if (!itemId) { error = 'itemId is required'; break; }
          const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
          if (zoteroPane) zoteroPane.selectItems([itemId]);
          result = { success: true };
          break;
        }

        // === i18n ===
        case 'locale.getString': {
          const api = buildLeaderoAPI();
          result = api.locale.getString(payload?.key, payload?.args);
          break;
        }
        case 'locale.getAll': {
          result = resolveAllLocaleKeys();
          break;
        }

        default:
          error = `Unknown discovery method: ${method}`;
      }
    } catch (e: any) {
      error = e.message || String(e);
    }

    this.sendResponse(id, result, error, source);
  }

  /**
   * H1 + H3: cancel/error cleanup.
   *
   * - Closes all 'running' MiningRun rows for the domain (marks 'failed'
   *   with the given error detail, e.g. 'cancelled').
   * - Restores the domain to its previousStatus (recorded before startMining)
   *   instead of hardcoding 'active'. Falls back to 'active' if no record
   *   exists (legacy/zombie state).
   */
  private async handleMiningFailure(domainId: string, errorDetail: string): Promise<void> {
    try {
      const { default: domainEntityStore } = await import('../../core/discovery/DomainEntityStore');
      const { default: domainManager } = await import('../../core/discovery/DomainManager');

      // H1: close orphaned 'running' MiningRuns for this domain.
      try {
        const runs = await domainEntityStore.getMiningRuns(domainId);
        for (const run of runs) {
          if (run.status === 'running') {
            await domainEntityStore.completeMiningRun(run.id, { error: errorDetail });
          }
        }
      } catch {
        // best-effort cleanup of orphaned runs; ignored
      }

      // H3: restore previousStatus (avoid hardcoded 'active').
      const session = this.miningSessions.get(domainId);
      const targetStatus = session?.previousStatus ?? 'active';
      const current = await domainEntityStore.getDomain(domainId);
      if (current && current.status === 'mining') {
        try {
          await domainManager.transitionStatus(domainId, targetStatus);
        } catch {
          // transitionStatus may reject if previousStatus is somehow not a
          // valid transition from 'mining' (shouldn't happen — previousStatus
          // was the prior state). Fall back to direct write.
          await domainEntityStore.updateDomainStatus(domainId, targetStatus);
        }
      }
    } catch {
      // best-effort cleanup; ignored
    }
  }

  destroy(): void {
    this.destroyThrottle();
    // Cancel all running mining sessions and roll back domain state.
    // Cancelled sessions are saved as 'paused' — user can clean up on next window open.
    for (const [domainId, session] of this.miningSessions.entries()) {
      (async () => {
        try {
          const { default: engine } = await import('../../core/pipeline/PipelineEngine');
          await engine.getInstance().cancel(session.sessionId);
        } catch { /* already stopping */ }
        // H1: also close MiningRun + H3 restore previousStatus
        this.handleMiningFailure(domainId, 'cancelled').catch(() => { /* best effort */ });
      })();
    }
    this.miningSessions.clear();
    super.destroy();
  }
}
