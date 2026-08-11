/**
 * misc handlers — attachItems/importArticles/cancelReview/undo/switchSoul/saveAsNote.
 *
 * Shared between SidebarBridge and ChatWindowBridge.
 */

import undoStore from "../../core/agent/UndoStore";
import noteVersionStore from "../../core/notes/NoteVersionStore";
import { getString } from "../../utils/locale";
import { toErrorMessage } from "../../utils/error";
import type { BridgeContext } from "./BridgeContext";

/** Handle switchSoul action */
export async function handleSwitchSoul(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { soulId: newSoulId } = payload;
  ctx.setState({ soulId: newSoulId });
  const SoulManager = (await import("../../core/soul/SoulManager")).default;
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
      ctx.notify("progress", {
        type: "zotero_selection_changed",
        info: { items: itemData },
      });
    }
  } catch (e) {
    Zotero.debug("[Leadero] attachItems selection listener error: " + e);
  }
}

/** Handle saveAsNote action — 存笔记到 Zotero，可选挂到指定文献（parentId）。
 *
 * 前端已传入 content + parentId（从会话 context.itemId 取），handler 无需再
 * 重新 getMessages 查找消息（避免 LIMIT 50 截断导致找不到）。 */
export async function handleSaveAsNote(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { content, parentId } = payload;
  const api = ctx.getApi();
  if (!api) return;

  try {
    await api.zotero.saveNote(content, parentId);
    await ctx.addSystemMessage(getString("action-save-note-success"));
  } catch (_err: any) {
    ctx.notify("progress", {
      type: "error",
      sessionId: ctx.getState().sessionId,
      error: getString("chat-error-save-note"),
    });
  }
}

/** Handle importArticles action */
export async function handleImportArticles(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { articles } = payload;
  if (!Array.isArray(articles) || articles.length === 0) return;

  try {
    let imported = 0;
    let failed = 0;
    for (const article of articles) {
      try {
        const item = new (Zotero as any).Item("journalArticle");
        if (article.title) item.setField("title", article.title);
        if (article.authors) {
          // authors can be string ("Liao; Smith") or string[] (["Liao", "Smith"])
          // depending on the upstream tool — normalize before splitting.
          const rawList: string[] = Array.isArray(article.authors)
            ? article.authors
            : String(article.authors).split(/[,;]/);
          const creators = rawList.map((name: string) => {
            const parts = name.trim().split(/\s+/);
            const lastName = parts.pop() || name.trim();
            const firstName = parts.join(" ");
            return {
              firstName,
              lastName,
              creatorTypeID: (Zotero as any).CreatorTypes.getID("author"),
            };
          });
          item.setCreators(creators);
        }
        if (article.year) item.setField("date", article.year);
        if (article.doi) item.setField("DOI", article.doi);
        if (article.abstract) item.setField("abstractNote", article.abstract);
        if (article.url) item.setField("url", article.url);
        await item.saveTx();
        imported++;
      } catch {
        // Skip individual failures, continue with next
        failed++;
      }
    }
    if (imported > 0) {
      await ctx.addSystemMessage(
        getString("lit-imported-to-zotero", { args: { count: imported } }),
      );
    }
    if (failed > 0) {
      await ctx.addSystemMessage(
        getString("lit-import-failed-count", { args: { count: failed } }),
      );
    }
  } catch (err: any) {
    ctx.notify("progress", {
      type: "error",
      sessionId: ctx.getState().sessionId,
      error: getString("chat-error-import", { args: { error: err.message } }),
    });
  }
}

/** Handle cancelReview action */
export function handleCancelReview(ctx: BridgeContext): void {
  ctx.notify("progress", {
    type: "cancel_review",
    sessionId: ctx.getState().sessionId,
  });
}

