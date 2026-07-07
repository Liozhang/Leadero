/**
 * PipelineWindowBridge - Communication bridge for Methods iframe
 *
 * Handles protocol.* and pipeline.* method routing for the independent window.
 * Uses dot notation (e.g., 'protocol.list') vs camelCase in chat sidebar.
 *
 * Protocol matches PostMessageBridge expectations:
 *   request:  { type: 'leadero-req', id, method, payload }
 *   response: { type: 'leadero-res', id, payload }   (payload wraps result/error)
 *   notify:   { type: 'leadero-notify', event, payload }
 *
 * @module ui/pipeline/PipelineWindowBridge
 */

import { BaseWindowBridge } from '../../bridge/BaseWindowBridge';
import ProtocolStore from '../../core/protocol/ProtocolStore';
import PipelineStore from '../../core/protocol/PipelineStore';
import ProtocolVersionStore from '../../core/protocol/ProtocolVersionStore';
import PipelineVersionStore from '../../core/protocol/PipelineVersionStore';
import { parseMarkdown, serializeStepsToMarkdown, validateMarkdown } from '../../core/protocol/MarkdownPipelineParser';
import { resolveAllLocaleKeys } from '../../bridge/localeBatch';

export class PipelineWindowBridge extends BaseWindowBridge {
  initialize(win: Window): void {
    super.initialize(win, 'pipelineBridge');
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
        // Locale — required by iframe initLocaleCache (see react/utils/locale.ts).
        // 10 个兄弟窗口 bridge 都注册了此 handler, pipeline 此前遗漏导致 Methods 页面文案全裸 key。
        case 'locale.getAll': {
          result = resolveAllLocaleKeys();
          break;
        }
        // Protocol methods (dot notation — window layer)
        case 'protocol.list':
          result = await ProtocolStore.list(payload);
          break;
        case 'protocol.get':
          result = await ProtocolStore.get(payload?.id);
          break;
        case 'protocol.create':
          result = await ProtocolStore.create(payload);
          break;
        case 'protocol.update':
          result = await ProtocolStore.update(payload?.id, payload?.changes, payload?.changeSummary);
          break;
        case 'protocol.delete':
          result = await ProtocolStore.softDelete(payload?.id);
          break;
        case 'protocol.search':
          result = await ProtocolStore.searchByParameters(payload?.query || '');
          break;
        case 'protocol.versions':
          result = await ProtocolVersionStore.list(payload?.id);
          break;
        case 'protocol.restore':
          result = await ProtocolVersionStore.restore(payload?.id, payload?.version);
          break;

        // Pipeline methods (dot notation)
        case 'pipeline.list':
          result = await PipelineStore.list(payload);
          break;
        case 'pipeline.get':
          result = await PipelineStore.get(payload?.id);
          break;
        case 'pipeline.create':
          result = await PipelineStore.create(payload);
          break;
        case 'pipeline.update':
          result = await PipelineStore.updateMarkdown(payload?.id, payload?.markdown, payload?.changeSummary);
          break;
        case 'pipeline.delete':
          result = await PipelineStore.softDelete(payload?.id);
          break;
        case 'pipeline.parseMarkdown':
          result = parseMarkdown(payload?.markdown || '');
          break;
        case 'pipeline.serialize':
          result = { markdown: serializeStepsToMarkdown(payload?.name || '', payload?.steps || [], payload?.notes) };
          break;
        case 'pipeline.validate':
          result = validateMarkdown(payload?.markdown || '');
          break;
        case 'pipeline.versions':
          result = await PipelineVersionStore.list(payload?.id);
          break;
        case 'pipeline.restore':
          result = await PipelineVersionStore.restore(payload?.id, payload?.version);
          break;

        default:
          error = `Unknown pipeline method: ${method}`;
      }
    } catch (e: any) {
      error = e instanceof Error ? e.message : String(e);
    }

    this.sendResponse(id, result, error, source);
  }
}
