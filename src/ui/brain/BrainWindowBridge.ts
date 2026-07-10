/**
 * BrainWindowBridge - Communication bridge for Brain Dashboard iframe
 *
 * Delegates all request handling to brainHandlers.handleBrainMethod.
 * Protocol matches PostMessageBridge expectations:
 *   request:  { type: 'leadero-req', id, method, payload }
 *   response: { type: 'leadero-res', id, payload }   (payload wraps result/error)
 *   notify:   { type: 'leadero-notify', event, payload }
 *
 * @module ui/brain/BrainWindowBridge
 */

import { BaseWindowBridge } from '../../bridge/BaseWindowBridge';
import { handleBrainMethod } from './brainHandlers';

export class BrainWindowBridge extends BaseWindowBridge {
  initialize(win: Window): void {
    super.initialize(win, 'brainBridge');
  }

  protected async handleRequest(
    method: string,
    payload: any,
    id: string | number,
    source: Window,
  ): Promise<void> {
    const { result, error } = await handleBrainMethod(
      method,
      payload,
      (event: string, p: any) => this.sendNotifyToIframe(event, p),
      (reqId: string | number, res: any, err: string | null) =>
        this.sendResponse(reqId, res, err, source),
      id,
    );

    if (result?._earlyResponse) return;

    this.sendResponse(id, result, error, source);
  }
}
