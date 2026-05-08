/**
 * misc handlers — attachItems/importArticles/cancelReview/undo/switchSoul/saveAsNote.
 *
 * Shared between SidebarBridge and ChatWindowBridge.
 */

import undoStore from '../../core/agent/UndoStore';
import type { BridgeContext } from './BridgeContext';

/** Handle switchSoul action */
export async function handleSwitchSoul(ctx: BridgeContext, payload: any): Promise<void> {
  const { soulId: newSoulId } = payload;
  ctx.setState({ soulId: newSoulId });
  const SoulManager = (await import('../../core/soul/SoulManager')).default;
  await SoulManager.initialize();
  SoulManager.switchSoul(newSoulId);
}

/** Handle attachItems action */
export function handleAttachItems(ctx: BridgeContext): void {
  try {
    const items = Zotero.getActiveZoteroPane()?.getSelectedItems() || [];
    if (items.length > 0) {
      const itemData = items.map((item: any) => ({
        id: item.id,
        title: item.getDisplayTitle(),
        itemType: item.itemType,
      }));
      ctx.notify('progress', { type: 'zotero_selection_changed', info: { items: itemData } });
    }
  } catch (e) { Zotero.debug("[Leadero] attachItems selection listener error: " + e); }
}

/** Handle saveAsNote action */
export async function handleSaveAsNote(ctx: BridgeContext, payload: any): Promise<void> {
  const { messageId } = payload;
  const api = ctx.getApi();
  if (!api) return;

  try {
    const msgs = await api.chat.getMessages(ctx.getState().sessionId);
    const msg = msgs.find((m: any) => m.id === messageId);
    if (!msg || msg.role !== 'assistant') return;
    await api.zotero.saveNote(msg.content);
    await ctx.addSystemMessage('Saved as Zotero note');
  } catch (err: any) {
    ctx.notify('progress', {
      type: 'error',
      sessionId: ctx.getState().sessionId,
      info: { message: `Save as note failed: ${err.message}` },
    });
  }
}

/** Handle importArticles action */
export async function handleImportArticles(ctx: BridgeContext, payload: any): Promise<void> {
  const { articles } = payload;
  if (!Array.isArray(articles) || articles.length === 0) return;

  try {
    let imported = 0;
    for (const article of articles) {
      try {
        const item = new (Zotero as any).Item('journalArticle');
        if (article.title) item.setField('title', article.title);
        if (article.authors) {
          const creators = article.authors.split(/[,;]/).map((name: string) => {
            const parts = name.trim().split(/\s+/);
            const lastName = parts.pop() || name.trim();
            const firstName = parts.join(' ');
            return { firstName, lastName, creatorTypeID: (Zotero as any).CreatorTypes.getID('author') };
          });
          item.setCreators(creators);
        }
        if (article.year) item.setField('date', article.year);
        if (article.doi) item.setField('DOI', article.doi);
        if (article.abstract) item.setField('abstractNote', article.abstract);
        if (article.url) item.setField('url', article.url);
        await item.saveTx();
        imported++;
      } catch {
        // Skip individual failures, continue with next
      }
    }
    if (imported > 0) {
      await ctx.addSystemMessage(`Imported ${imported} article(s) to Zotero.`);
    }
  } catch (err: any) {
    ctx.notify('progress', {
      type: 'error',
      sessionId: ctx.getState().sessionId,
      error: `Import failed: ${err.message}`,
    });
  }
}

/** Handle cancelReview action */
export function handleCancelReview(ctx: BridgeContext): void {
  ctx.notify('progress', {
    type: 'cancel_review',
    sessionId: ctx.getState().sessionId,
  });
}

/** Handle executeUndo action */
export async function handleExecuteUndo(ctx: BridgeContext, payload: any): Promise<void> {
  const { sessionId: sid } = payload || {};
  // Sync sessionId if React switched sessions
  if (sid && sid !== ctx.getState().sessionId) {
    ctx.setState({ sessionId: sid });
  }
  const sessionId = ctx.getState().sessionId;
  const entry = undoStore.pop(sessionId);
  if (!entry) {
    ctx.notify('progress', { type: 'undo_empty', sessionId });
    return;
  }
  try {
    await entry.undoAction();
    await ctx.addSystemMessage(`${entry.description} — 已撤销`);
    ctx.notify('progress', {
      type: 'undo_success',
      sessionId,
      info: { description: entry.description },
    });
  } catch (err: any) {
    ctx.notify('progress', {
      type: 'undo_failed',
      sessionId,
      info: { message: err.message || 'Unknown error' },
    });
  }
}
