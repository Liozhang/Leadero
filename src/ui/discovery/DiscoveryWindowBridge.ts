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
import { restoreUndefined, replaceUndefined } from '../../bridge/PostMessageBridge';

/** All locale keys used by Discovery Dashboard React UI */
const DISCOVERY_LOCALE_KEYS: string[] = [
  // Navigation
  'discovery-empty-desc', 'discovery-empty-title', 'discovery-title',
  // DomainList
  'discovery-create-first', 'discovery-domains-title', 'discovery-no-domains',
  'discovery-refresh',
  'discovery-status-active', 'discovery-status-archived', 'discovery-status-draft',
  'discovery-status-mining', 'discovery-status-paused',
  // CreateWizard — steps
  'discovery-step-basic', 'discovery-step-mining', 'discovery-step-review',
  'discovery-step1-keywords', 'discovery-step1-name', 'discovery-step1-scope',
  'discovery-step2-scoping', 'discovery-step3-mining',
  // CreateWizard — form
  'discovery-add', 'discovery-back', 'discovery-cancel', 'discovery-create-btn',
  'discovery-create-error', 'discovery-create-title', 'discovery-creating',
  'discovery-domain-name', 'discovery-keyword-placeholder', 'discovery-keywords-required',
  'discovery-name-placeholder', 'discovery-name-required', 'discovery-next',
  'discovery-review-title', 'discovery-scope', 'discovery-scope-placeholder',
  'discovery-seed-keywords',
  // DomainDetail Tabs
  'discovery-tab-company', 'discovery-tab-conference', 'discovery-tab-dataset',
  'discovery-tab-funding_agency', 'discovery-tab-institution', 'discovery-tab-journal',
  'discovery-tab-key_paper', 'discovery-tab-lab', 'discovery-tab-opensource_project',
  'discovery-tab-patent', 'discovery-tab-regulation', 'discovery-tab-standard',
  'discovery-tab-grant',
  'discovery-entity-total',
  'discovery-group-academic', 'discovery-group-industry', 'discovery-group-resources',
  'discovery-tab-overview', 'discovery-tab-researcher', 'discovery-tab-technology',
  // EntityCard
  'discovery-confidence', 'discovery-delete', 'discovery-edit',
  'discovery-in-library', 'discovery-in-library-short',
  'discovery-show-less', 'discovery-show-more',
  'discovery-source-ai', 'discovery-source-manual',
  'discovery-entity-card-menu',
  // EntityDetailView actions
  'discovery-entity-deep-research',
  'discovery-entity-deep-research-starting',
  'discovery-action-failed',
  // ManualEntityForm
  'discovery-add-entity', 'discovery-description-required', 'discovery-edit-entity',
  'discovery-entities-load-error',
  'discovery-entity-desc-placeholder', 'discovery-entity-description', 'discovery-entity-details',
  'discovery-entity-name', 'discovery-entity-name-placeholder', 'discovery-entity-type',
  'discovery-save', 'discovery-save-error', 'discovery-saving',
  // Entity types
  'discovery-type-company', 'discovery-type-conference', 'discovery-type-dataset',
  'discovery-type-funding_agency', 'discovery-type-institution', 'discovery-type-journal',
  'discovery-type-grant',
  'discovery-type-key_paper', 'discovery-type-lab', 'discovery-type-opensource_project',
  'discovery-type-patent', 'discovery-type-regulation',
  'discovery-type-researcher', 'discovery-type-standard',
  'discovery-type-technology',
  // Entity fields
  'discovery-field-affiliation', 'discovery-field-category', 'discovery-field-ccf-level',
  'discovery-field-amount', 'discovery-field-assignee',
  'discovery-field-citations', 'discovery-field-country',
  'discovery-field-deadline', 'discovery-field-doi',
  'discovery-field-effective-date',
  'discovery-field-format', 'discovery-field-h-index', 'discovery-field-impact-factor',
  'discovery-field-industry', 'discovery-field-jurisdiction', 'discovery-field-language', 'discovery-field-location',
  'discovery-field-organization',
  'discovery-field-parent-institution', 'discovery-field-patent-number',
  'discovery-field-principal-investigator',
  'discovery-field-program-code',
  'discovery-field-publisher', 'discovery-field-regulatory-body',
  'discovery-field-repository-url', 'discovery-field-size',
  'discovery-field-status', 'discovery-field-type', 'discovery-field-version', 'discovery-field-year',
  // Relations
  'discovery-relation-affiliated_with', 'discovery-relation-collaborates_with',
  'discovery-relation-competes_with', 'discovery-relation-developed_by',
  'discovery-relation-funded_by', 'discovery-relation-presented_at',
  'discovery-relation-publishes_in', 'discovery-relation-uses_technology',
  'discovery-relation-works_at',
  // Activity
  'discovery-activity-discovery', 'discovery-activity-error', 'discovery-activity-insight',
  'discovery-activity-milestone', 'discovery-activity-relation', 'discovery-activity-update',
  'discovery-load-more', 'discovery-no-activity', 'discovery-recent-activity',
  // Mining
  'discovery-cancel-mining', 'discovery-mining-domain', 'discovery-mining-info-desc',
  'discovery-mining-info-title', 'discovery-mining-phase-relations',
  'discovery-mining-phase-scoping', 'discovery-mining-phase-search',
  'discovery-mining-phase-synthesis', 'discovery-mining-start-failed',
  'discovery-mining-title', 'discovery-mining-wait', 'discovery-start-mining', 'discovery-start-research',
  // Actions
  'discovery-delete-confirm', 'discovery-delete-domain', 'discovery-delete-domain-confirm',
  'discovery-delete-domain-confirm-again', 'discovery-delete-domain-error', 'discovery-pause', 'discovery-resume',
  // Search
  'discovery-search-placeholder',
  // Detail / Entity
  'discovery-detail-title', 'discovery-entities', 'discovery-loading', 'discovery-no-entities',
  'discovery-updated',
  // Graph
  'discovery-entity-graph', 'discovery-no-relations',
  // Evidence
  'discovery-evidence-title', 'discovery-no-evidence', 'discovery-evidence-open-source',
  'discovery-evidence-confidence-high', 'discovery-evidence-confidence-medium',
  'discovery-evidence-confidence-low', 'discovery-evidence-type-pdf-text',
  'discovery-evidence-type-webpage', 'discovery-evidence-type-academic-search',
  'discovery-evidence-type-imported', 'discovery-evidence-type-ai-reasoning',
  'discovery-evidence-excerpt', 'discovery-evidence-time', 'discovery-evidence-source',
  'discovery-entity-detail-back', 'discovery-entity-relations-title',
  'discovery-entity-evidence-title',
  // Mining mode + follow frequency
  'discovery-mining-mode-label', 'discovery-mining-mode-quick', 'discovery-mining-mode-deep',
  'discovery-mining-mode-quick-hint', 'discovery-mining-mode-deep-hint',
  'discovery-follow-frequency-label', 'discovery-follow-manual', 'discovery-follow-daily',
  'discovery-follow-weekly', 'discovery-follow-biweekly', 'discovery-follow-manual-hint',
  'discovery-follow-7days', 'discovery-follow-monthly', 'discovery-follow-3months',
  // Tooltip keys
  'discovery-domain-menu', 'discovery-error-close', 'discovery-entity-menu',
  'discovery-mining-config-close', 'discovery-form-close',
  'discovery-cron-config-title', 'discovery-manual-mine-btn',
  'discovery-mining-config', 'discovery-mining-config-title',
  // Shared UI components
  'error-boundary-message', 'error-boundary-retry',
  'markdown-loading', 'searchable-select-no-match',
  // Task Overview (embedded from Research)
  'research-status-executing', 'research-status-paused', 'research-status-completed', 'research-status-failed',
  'research-report-tab-report', 'research-report-tab-bibliography', 'research-report-tab-evidence-map',
  'research-report-empty', 'research-bibliography-empty',
  // Evidence Map tab (used via CompletedResearchView embedded in TaskOverviewView)
  'research-evidence-map-empty', 'research-evidence-map-stat-entries',
  'research-evidence-map-stat-linked', 'research-evidence-map-stat-contradictions',
  'research-evidence-map-contradictions-title', 'research-evidence-map-list-title',
  'research-evidence-map-untitled', 'research-evidence-map-warnings-title',
  // Semantic progress direction hints (ActiveResearchView embedded in TaskOverviewView)
  'research-direction-on_track', 'research-direction-exploring',
  'research-direction-narrowing', 'research-direction-stuck', 'research-direction-pivoting',
  'research-metric-evidence', 'research-metric-dimensions', 'research-metric-learnings',
  'research-report-date',
  'research-resume', 'research-cancel',
  'research-tool-calls',
  'research-dimensions-title', 'research-sections-title',
  'research-phase-exploration', 'research-phase-deep-dive', 'research-phase-outline',
  'research-phase-writing', 'research-phase-review',
  // Research Project (Domain Discovery mining) — 4-phase pipeline labels
  'research-project-phase-exploration', 'research-project-phase-investigation',
  'research-project-phase-relation-building', 'research-project-phase-domain-synthesis',
  // Time formatting (used by DomainList formatTimeAgo)
  'time-just-now', 'time-minutes-ago', 'time-hours-ago', 'time-days-ago',
];

