/**
 * BrainWindowBridge - Communication bridge for Brain Dashboard iframe
 *
 * Simplified version of ChatWindowBridge, handles brain API routing only.
 * Protocol matches PostMessageBridge expectations:
 *   request:  { type: 'leadero-req', id, method, payload }
 *   response: { type: 'leadero-res', id, payload }   (payload wraps result/error)
 *   notify:   { type: 'leadero-notify', event, payload }
 *
 * @module ui/brain/BrainWindowBridge
 */

export class BrainWindowBridge {
  private win: Window | null = null;
  private iframeWindow: Window | null = null;
  private destroyed = false;

  initialize(win: Window): void {
    this.win = win;
    (win as any).__brainBridge = this;
  }

  setIframeWindow(iframeWindow: Window): void {
    this.iframeWindow = iframeWindow;
  }

  handleIframeMessage(data: any, source: Window): void {
    if (this.destroyed) return;
    if (!data || typeof data !== 'object') return;

    const type = data.type || '';
    if (type === 'leadero-req' && data.id != null) {
      // Dispatch via setTimeout to decouple from postMessage event
      // and catch async errors reliably (same pattern as ChatWindowBridge)
      setTimeout(() => {
        this.handleRequest(data.method, data.payload, data.id, source).catch((e: any) => {
          this.sendResponse(data.id, null, e.message || String(e), source);
        });
      }, 0);
    } else if (type === 'leadero-notify') {
      // PostMessageBridge.notify() sends { type: 'leadero-notify', event, payload }
      this.handleNotify(data.event, data.payload);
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
        case 'brain.getStats': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          result = await store.getStats();
          break;
        }
        case 'brain.searchKnowledge': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          result = await store.searchKnowledge(
            payload?.query || '',
            payload?.filters || {},
            payload?.page || 1,
            payload?.pageSize || 20,
          );
          break;
        }
        case 'brain.getConcept': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          result = await store.getKnowledge(payload?.id);
          break;
        }
        case 'brain.deleteKnowledge': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          await store.deleteKnowledge(payload?.ids || []);
          result = { success: true };
          break;
        }
        case 'brain.excludeConcept': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          const concept = await store.getKnowledge(payload?.conceptId);
          if (concept) {
            await store.deleteKnowledge([concept.id]);
            if (payload?.addToExclusion) {
              const { getPrefDynamic, setPrefDynamic } = await import('../../utils/prefs');
              const existing = getPrefDynamic('brain.excludedTags') as string || '';
              const tags = existing ? existing.split('\n') : [];
              if (!tags.includes(concept.concept)) {
                tags.push(concept.concept);
                setPrefDynamic('brain.excludedTags', tags.join('\n'));
              }
            }
          }
          result = { success: true };
          break;
        }
        case 'brain.getNetwork': {
          const { default: relationBuilder } = await import('../../core/brain/RelationBuilder');
          result = await relationBuilder.expandNetwork(
            payload?.seedConcepts || [],
            payload?.depth || 2,
            payload?.maxNodes || 30,
          );
          break;
        }
        case 'brain.exportKnowledge': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          result = await store.exportKnowledge(payload?.ids, payload?.format || 'json');
          break;
        }
        case 'brain.getAllDomains': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          result = await store.getAllDomains();
          break;
        }
        case 'brain.getTopConcepts': {
          const { default: store } = await import('../../core/brain/AcademicBrainStore');
          result = await store.getTopConcepts(payload?.limit || 20);
          break;
        }
        default:
          error = `Unknown brain method: ${method}`;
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
      // PostMessageBridge resolves with data.payload
      // Always wrap in payload so the caller can read the result
      source.postMessage(
        {
          type: 'leadero-res',
          id,
          payload: error
            ? { success: false, error }
            : { success: true, data: result },
        },
        '*',
      );
    } catch {
      // Window may have closed
    }
  }

  private handleNotify(_event: string, _payload: any): void {
    // Fire-and-forget notifications from Brain Dashboard
  }

  destroy(): void {
    this.destroyed = true;
    this.win = null;
    this.iframeWindow = null;
  }
}
