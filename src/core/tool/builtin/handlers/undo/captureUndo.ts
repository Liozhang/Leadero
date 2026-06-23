/**
 * Undo support — revert-action builder.
 *
 * Called by ToolManager AFTER a write-tool executes, with `(toolName, args,
 * result, preState)`. Returns either:
 *   - null           → operation is not reversible (or nothing to undo)
 *   - { description, revert } → ToolManager pushes this onto the undo stack
 *
 * `revert` MUST be idempotent and defensive: best-effort restores that swallow
 * per-item errors so a single failure does not abort the whole revert.
 *
 * Switch arms mirror capturePreState.ts and are grouped by domain.
 *
 * Heavy DB restores are wrapped in Zotero.DB.executeTransaction so they commit
 * atomically — partial reverts would leave the library in an inconsistent state.
 */

/** Max items per Zotero.DB.executeTransaction to avoid transaction timeouts. */
const TX_CHUNK = 50;

export async function captureUndo(
  toolName: string,
  args: any,
  result: any,
  preState: any,
): Promise<{ description: string; revert: () => Promise<void> } | null> {
  try {
    switch (toolName) {
      case "modify-tags": {
        const states: Array<{ id: number; tags: string[] }> = preState || [];
        return {
          description: `Update tags on ${(args.itemIds || []).length} item(s)`,
          revert: async () => {
            for (let i = 0; i < states.length; i += TX_CHUNK) {
              const batch = states.slice(i, i + TX_CHUNK);
              await Zotero.DB.executeTransaction(async () => {
                for (const state of batch) {
                  const item = await Zotero.Items.getAsync(state.id);
                  if (!item) continue;
                  const currentTags = item.getTags();
                  for (const t of currentTags) item.removeTag(t.tag);
                  for (const tag of state.tags) item.addTag(tag);
                  await item.save();
                }
              });
            }
          },
        };
      }
      case "update-item-field": {
        const states: Array<{ id: number; value: string }> = preState || [];
        const field: string = args.field || "";
        return {
          description: `Update ${field} on ${(args.itemIds || (args.itemId ? [args.itemId] : [])).length} item(s)`,
          revert: async () => {
            for (let i = 0; i < states.length; i += TX_CHUNK) {
              const batch = states.slice(i, i + TX_CHUNK);
              await Zotero.DB.executeTransaction(async () => {
                for (const state of batch) {
                  const item = await Zotero.Items.getAsync(state.id);
                  if (!item) continue;
                  item.setField(field, state.value);
                  await item.save();
                }
              });
            }
          },
        };
      }
      case "replace-note-content": {
        const originalContent: string = preState;
        if (originalContent === null) return null;
        return {
          description: "Update note",
          revert: async () => {
            const n = await Zotero.Items.getAsync(args.noteId);
            if (n) { n.setNote(originalContent); await n.saveTx(); }
          },
        };
      }
      case "append-to-note":
      case "replace-in-note":
      case "insert-at-heading":
      case "add-citation-to-note": {
        const originalContent: string = preState || "";
        const label = toolName === "replace-in-note" ? "Replace in note" :
                      toolName === "insert-at-heading" ? "Insert at heading" :
                      "Append to note";
        return {
          description: label,
          revert: async () => {
            const n = await Zotero.Items.getAsync(args.noteId);
            if (n) { n.setNote(originalContent); await n.saveTx(); }
          },
        };
      }
      case "delete-item": {
        const deletedIds: number[] = (result?.results || [])
          .filter((r: any) => r.success)
          .map((r: any) => r.itemId);
        return {
          description: `Delete ${deletedIds.length} item(s)`,
          revert: async () => {
            for (let i = 0; i < deletedIds.length; i += TX_CHUNK) {
              const batch = deletedIds.slice(i, i + TX_CHUNK);
              await Zotero.DB.executeTransaction(async () => {
                for (const id of batch) {
                  const item = await Zotero.Items.getAsync(id);
                  if (item) { item.deleted = false; await item.save(); }
                }
              });
            }
          },
        };
      }
      case "delete-note": {
        const noteId: number = args.noteId;
        return {
          description: "Delete note",
          revert: async () => {
            const note = await Zotero.Items.getAsync(noteId);
            if (note) { note.deleted = false; await note.saveTx(); }
          },
        };
      }
      case "create-collection": {
        const collectionId: number = result?.id;
        if (!collectionId) return null;
        return {
          description: `Create collection "${result?.name || ""}"`,
          revert: async () => {
            const c = await Zotero.Collections.getAsync(collectionId);
            if (c) { c.deleted = true; await c.saveTx(); }
          },
        };
      }
      case "delete-collection": {
        const collectionId: number = args.collectionId;
        return {
          description: `Delete collection "${result?.name || args.collectionId || ""}"`,
          revert: async () => {
            const c = await Zotero.Collections.getAsync(collectionId);
            if (c) { c.deleted = false; await c.saveTx(); }
          },
        };
      }
      case "move-items-to-collection": {
        const itemIds: number[] = args.itemIds || [];
        const toCollectionId: number = args.toCollectionId;
        const preCollections: Array<{ itemId: number; collectionIds: number[] }> = preState || [];
        return {
          description: `Move ${itemIds.length} item(s) to collection`,
          revert: async () => {
            for (let i = 0; i < preCollections.length; i += TX_CHUNK) {
              const batch = preCollections.slice(i, i + TX_CHUNK);
              await Zotero.DB.executeTransaction(async () => {
                const target = await Zotero.Collections.getAsync(toCollectionId);
                if (target) await target.removeItems(itemIds);
                for (const pre of batch) {
                  const item = await Zotero.Items.getAsync(pre.itemId);
                  if (!item) continue;
                  const currentCols = new Set(item.getCollections());
                  const originalCols = new Set(pre.collectionIds);
                  for (const colId of currentCols) {
                    if (!originalCols.has(colId)) {
                      const col = await Zotero.Collections.getAsync(colId);
                      if (col) await col.removeItem(item.id);
                    }
                  }
                  for (const colId of originalCols) {
                    if (!currentCols.has(colId)) {
                      const col = await Zotero.Collections.getAsync(colId);
                      if (col) await col.addItem(item.id);
                    }
                  }
                }
              });
            }
          },
        };
      }
      case "import-article": {
        const importedIds: number[] = (result?.results || [])
          .filter((r: any) => r.success)
          .map((r: any) => r.itemId);
        return {
          description: `Import ${importedIds.length} article(s)`,
          revert: async () => {
            for (let i = 0; i < importedIds.length; i += TX_CHUNK) {
              const batch = importedIds.slice(i, i + TX_CHUNK);
              await Zotero.DB.executeTransaction(async () => {
                for (const id of batch) {
                  const item = await Zotero.Items.getAsync(id);
                  if (item) { item.deleted = true; await item.save(); }
                }
              });
            }
          },
        };
      }
      case "create-note":
      case "store-html": {
        const noteId: number = result?.id;
        if (!noteId) return null;
        const mode = result?.mode || "note";
        return {
          description: mode === "snapshot"
            ? `Store HTML snapshot "${result?.title || ""}"`
            : "Create note",
          revert: async () => {
            const item = await Zotero.Items.getAsync(noteId);
            if (item) { item.deleted = true; await item.saveTx(); }
          },
        };
      }
      case "create-annotation": {
        const createdAnnId: number = result?.itemId;
        if (!createdAnnId) return null;
        return {
          description: `Create annotation on attachment ${args.attachmentId}`,
          revert: async () => {
            const ann = await Zotero.Items.getAsync(createdAnnId);
            if (ann) await ann.eraseTx();
          },
        };
      }
      case "update-annotation": {
        const preAnn: { color?: string; comment?: string; text?: string } | null = preState;
        if (!preAnn) return null;
        return {
          description: `Update annotation ${args.annotationId}`,
          revert: async () => {
            const ann = await Zotero.Items.getAsync(args.annotationId);
            if (!ann) return;
            if (preAnn.color !== undefined) ann.annotationColor = preAnn.color;
            if (preAnn.comment !== undefined) ann.annotationComment = preAnn.comment;
            if (preAnn.text !== undefined) ann.annotationText = preAnn.text;
            await ann.saveTx();
          },
        };
      }
      case "delete-annotation": {
        const deletedAnns: Array<{ id: number; parentID: number; data: any }> = preState || [];
        return {
          description: `Delete ${deletedAnns.length} annotation(s)`,
          revert: async () => {
            for (const state of deletedAnns) {
              try {
                const att = await Zotero.Items.getAsync(state.parentID);
                if (att && state.data && (Zotero as any).Annotations?.saveFromJSON) {
                  await (Zotero as any).Annotations.saveFromJSON(att, state.data);
                }
              } catch { /* best-effort restore */ }
            }
          },
        };
      }
      case "link-citations": {
        // Revert: compute diff of relatedKeys and remove new ones
        const states: Array<{ id: number; relatedKeys: string[] }> = preState || [];
        return {
          description: `Link citations (${result?.linked || 0} relations)`,
          revert: async () => {
            for (let i = 0; i < states.length; i += TX_CHUNK) {
              const batch = states.slice(i, i + TX_CHUNK);
              await Zotero.DB.executeTransaction(async () => {
                for (const entry of batch) {
                  const item = Zotero.Items.get(entry.id);
                  if (!item) continue;
                  const currentKeys = new Set(item.relatedItems || []);
                  const originalKeys = new Set(entry.relatedKeys);
                  for (const key of currentKeys) {
                    if (!originalKeys.has(key)) {
                      const target = await Zotero.Items.getByLibraryAndKeyAsync(item.libraryID, key);
                      if (target) item.removeRelatedItem(target);
                    }
                  }
                  await item.save();
                }
              });
            }
          },
        };
      }
      case "import-missing-references": {
        // Undo: delete newly created items + revert new dc:relations
        const pre: { id: number; relatedKeys: string[] } | null = preState;
        if (!pre) return null;
        const newCreatedIds: number[] = (result?.results || [])
          .filter((r: any) => r.success && r.matchMethod && r.matchMethod !== "existing")
          .map((r: any) => r.itemId);
        return {
          description: `Import ${newCreatedIds.length} reference(s)`,
          revert: async () => {
            // Delete newly created items in chunked transactions
            for (let i = 0; i < newCreatedIds.length; i += TX_CHUNK) {
              const batch = newCreatedIds.slice(i, i + TX_CHUNK);
              await Zotero.DB.executeTransaction(async () => {
                for (const id of batch) {
                  const item = await Zotero.Items.getAsync(id);
                  if (item) { item.deleted = true; await item.save(); }
                }
              });
            }
            // Restore original relations on source item (single tx)
            await Zotero.DB.executeTransaction(async () => {
              const sourceItem = Zotero.Items.get(pre.id);
              if (sourceItem) {
                const currentKeys = new Set(sourceItem.relatedItems || []);
                const originalKeys = new Set(pre.relatedKeys);
                for (const key of currentKeys) {
                  if (!originalKeys.has(key)) {
                    const target = await Zotero.Items.getByLibraryAndKeyAsync(sourceItem.libraryID, key);
                    if (target) sourceItem.removeRelatedItem(target);
                  }
                }
                await sourceItem.save();
              }
            });
          },
        };
      }
      // ══════════════════════════════════════════════════════════════
      // NEW — simple operations
      // ══════════════════════════════════════════════════════════════
      case "merge-tags": {
        const tagStates: Array<{ sourceTag: string; itemIds: number[] }> = preState || [];
        const targetTag: string = args.targetTag || "";
        return {
          description: `Merge ${tagStates.length} tag(s) into "${targetTag}"`,
          revert: async () => {
            // Flatten all (tag, itemId) pairs for chunked processing
            const pairs: Array<{ tag: string; itemId: number }> = [];
            for (const ts of tagStates) {
              for (const itemId of ts.itemIds) {
                pairs.push({ tag: ts.sourceTag, itemId });
              }
            }
            for (let i = 0; i < pairs.length; i += TX_CHUNK) {
              const batch = pairs.slice(i, i + TX_CHUNK);
              await Zotero.DB.executeTransaction(async () => {
                for (const { tag, itemId } of batch) {
                  const item = await Zotero.Items.getAsync(itemId);
                  if (item) { item.addTag(tag); await item.save(); }
                }
              });
            }
          },
        };
      }
      case "add-to-collection": {
        const collectionId: number = args.collectionId;
        const preCollections: Array<{ itemId: number; collectionIds: number[] }> = preState || [];
        return {
          description: `Add ${(args.itemIds || []).length} item(s) to collection`,
          revert: async () => {
            const collection = await Zotero.Collections.getAsync(collectionId);
            if (!collection) return;
            for (let i = 0; i < preCollections.length; i += TX_CHUNK) {
              const batch = preCollections.slice(i, i + TX_CHUNK);
              await Zotero.DB.executeTransaction(async () => {
                for (const pre of batch) {
                  if (!pre.collectionIds.includes(collectionId)) {
                    collection.removeItem(pre.itemId);
                  }
                }
              });
            }
          },
        };
      }
      case "remove-from-collection": {
        const collectionId: number = args.collectionId;
        const itemIds: number[] = args.itemIds || [];
        return {
          description: `Remove ${itemIds.length} item(s) from collection`,
          revert: async () => {
            const collection = await Zotero.Collections.getAsync(collectionId);
            if (!collection) return;
            for (let i = 0; i < itemIds.length; i += TX_CHUNK) {
              const batch = itemIds.slice(i, i + TX_CHUNK);
              await Zotero.DB.executeTransaction(async () => {
                for (const id of batch) collection.addItem(id);
              });
            }
          },
        };
      }
      case "set-reading-status": {
        const itemId: number = args.itemId;
        const oldEntry: any = preState;
        return {
          description: `Update reading status for item ${itemId}`,
          revert: async () => {
            const rpm = (await import("../../../../reading/ReadingProgress")).default;
            await rpm.initialize();
            if (oldEntry === null) {
              await rpm.deleteEntry(itemId);
            } else {
              await Zotero.DB.queryAsync(
                "INSERT OR REPLACE INTO leadero_reading_progress " +
                "(item_id, status, progress, last_page, total_pages, priority, " +
                "started_at, finished_at, updated_at, total_reading_time_ms, " +
                "last_read_at, reading_sessions) " +
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                [
                  oldEntry.itemId, oldEntry.status, oldEntry.progress,
                  oldEntry.lastPage, oldEntry.totalPages, oldEntry.priority,
                  oldEntry.startedAt ?? null, oldEntry.finishedAt ?? null,
                  Date.now(), oldEntry.totalReadingTimeMs ?? 0,
                  oldEntry.lastReadAt ?? null,
                  oldEntry.readingSessions ?? 0,
                ],
              );
            }
          },
        };
      }
      // ══════════════════════════════════════════════════════════════
      // NEW — batch operations
      // ══════════════════════════════════════════════════════════════
      case "batch-update-item-fields": {
        const states: Array<{ itemId: number; field: string; oldValue: string }> = preState || [];
        return {
          description: `Batch update fields on ${states.length} item(s)`,
          revert: async () => {
            for (let i = 0; i < states.length; i += TX_CHUNK) {
              const batch = states.slice(i, i + TX_CHUNK);
              await Zotero.DB.executeTransaction(async () => {
                for (const s of batch) {
                  const item = await Zotero.Items.getAsync(s.itemId);
                  if (item) { item.setField(s.field, s.oldValue); await item.save(); }
                }
              });
            }
          },
        };
      }
      case "batch-replace-field": {
        const field: string = args.field || "";
        const states: Array<{ itemId: number; oldValue: string }> = preState || [];
        return {
          description: `Batch replace ${field} on ${states.length} item(s)`,
          revert: async () => {
            for (let i = 0; i < states.length; i += TX_CHUNK) {
              const batch = states.slice(i, i + TX_CHUNK);
              await Zotero.DB.executeTransaction(async () => {
                for (const s of batch) {
                  const item = await Zotero.Items.getAsync(s.itemId);
                  if (item) { item.setField(field, s.oldValue); await item.save(); }
                }
              });
            }
          },
        };
      }
      case "batch-normalize-metadata": {
        const states: Array<{ itemId: number; fields: Record<string, string> }> = preState || [];
        return {
          description: `Batch normalize metadata on ${states.length} item(s)`,
          revert: async () => {
            for (let i = 0; i < states.length; i += TX_CHUNK) {
              const batch = states.slice(i, i + TX_CHUNK);
              await Zotero.DB.executeTransaction(async () => {
                for (const s of batch) {
                  const item = await Zotero.Items.getAsync(s.itemId);
                  if (!item) continue;
                  for (const [f, v] of Object.entries(s.fields)) item.setField(f, v);
                  await item.save();
                }
              });
            }
          },
        };
      }
      case "batch-format-creators": {
        const states: Array<{ itemId: number; creators: any[] }> = preState || [];
        return {
          description: `Batch format creators on ${states.length} item(s)`,
          revert: async () => {
            for (let i = 0; i < states.length; i += TX_CHUNK) {
              const batch = states.slice(i, i + TX_CHUNK);
              await Zotero.DB.executeTransaction(async () => {
                for (const s of batch) {
                  const item = await Zotero.Items.getAsync(s.itemId);
                  if (item) { item.setCreators(s.creators); await item.save(); }
                }
              });
            }
          },
        };
      }
      case "batch-rename-attachments": {
        const states: Array<{ attId: number; oldName: string }> = preState || [];
        return {
          description: `Batch rename ${states.length} attachment(s)`,
          revert: async () => {
            for (const s of states) {
              try {
                const att = Zotero.Items.get(s.attId);
                if (att && s.oldName) {
                  await (att as any).renameAttachmentFile(s.oldName, { overwrite: false, unique: true, updateTitle: true, out: {} });
                }
              } catch { /* best-effort */ }
            }
          },
        };
      }
      case "batch-move-attachments": {
        if (args.mode !== "relink" || !preState) return null;
        const relinkStates: Array<{ attId: number; oldPath: string }> = preState;
        return {
          description: `Relink ${relinkStates.length} attachment(s)`,
          revert: async () => {
            for (const s of relinkStates) {
              try {
                const att = Zotero.Items.get(s.attId);
                if (att) { att.attachmentPath = s.oldPath; await att.saveTx(); }
              } catch { /* best-effort */ }
            }
          },
        };
      }
      // ══════════════════════════════════════════════════════════════
      // NEW — download/attach
      // ══════════════════════════════════════════════════════════════
      case "download-and-attach-pdf": {
        const attachmentIds: number[] = (result?.details || [])
          .filter((d: any) => d.success && d.attachmentId)
          .map((d: any) => d.attachmentId);
        if (!attachmentIds.length) return null;
        return {
          description: `Download and attach ${attachmentIds.length} PDF(s)`,
          revert: async () => {
            for (const id of attachmentIds) {
              try { const a = await Zotero.Items.getAsync(id); if (a) await a.eraseTx(); } catch { /* best-effort */ }
            }
          },
        };
      }
      case "download-pdf-from-url": {
        const attachmentId: number = result?.attachmentId;
        if (!attachmentId) return null;
        return {
          description: "Download PDF from URL",
          revert: async () => {
            const a = await Zotero.Items.getAsync(attachmentId);
            if (a) await a.eraseTx();
          },
        };
      }
      case "attach-web-snapshot": {
        const attachmentId: number = result?.attachmentId;
        if (!attachmentId) return null;
        return {
          description: "Attach web snapshot",
          revert: async () => {
            const a = await Zotero.Items.getAsync(attachmentId);
            if (a) await a.eraseTx();
          },
        };
      }
      // ══════════════════════════════════════════════════════════════
      // NEW — annotation batch operations
      // ══════════════════════════════════════════════════════════════
      case "batch-annotate-comments": {
        const commentStates: Array<{ id: number; comment: string }> = preState || [];
        return {
          description: `Batch annotate ${commentStates.length} comment(s)`,
          revert: async () => {
            for (const s of commentStates) {
              try {
                const ann = await Zotero.Items.getAsync(s.id);
                if (ann) { ann.annotationComment = s.comment; await ann.saveTx(); }
              } catch { /* best-effort */ }
            }
          },
        };
      }
      case "auto-annotate-sections": {
        const newIds: number[] = (result?.annotations || [])
          .map((a: any) => a.itemId).filter(Boolean);
        if (!newIds.length) return null;
        return {
          description: `Auto-annotate ${newIds.length} section(s)`,
          revert: async () => {
            for (const id of newIds) {
              try { const a = await Zotero.Items.getAsync(id); if (a) await a.eraseTx(); } catch { /* best-effort */ }
            }
          },
        };
      }
      // ══════════════════════════════════════════════════════════════
      // NEW — task management
      // ══════════════════════════════════════════════════════════════
      case "task-create": {
        const taskId: string = result?.task?.id;
        if (!taskId) return null;
        return {
          description: `Create task "${result?.task?.title || taskId}"`,
          revert: async () => {
            const { default: TM } = await import("../../../../task/TaskManager");
            await TM.delete(taskId);
          },
        };
      }
      case "task-update": {
        const oldTask: any = preState;
        const taskId: string = args.taskId;
        if (!oldTask) return null;
        return {
          description: `Update task "${oldTask.title || taskId}"`,
          revert: async () => {
            // Use TaskStore.update directly to bypass validateStatusTransition
            const taskStore = (await import("../../../../task/TaskStore")).default;
            await taskStore.update(taskId, {
              title: oldTask.title, description: oldTask.description,
              status: oldTask.status, priority: oldTask.priority,
              tags: oldTask.tags, dueDate: oldTask.dueDate,
              estimatedMinutes: oldTask.estimatedMinutes, actualMinutes: oldTask.actualMinutes,
              metadata: oldTask.metadata,
            });
          },
        };
      }
      case "task-delete": {
        const oldTask: any = preState;
        if (!oldTask) return null;
        return {
          description: `Delete task "${oldTask.title || args.taskId}"`,
          revert: async () => {
            // Bypass TaskManager.create to preserve original id and status
            const Zotero = (globalThis as any).Zotero;
            const dbPath = PathUtils.join(Zotero.Profile.dir, "leadero_tasks.sqlite");
            await Zotero.DB.queryAsync(
              `INSERT OR IGNORE INTO tasks (id, title, description, status, priority, soul_id, session_id, parent_task_id, created_at, updated_at, completed_at, due_date, estimated_minutes, actual_minutes, metadata) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                oldTask.id, oldTask.title, oldTask.description ?? null,
                oldTask.status, oldTask.priority, oldTask.soulId,
                oldTask.sessionId ?? null, oldTask.parentTaskId ?? null,
                oldTask.createdAt, oldTask.updatedAt,
                oldTask.completedAt ?? null,
                oldTask.dueDate ?? null, oldTask.estimatedMinutes ?? null,
                oldTask.actualMinutes ?? null,
                oldTask.metadata ? JSON.stringify(oldTask.metadata) : null,
              ],
              { db: dbPath },
            );
            // Restore tags
            if (oldTask.tags?.length) {
              await Zotero.DB.queryAsync(
                `INSERT OR IGNORE INTO task_tags (task_id, tag) VALUES ${oldTask.tags.map(() => "(?,?)").join(",")}`,
                oldTask.tags.flatMap((t: string) => [oldTask.id, t]),
                { db: dbPath },
              );
            }
          },
        };
      }
      // ══════════════════════════════════════════════════════════════
      // NEW — cron management
      // ══════════════════════════════════════════════════════════════
      case "cron-create": {
        const jobId: string = result?.job?.id;
        if (!jobId) return null;
        return {
          description: `Create cron job "${result?.job?.name || jobId}"`,
          revert: async () => {
            const cs = (await import("../../../../cron/CronScheduler")).default;
            await cs.removeJob(jobId);
          },
        };
      }
      case "cron-update": {
        const oldJob: any = preState;
        if (!oldJob) return null;
        return {
          description: `Update cron job "${oldJob.name || args.id}"`,
          revert: async () => {
            const cs = (await import("../../../../cron/CronScheduler")).default;
            const patch: Record<string, any> = {};
            if (oldJob.name !== undefined) patch.name = oldJob.name;
            if (oldJob.schedule !== undefined) patch.schedule = oldJob.schedule;
            if (oldJob.payload !== undefined) patch.payload = oldJob.payload;
            if (oldJob.enabled !== undefined) patch.enabled = oldJob.enabled;
            await cs.updateJob(args.id, patch);
          },
        };
      }
      case "cron-delete": {
        const oldJob: any = preState;
        if (!oldJob) return null;
        return {
          description: `Delete cron job "${oldJob.name || args.id}"`,
          revert: async () => {
            const { save: CronSave } = await import("../../../../cron/CronStore");
            await CronSave(oldJob);
          },
        };
      }
      // ══════════════════════════════════════════════════════════════
      // NEW — tool management
      // ══════════════════════════════════════════════════════════════
      case "create-tool": {
        const toolId: string = args.id || result?.toolId;
        if (!toolId) return null;
        return {
          description: `Create tool "${toolId}"`,
          revert: async () => {
            const { getCustomToolPath } = await import("../../../ToolPaths");
            const { default: fm } = await import("../../../../files/FileManager");
            try {
              await fm.delete(getCustomToolPath(toolId));
              const { default: TM } = await import("../../../../tool/ToolManager");
              TM.reload();
            } catch { /* best-effort */ }
          },
        };
      }
      case "replace-tool-content": {
        const oldContent: string | null = preState;
        if (!oldContent) return null;
        return {
          description: `Update tool "${args.toolId}"`,
          revert: async () => {
            const { getCustomToolPath } = await import("../../../ToolPaths");
            const { default: fm } = await import("../../../../files/FileManager");
            try {
              await fm.putContentsAsync(getCustomToolPath(args.toolId), oldContent);
              const { default: TM } = await import("../../../../tool/ToolManager");
              TM.reload();
            } catch { /* best-effort */ }
          },
        };
      }
      case "delete-tool": {
        const oldContent: string | null = preState;
        if (!oldContent) return null;
        return {
          description: `Delete tool "${args.toolId}"`,
          revert: async () => {
            const { getCustomToolPath } = await import("../../../ToolPaths");
            const { default: fm } = await import("../../../../files/FileManager");
            try {
              await fm.putContentsAsync(getCustomToolPath(args.toolId), oldContent);
              const { default: TM } = await import("../../../../tool/ToolManager");
              TM.reload();
            } catch { /* best-effort */ }
          },
        };
      }
      // ══════════════════════════════════════════════════════════════
      // NEW — memory system
      // ══════════════════════════════════════════════════════════════
      case "record-profile-dimension": {
        const oldModel: any = preState;
        return {
          description: `Update profile dimension "${args.dimension}"`,
          revert: async () => {
            const { default: PM } = await import("../../../../memory/ProfileManager");
            if (oldModel) await (PM as any).saveModel(oldModel);
          },
        };
      }
      case "remember-fact": {
        const oldFact: any = preState;
        const newId: string = result?.id;
        return {
          description: "Remember fact",
          revert: async () => {
            const { default: MM } = await import("../../../../memory/MemoryManager");
            await MM.initialize();
            if (oldFact) {
              await MM.updateFact(oldFact.id, oldFact.content);
            } else if (newId) {
              await MM.removeFact(newId);
            }
          },
        };
      }
      case "forget-fact": {
        const oldFact: any = preState;
        if (!oldFact) return null;
        return {
          description: "Forget fact",
          revert: async () => {
            const { default: memoryStore } = await import("../../../../memory/MemoryStore");
            await memoryStore.create(oldFact);
          },
        };
      }
      case "save-rule": {
        const ruleId: string = result?.id;
        if (!ruleId) return null;
        return {
          description: "Save rule",
          revert: async () => {
            const { default: MM } = await import("../../../../memory/MemoryManager");
            await MM.initialize();
            await MM.removeRule(ruleId);
          },
        };
      }
      case "delete-rule": {
        const oldRule: any = preState;
        if (!oldRule) return null;
        return {
          description: "Delete rule",
          revert: async () => {
            const { default: memoryStore } = await import("../../../../memory/MemoryStore");
            await memoryStore.create(oldRule);
          },
        };
      }
      case "record-knowledge": {
        const oldFact: any = preState;
        const key: string = result?.key;
        return {
          description: `Record knowledge "${args.concept}"`,
          revert: async () => {
            const { default: MM } = await import("../../../../memory/MemoryManager");
            await MM.initialize();
            if (oldFact) {
              await MM.updateFact(oldFact.id, oldFact.content);
            } else if (key) {
              const existing = await MM.getFactByKey(key);
              if (existing) await MM.removeFact(existing.id);
            }
          },
        };
      }
      // ══════════════════════════════════════════════════════════════
      // NEW — RSS
      // ══════════════════════════════════════════════════════════════
      case "rss-subscribe": {
        const feedKey: string = result?.data?.feed?.key;
        if (!feedKey) return null;
        return {
          description: `Subscribe to RSS feed "${args.url}"`,
          revert: async () => {
            const { default: FeedAdapter } = await import("../../../../zotero/feedAdapter");
            await FeedAdapter.deleteFeed(feedKey);
          },
        };
      }
      // rss-update-feed: not reversible, skip
      // ══════════════════════════════════════════════════════════════
      // NEW — brain
      // ══════════════════════════════════════════════════════════════
      case "brain-forget-concept": {
        const states: Array<{ knowledge: any; relations: any[] }> = preState || [];
        if (!states.length) return null;
        return {
          description: `Forget ${states.length} concept(s)`,
          revert: async () => {
            const { default: ABS } = await import("../../../../brain/AcademicBrainStore");
            await ABS.initialize();
            for (const state of states) {
              try {
                // Use storeKnowledge (upsert) to restore concept data
                // It will assign a new id, but that's acceptable
                const newId = await ABS.storeKnowledge({
                  concept: state.knowledge.concept,
                  description: state.knowledge.description,
                  level: state.knowledge.level,
                  domain: state.knowledge.domain,
                  confidence: state.knowledge.confidence,
                  keywords: state.knowledge.keywords,
                });
                // Restore relations using storeRelation (upsert)
                for (const rel of state.relations) {
                  // Map old ids to new ids based on which side the deleted concept was on
                  const relSourceId = rel.sourceId === state.knowledge.id ? newId : rel.sourceId;
                  const relTargetId = rel.targetId === state.knowledge.id ? newId : rel.targetId;
                  await ABS.storeRelation(
                    relSourceId,
                    relTargetId,
                    rel.relationType,
                    rel.strength,
                    rel.description,
                  );
                }
              } catch { /* best-effort restore */ }
            }
          },
        };
      }
      // brain-extract-*: upsert/merge, not safely reversible
      // brain-generate-digest: read-only
      default:
        return null;
    }
  } catch {
    return null;
  }
}