/** Handle navigateToPdf action — open a PDF and optionally jump to a page */
export async function handleNavigateToPdf(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { itemId, pageLabel, pageIndex, annotationKey } = payload || {};
  if (!itemId) return;

  try {
    const item = Zotero.Items.get(itemId);
    if (!item) {
      // 文献不在当前 Zotero 库中（如跨设备索引未同步）——通知前端给出反馈，
      // 而非静默返回。sendToBackend 是 fire-and-forget，必须由后端推事件。
      ctx.notify("navigateToPdfFailed", { itemId, reason: "item-not-found" });
      return;
    }

    // Find first PDF attachment
    const { getFirstPdfAttachment } =
      await import("../../core/pdf/PdfTextProvider");
    const pdfAttId = getFirstPdfAttachment(itemId);
    if (!pdfAttId) {
      ctx.notify("navigateToPdfFailed", {
        itemId,
        reason: "no-pdf-attachment",
      });
      return;
    }

    // Build location — priority: annotationKey > pageIndex > pageLabel
    let location: any = {};

    if (annotationKey) {
      location.annotationID = annotationKey;
    } else if (pageIndex !== undefined) {
      location.pageIndex = pageIndex;
    } else if (pageLabel) {
      const numeric = parseInt(pageLabel, 10);
      if (!isNaN(numeric) && String(numeric) === pageLabel.trim()) {
        location.pageIndex = numeric - 1;
      } else {
        // Non-numeric label (e.g. "iv"): open first, then lookup in _pageLabels
        let reader: any = await (Zotero.Reader as any).open(pdfAttId);
        // Reader.open() returns undefined when the tab is already open — find existing reader
        if (!reader) {
          reader = (Zotero.Reader as any)._readers?.find(
            (r: any) => r.itemID === pdfAttId,
          );
        }
        const labels = reader?._internalReader?._pageLabels;
        if (labels) {
          for (let i = 1; i < labels.length; i++) {
            if (String(labels[i]) === pageLabel.trim()) {
              location = { pageIndex: i - 1 };
              break;
            }
          }
        }
        if (location.pageIndex !== undefined) {
          try {
            (reader as any)._internalReader._lastView.currentPageNumber =
              location.pageIndex + 1;
          } catch {
            /* navigation failed, PDF is still open */
          }
        }
        return;
      }
    }

    if (Object.keys(location).length > 0) {
      await (Zotero.Reader as any).open(pdfAttId, { location });
    } else {
      await (Zotero.Reader as any).open(pdfAttId);
    }
  } catch (e: any) {
    ctx.notify("progress", {
      type: "error",
      sessionId: ctx.getState().sessionId,
      error: getString("chat-error-open-pdf", {
        args: { error: toErrorMessage(e) },
      }),
    });
  }
}

/** Handle navigateToChat action — load a historical session and scroll to a message */
export async function handleNavigateToChat(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { sessionId, timestamp } = payload || {};
  if (!sessionId) return;

  try {
    ctx.setState({ sessionId, sessionPersisted: true });
    const PermissionManager = (
      await import("../../core/security/PermissionManager")
    ).default;
    PermissionManager.clearSessionCache(sessionId);
    ctx.notify("progress", {
      type: "session_changed",
      sessionId,
      scrollToTimestamp: timestamp,
    });
  } catch (e: any) {
    ctx.notify("progress", {
      type: "error",
      sessionId: ctx.getState().sessionId,
      error: getString("chat-error-load-session", {
        args: { error: toErrorMessage(e) },
      }),
    });
  }
}

/** Handle executeUndo action */
export async function handleExecuteUndo(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { sessionId: sid } = payload || {};
  // Sync sessionId if React switched sessions
  if (sid && sid !== ctx.getState().sessionId) {
    ctx.setState({ sessionId: sid });
  }
  const sessionId = ctx.getState().sessionId;
  const entry = undoStore.peek(sessionId);
  if (!entry) {
    ctx.notify("progress", { type: "undo_empty", sessionId });
    return;
  }
  try {
    await entry.undoAction();
    undoStore.pop(sessionId); // Remove only on success
    await ctx.addSystemMessage(
      getString("undo-action-undone", {
        args: { description: entry.description },
      }),
    );
    ctx.notify("progress", {
      type: "undo_success",
      sessionId,
      info: { description: entry.description },
    });
    // Sync updated undo stack state to UI
    const nextEntry = undoStore.peek(sessionId);
    ctx.notify("progress", {
      type: "undo_state",
      sessionId,
      info: nextEntry ? { description: nextEntry.description } : {},
      metadata: { depth: undoStore.getDepth(sessionId) },
    });
  } catch (err: any) {
    // Keep entry in stack so user can retry
    ctx.notify("progress", {
      type: "undo_failed",
      sessionId,
      info: { message: err.message || "Unknown error" },
    });
  }
}

/** Handle getUndoState — return current undo stack info for a session */
export async function handleGetUndoState(
  ctx: BridgeContext,
  payload: any,
): Promise<any> {
  const sessionId = payload?.sessionId || ctx.getState().sessionId;
  const depth = undoStore.getDepth(sessionId);
  const entry = undoStore.peek(sessionId);
  return {
    depth,
    description: entry?.description || null,
  };
}

/** Handle listNoteVersions action — return version list for a note */
export async function handleListNoteVersions(
  _ctx: BridgeContext,
  payload: any,
): Promise<any> {
  const { noteId, limit } = payload || {};
  if (!noteId) throw new Error(getString("chat-error-note-id-required"));

  const versions = await noteVersionStore.listVersions(noteId, limit || 20);
  return versions.map((v) => ({
    id: v.id,
    noteId: v.noteId,
    source: v.source,
    toolName: v.toolName,
    sessionId: v.sessionId,
    createdAt: v.createdAt,
    contentPreview: (v.content || "").slice(0, 200),
  }));
}

/** Handle restoreNoteVersion action — restore a note to a specific version */
export async function handleRestoreNoteVersion(
  ctx: BridgeContext,
  payload: any,
): Promise<any> {
  const { versionId } = payload || {};
  if (!versionId) throw new Error(getString("chat-error-version-id-required"));

  const success = await noteVersionStore.restoreVersion(versionId);
  if (!success) throw new Error(getString("chat-error-version-not-found"));

  ctx.notify("progress", {
    type: "note_version_restored",
    sessionId: ctx.getState().sessionId,
    info: { versionId },
  });

  return { success: true };
}