export class DiscoveryWindowBridge {
  private iframeWindow: Window | null = null;
  private destroyed = false;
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

  /** Throttle timer for mining progress notifications (M5). */
  private progressThrottleTimer: ReturnType<typeof setTimeout> | null = null;
  /** Pending throttled mining progress payload (M5). */
  private pendingProgressEvent: any = null;

  initialize(win: Window): void {
    // Set on the XUL parent window (not iframe). The iframe uses __bridge (set by index.tsx).
    (win as any).__discoveryBridge = this;
  }

  setIframeWindow(iframeWindow: Window): void {
    this.iframeWindow = iframeWindow;
  }

  handleIframeMessage(data: any, source: Window): void {
    if (this.destroyed) return;
    if (!data || typeof data !== 'object') return;

    const type = data.type || '';
    if (type === 'leadero-req' && data.id != null) {
      const payload = restoreUndefined(data.payload);
      setTimeout(() => {
        this.handleRequest(data.method, payload, data.id, source).catch((e: any) => {
          this.sendResponse(data.id, null, e.message || String(e), source);
        });
      }, 0);
    } else if (type === 'leadero-notify') {
      const payload = restoreUndefined(data.payload);
      setTimeout(() => {
        try { this.handleNotify(data.event, payload); }
        catch (_e) { Zotero.debug('[Leadero] Discovery bridge handleNotify error: ' + _e); }
      }, 0);
    }
  }

