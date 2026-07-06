/**
 * Protocol bridge handlers — bridge ProtocolStore/ProtocolVersionStore operations.
 *
 * Wraps core protocol stores for the Bridge layer, enabling React UI to manage
 * protocols (list/get/create/update/delete/search) and protocol versions
 * (list/restore).
 */

import type { BridgeContext } from './BridgeContext';
import ProtocolStore from '../../core/protocol/ProtocolStore';
import type { ProtocolFilter } from '../../core/protocol/types';

/** Handle protocol.list action */
export async function handleProtocolList(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const filter: ProtocolFilter = payload || {};
    const protocols = await ProtocolStore.list(filter);
    ctx.notify('progress', { type: 'protocol_list_result', data: protocols });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `protocol.list failed: ${e.message}` });
  }
}

/** Handle protocol.get action */
export async function handleProtocolGet(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const protocol = await ProtocolStore.get(payload?.id);
    ctx.notify('progress', { type: 'protocol_get_result', data: protocol });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `protocol.get failed: ${e.message}` });
  }
}

/** Handle protocol.create action */
export async function handleProtocolCreate(ctx: BridgeContext, payload: any): Promise<void> {
  const { name, category, subcategory, purpose, parameters, steps, source, tags } = payload || {};
  if (!name?.trim() || !category) {
    ctx.notify('progress', { type: 'error', error: 'protocol.create: name 和 category 必填' });
    return;
  }
  try {
    const protocol = await ProtocolStore.create({
      name, category, subcategory, purpose,
      parameters: parameters || {},
      steps: steps || [],
      source: source || { type: 'manual' },
      tags: tags || [],
    });
    ctx.notify('progress', { type: 'protocol_created', data: protocol });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `protocol.create failed: ${e.message}` });
  }
}

/** Handle protocol.update action */
export async function handleProtocolUpdate(ctx: BridgeContext, payload: any): Promise<void> {
  const { id, changes, changeSummary } = payload || {};
  if (!id) {
    ctx.notify('progress', { type: 'error', error: 'protocol.update: id 必填' });
    return;
  }
  try {
    const updated = await ProtocolStore.update(id, changes || {}, changeSummary);
    ctx.notify('progress', { type: 'protocol_updated', data: updated });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `protocol.update failed: ${e.message}` });
  }
}

/** Handle protocol.delete action */
export async function handleProtocolDelete(ctx: BridgeContext, payload: any): Promise<void> {
  const { id } = payload || {};
  if (!id) {
    ctx.notify('progress', { type: 'error', error: 'protocol.delete: id 必填' });
    return;
  }
  try {
    const success = await ProtocolStore.softDelete(id);
    ctx.notify('progress', { type: 'protocol_deleted', data: { id, success } });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `protocol.delete failed: ${e.message}` });
  }
}

/** Handle protocol.search action */
export async function handleProtocolSearchParams(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const protocols = await ProtocolStore.searchByParameters(payload?.query || '');
    ctx.notify('progress', { type: 'protocol_search_result', data: protocols });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `protocol.search failed: ${e.message}` });
  }
}

/** Handle protocol.relate action — associate protocol with a paper */
export async function handleProtocolRelateToPaper(ctx: BridgeContext, payload: any): Promise<void> {
  const { protocolId, paperItemId } = payload || {};
  if (!protocolId || !paperItemId) {
    ctx.notify('progress', { type: 'error', error: 'protocol.relate: protocolId 和 paperItemId 必填' });
    return;
  }
  try {
    await ProtocolStore.update(protocolId, {
      source: { type: 'paper', itemId: paperItemId },
    }, '关联论文');
    ctx.notify('progress', { type: 'protocol_related', data: { protocolId, paperItemId } });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `protocol.relate failed: ${e.message}` });
  }
}
