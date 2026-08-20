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
  // M-13: guard the payload. `const { soulId } = payload` threw on undefined
  // payloads, and an undefined soulId silently diverged between bridges
  // (SidebarBridge's spread-overwrite cleared the field; ChatWindowBridge's
  // !== undefined guard ignored it).
  const { soulId: newSoulId } = payload || {};
  if (!newSoulId || typeof newSoulId !== "string") {
    Zotero.debug("[Leadero] switchSoul ignored: missing/invalid soulId");
    return;
  }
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
  const { content, parentId } = payload || {};
  const api = ctx.getApi();
  if (!api) return;

  try {
    await api.zotero.saveNote(content, parentId);
    await ctx.addSystemMessage(getString("action-save-note-success"));
  } catch (_err: any) {
    Zotero.debug("[Leadero] saveAsNote failed: " + _err); // L-16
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
  const { articles } = payload || {};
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
        // Zotero integration: Skip individual failures, continue with next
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
      // M-15: unified label-based lookup. `reader._internalReader._pageLabels`
      // does not exist (the data lives in `_state.pageLabels`, 0-based) — the
      // old branch was dead code, and its `i=1 / i-1` indexing was off by one
      // anyway. Numeric labels now ALSO resolve via the label table: a PDF
      // with roman-numbered front matter maps label "5" to a different
      // physical page than `numeric - 1`, and the label table is what the
      // user sees in the reader's page box.
      let reader: any = await (Zotero.Reader as any).open(pdfAttId);
      // Reader.open() returns undefined when the tab is already open — find existing reader
      if (!reader) {
        reader = (Zotero.Reader as any)._readers?.find(
          (r: any) => r.itemID === pdfAttId,
        );
      }
      const labels = reader?._internalReader?._state?.pageLabels;
      const wanted = pageLabel.trim();
      let idx = -1;
      if (Array.isArray(labels)) {
        idx = labels.findIndex(
          (l: any) => l != null && String(l).trim() === wanted,
        );
      }
      if (idx >= 0) {
        try {
          reader._internalReader.navigate({ pageIndex: idx });
        } catch {
          // Zotero integration: navigation failed, PDF is still open
        }
        return;
      }
      // Labels not loaded yet (PDF still initializing) — hand the label to
      // the reader's native resolver instead of guessing a physical index.
      location.pageLabel = wanted;
    }

    // Zotero.Reader.open(itemID, location, options) — the location object is
    // the 2nd param itself (reader.js:2872), not wrapped in a {location} bag.
    if (Object.keys(location).length > 0) {
      await (Zotero.Reader as any).open(pdfAttId, location);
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

/** Handle selectItem action — select an item in the main Zotero items list */
export function handleSelectItem(ctx: BridgeContext, payload: any): void {
  const { itemId } = payload || {};
  if (!itemId) return;

  const item = Zotero.Items.get(itemId);
  if (!item) {
    ctx.notify("navigateToPdfFailed", { itemId, reason: "item-not-found" });
    return;
  }

  const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
  if (zoteroPane) {
    zoteroPane.selectItems([itemId]);
  }
}

/**
 * Handle addPaperToLibrary action — import an external recommended paper
 * by DOI into the library, filed under the same collections as the source
 * (currently open) item. Falls back to library root when the source item
 * belongs to no collection.
 */
export async function handleAddPaperToLibrary(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { doi, title, sourceItemId } = payload || {};
  if (!doi) return;

  try {
    const MetadataExtractor = (
      await import("../../core/metadata/MetadataExtractor")
    ).default;
    const metadata = await MetadataExtractor.extract("doi", doi);

    let newItemId = metadata.success ? metadata.zoteroItemId : undefined;
    if (!newItemId && metadata.success) {
      // Translate did not create the item — create manually
      newItemId =
        (await MetadataExtractor.createItemFromMetadata(metadata)) ?? undefined;
    }
    if (!newItemId) {
      ctx.notify("progress", {
        type: "recommend_add_failed",
        sessionId: ctx.getState().sessionId,
        error: getString("recommend-add-failed", {
          args: { title: title || metadata.title || doi },
        }),
      });
      return;
    }

    // File under the source item's collections (source item = the paper the
    // recommendation panel is showing; user chose "add to its collections")
    if (sourceItemId) {
      const sourceItem = Zotero.Items.get(sourceItemId);
      const newItem = Zotero.Items.get(newItemId);
      if (sourceItem && newItem) {
        const collections = sourceItem.getCollections();
        const current = newItem.getCollections();
        const merged = Array.from(new Set([...current, ...collections]));
        newItem.setCollections(merged);
        await newItem.saveTx();
      }
    }

    // Refresh the recommend panel so the paper flips to "in library"
    const { PaperRecommendService } = await import(
      "../../core/crosslink/PaperRecommendService"
    );
    if (sourceItemId) {
      PaperRecommendService.invalidateCache(sourceItemId);
    }

    ctx.notify("progress", {
      type: "recommend_added",
      sessionId: ctx.getState().sessionId,
      itemId: newItemId,
      doi,
      title: title || metadata.title,
    });
  } catch (e: any) {
    ctx.notify("progress", {
      type: "recommend_add_failed",
      sessionId: ctx.getState().sessionId,
      error: getString("recommend-add-failed", {
        args: { title: title || doi },
      }),
    });
    Zotero.debug("[Leadero] addPaperToLibrary error: " + toErrorMessage(e));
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