  private async handleRequest(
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
            // DB query failed or timed out — return empty instead of hanging
            result = [];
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
                this.handleMiningFailure(domainId, 'already_running').catch((e) => {
                  Zotero.debug(`[Leadero] startMining already_running rollback failed: ${e}`);
                });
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
          const api2 = buildLeaderoAPI();
          const localeMap: Record<string, string> = {};
          for (const key of DISCOVERY_LOCALE_KEYS) {
            try { localeMap[key] = api2.locale.getString(key); }
            catch { localeMap[key] = key; }
          }
          result = localeMap;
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

  private sendResponse(
    id: string | number,
    result: any,
    error: string | null,
    source: Window,
  ): void {
    if (this.destroyed) return;
    try {
      if (source.closed) return;
      source.postMessage(
        {
          type: 'leadero-res',
          id,
          payload: replaceUndefined(error
            ? { success: false, error }
            : { success: true, data: result }),
        },
        '*',
      );
    } catch {
      // Window may have closed
    }
  }

  private handleNotify(_event: string, _payload: any): void {
    // Fire-and-forget notifications from Discovery Dashboard
  }

  /**
   * Push a notification to the Discovery iframe via postMessage.
   *
   * M5: mining progress events (type='detail' inside discovery.miningProgress)
   * fire on every iteration. Throttle at 200ms to prevent iframe postMessage
   * flooding + excessive React re-renders. Terminal events (done/error) and
   * phase changes are NOT throttled — they must reach the UI immediately.
   */
  sendNotifyToIframe(event: string, payload: any): void {
    if (this.destroyed) return;

    const isThrottleable = event === 'discovery.miningProgress'
      && payload?.stage === 'executing'
      && payload?.type !== 'phase';

    if (isThrottleable) {
      this.pendingProgressEvent = payload;
      if (!this.progressThrottleTimer) {
        this.progressThrottleTimer = setTimeout(() => {
          this.progressThrottleTimer = null;
          const ev = this.pendingProgressEvent;
          this.pendingProgressEvent = null;
          if (ev && !this.destroyed) this.dispatchNotify('discovery.miningProgress', ev);
        }, 200);
      }
      return;
    }

    this.dispatchNotify(event, payload);
  }

  private dispatchNotify(event: string, payload: any): void {
    try {
      const target = this.iframeWindow;
      if (!target || (target as any).closed) return;
      target.postMessage(
        { type: 'leadero-notify', event, payload: replaceUndefined(payload) },
        '*',
      );
    } catch {
      // Window may have closed
    }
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
      } catch (e) {
        Zotero.debug('[Leadero] handleMiningFailure: close mining runs failed: ' + e);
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
    } catch (e) {
      Zotero.debug('[Leadero] handleMiningFailure failed: ' + e);
    }
  }

  destroy(): void {
    this.destroyed = true;
    // Clear throttle timer (M5) — must happen before any further postMessage.
    if (this.progressThrottleTimer) {
      clearTimeout(this.progressThrottleTimer);
      this.progressThrottleTimer = null;
    }
    this.pendingProgressEvent = null;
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
    this.iframeWindow = null;
  }
}