/**
 * HubWindowBridge — Hub 窗口的 host 侧 Bridge。
 * P1 仅 handle locale.getAll（i18n 必需）。
 * P2-P5 各功能接入时，在此 switch 内追加对应方法 handler（聚合各现有 Bridge 的方法）。
 *
 * 模式参考：src/ui/tracking/TrackingWindowBridge.ts
 */
import { BaseWindowBridge } from '../../bridge/BaseWindowBridge';
import { resolveAllLocaleKeys } from '../../bridge/localeBatch';

export class HubWindowBridge extends BaseWindowBridge {
  initialize(win: Window): void {
    super.initialize(win, 'hubBridge');  // 暴露 win.__hubBridge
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
        case 'locale.getAll': {
          result = resolveAllLocaleKeys();
          break;
        }

        // === 图谱（P2：聚合 Brain/PaperGraph/Discovery） ===
        case 'brain.getNetwork': {
          const { default: relationBuilder } = await import('../../core/brain/RelationBuilder');
          result = await relationBuilder.expandNetwork(
            payload?.seedConcepts || [],
            payload?.depth ?? 2,
            payload?.maxNodes ?? 30,
          );
          break;
        }
        case 'citation.buildGraph': {
          const { default: builder } = await import('../../core/citation/CitationGraphBuilder');
          result = await builder.buildGraph(payload?.itemId, payload?.depth ?? 2);
          break;
        }
        case 'discovery.getEntityGraph': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          result = await store.getEntityGraph(payload?.domainId, payload?.entityType);
          break;
        }
        default:
          error = `Unknown hub method: ${method}`;
      }
    } catch (e: any) {
      error = e.message || String(e);
    }

    this.sendResponse(id, result, error, source);
  }
}
