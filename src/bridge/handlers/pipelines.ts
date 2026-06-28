/**
 * Pipeline bridge handlers — bridge PipelineStore/PipelineVersionStore operations.
 *
 * Wraps core pipeline stores for the Bridge layer, enabling React UI to manage
 * pipelines (list/get/create/update/delete/parse/serialize/validate) and pipeline versions
 * (list/restore).
 */

import type { BridgeContext } from './BridgeContext';
import PipelineStore from '../../core/protocol/PipelineStore';
import PipelineVersionStore from '../../core/protocol/PipelineVersionStore';
import { parseMarkdown, serializeStepsToMarkdown, validateMarkdown } from '../../core/protocol/MarkdownPipelineParser';
import type { PipelineFilter } from '../../core/protocol/types';

/** Handle pipeline.list action */
export async function handlePipelineList(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const filter: PipelineFilter = payload || {};
    const pipelines = await PipelineStore.list(filter);
    ctx.notify('progress', { type: 'pipeline_list_result', data: pipelines });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.list failed: ${e.message}` });
  }
}

/** Handle pipeline.get action */
export async function handlePipelineGet(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const pipeline = await PipelineStore.get(payload?.id);
    ctx.notify('progress', { type: 'pipeline_get_result', data: pipeline });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.get failed: ${e.message}` });
  }
}

/** Handle pipeline.create action */
export async function handlePipelineCreate(ctx: BridgeContext, payload: any): Promise<void> {
  const { name, description, category, markdownSource, tags } = payload || {};
  if (!name?.trim() || !markdownSource) {
    ctx.notify('progress', { type: 'error', error: 'pipeline.create: name 和 markdownSource 必填' });
    return;
  }
  try {
    const pipeline = await PipelineStore.create({ name, description, category, markdownSource, tags });
    ctx.notify('progress', { type: 'pipeline_created', data: pipeline });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.create failed: ${e.message}` });
  }
}

/** Handle pipeline.update action */
export async function handlePipelineUpdate(ctx: BridgeContext, payload: any): Promise<void> {
  const { id, markdown, changeSummary } = payload || {};
  if (!id || !markdown) {
    ctx.notify('progress', { type: 'error', error: 'pipeline.update: id 和 markdown 必填' });
    return;
  }
  try {
    const updated = await PipelineStore.updateMarkdown(id, markdown, changeSummary);
    ctx.notify('progress', { type: 'pipeline_updated', data: updated });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.update failed: ${e.message}` });
  }
}

/** Handle pipeline.delete action */
export async function handlePipelineDelete(ctx: BridgeContext, payload: any): Promise<void> {
  const { id } = payload || {};
  if (!id) {
    ctx.notify('progress', { type: 'error', error: 'pipeline.delete: id 必填' });
    return;
  }
  try {
    const success = await PipelineStore.softDelete(id);
    ctx.notify('progress', { type: 'pipeline_deleted', data: { id, success } });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.delete failed: ${e.message}` });
  }
}

/** Handle pipeline.parse action */
export async function handlePipelineParseMarkdown(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const parsed = parseMarkdown(payload?.markdown || '');
    ctx.notify('progress', { type: 'pipeline_parsed', data: parsed });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.parse failed: ${e.message}` });
  }
}

/** Handle pipeline.serialize action */
export async function handlePipelineSerialize(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const markdown = serializeStepsToMarkdown(payload?.name || '', payload?.steps || [], payload?.notes);
    ctx.notify('progress', { type: 'pipeline_serialized', data: { markdown } });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.serialize failed: ${e.message}` });
  }
}

/** Handle pipeline.validate action */
export async function handlePipelineValidate(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const result = validateMarkdown(payload?.markdown || '');
    ctx.notify('progress', { type: 'pipeline_validated', data: result });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.validate failed: ${e.message}` });
  }
}

/** Handle pipeline.versions action */
export async function handlePipelineVersionList(ctx: BridgeContext, payload: any): Promise<void> {
  try {
    const versions = await PipelineVersionStore.list(payload?.id);
    ctx.notify('progress', { type: 'pipeline_versions_result', data: versions });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.versions failed: ${e.message}` });
  }
}

/** Handle pipeline.restore action */
export async function handlePipelineVersionRestore(ctx: BridgeContext, payload: any): Promise<void> {
  const { id, version } = payload || {};
  if (!id || version == null) {
    ctx.notify('progress', { type: 'error', error: 'pipeline.restore: id 和 version 必填' });
    return;
  }
  try {
    const success = await PipelineVersionStore.restore(id, version);
    ctx.notify('progress', { type: 'pipeline_restored', data: { id, version, success } });
  } catch (e: any) {
    ctx.notify('progress', { type: 'error', error: `pipeline.restore failed: ${e.message}` });
  }
}
