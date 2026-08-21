/**
 * Undo builders for the merged library tools:
 *   - trash            (absorbed delete-item / delete-note / delete-collection)
 *   - manage-collections (absorbed create-collection / list-collections)
 *   - manage-feeds     (absorbed rss-subscribe / rss-list-feeds / rss-update-feed /
 *                       rss-list-items, adds delete)
 *
 * Replaces the former per-tool arms in undoItems (delete-item), undoNotes
 * (delete-note), undoCollections (create/delete-collection), and undoMemory
 * (rss-subscribe). Reverts are best-effort and idempotent per the undoShared
 * contract.
 */

import { TX_CHUNK } from "./undoShared";
import type { UndoCtx, UndoEntry } from "./undoShared";

export function buildUndoLibrary(): Record<
  string,
  (ctx: UndoCtx) => UndoEntry | null
> {
  return {
    "trash": (ctx) => {
      switch (ctx.args.action) {
        case "delete": {
          const ok = (ctx.result?.results || []).filter((r: any) => r.success);
          const itemIds = ok.filter((r: any) => r.type !== "collection").map((r: any) => r.id);
          const collectionIds = ok.filter((r: any) => r.type === "collection").map((r: any) => r.id);
          const label =
            ctx.args.targetType === "collection"
              ? `Trash ${collectionIds.length} collection(s)`
              : `Trash ${itemIds.length + collectionIds.length} object(s)`;
          return {
            description: label,
            revert: async () => {
              for (let i = 0; i < collectionIds.length; i += TX_CHUNK) {
                const batch = collectionIds.slice(i, i + TX_CHUNK);
                await Zotero.DB.executeTransaction(async () => {
                  for (const id of batch) {
                    const c = await Zotero.Collections.getAsync(id);
                    if (c) { (c as any).deleted = false; await (c as any).save(); }
                  }
                });
              }
              for (let i = 0; i < itemIds.length; i += TX_CHUNK) {
                const batch = itemIds.slice(i, i + TX_CHUNK);
                await Zotero.DB.executeTransaction(async () => {
                  for (const id of batch) {
                    const item = await Zotero.Items.getAsync(id);
                    if (item) { (item as any).deleted = false; await (item as any).save(); }
                  }
                });
              }
            },
          };
        }
        case "restore": {
          // Undo a restore = send the successfully-restored objects back to trash
          const restored = (ctx.result?.results || []).filter((r: any) => r.success);
          return {
            description: `Restore ${restored.length} object(s) from trash`,
            revert: async () => {
              for (let i = 0; i < restored.length; i += TX_CHUNK) {
                const batch = restored.slice(i, i + TX_CHUNK);
                await Zotero.DB.executeTransaction(async () => {
                  for (const r of batch) {
                    if (r.type === "collection") {
                      const c = await Zotero.Collections.getAsync(r.id);
                      if (c) { (c as any).deleted = true; await (c as any).save(); }
                    } else {
                      const item = await Zotero.Items.getAsync(r.id);
                      if (item) { (item as any).deleted = true; await (item as any).save(); }
                    }
                  }
                });
              }
            },
          };
        }
        // empty is irreversible — no undo entry
        default:
          return null;
      }
    },

    "manage-collections": (ctx) => {
      switch (ctx.args.action) {
        case "create": {
          const collectionId = ctx.result?.id;
          if (!collectionId) return null;
          return {
            description: `Create collection "${ctx.result?.name || ""}"`,
            revert: async () => {
              const c = await Zotero.Collections.getAsync(collectionId);
              if (c) { (c as any).deleted = true; await c.saveTx(); }
            },
          };
        }
        case "rename": {
          const oldName = ctx.preState?.name;
          if (typeof oldName !== "string") return null;
          return {
            description: `Rename collection to "${ctx.args.name}"`,
            revert: async () => {
              const c = await Zotero.Collections.getAsync(ctx.args.collectionId);
              if (c) { c.name = oldName; await c.saveTx(); }
            },
          };
        }
        case "move": {
          const oldParentID = ctx.preState?.parentID;
          if (!ctx.preState || oldParentID === undefined) return null;
          return {
            description: `Move collection "${ctx.result?.name || ctx.args.collectionId}"`,
            revert: async () => {
              const c = await Zotero.Collections.getAsync(ctx.args.collectionId);
              if (!c) return;
              // parentID === false means top level in Zotero's data model
              (c as any).parentID = oldParentID ?? false;
              await c.saveTx();
            },
          };
        }
        // list / search are read-only
        default:
          return null;
      }
    },

    "manage-feeds": (ctx) => {
      switch (ctx.args.action) {
        case "subscribe": {
          const feedKey = ctx.result?.data?.feed?.key;
          if (!feedKey) return null;
          return {
            description: `Subscribe to RSS feed "${ctx.args.url}"`,
            revert: async () => {
              const { default: FeedAdapter } = await import("../../../../zotero/feedAdapter");
              await FeedAdapter.deleteFeed(feedKey);
            },
          };
        }
        case "delete": {
          const pre = ctx.preState;
          if (!pre?.url) return null;
          return {
            description: `Delete RSS feed "${pre.name || ctx.args.feedKey}"`,
            revert: async () => {
              const { default: FeedAdapter } = await import("../../../../zotero/feedAdapter");
              await FeedAdapter.subscribe(pre.url, pre.name, pre.refreshHours);
            },
          };
        }
        // list / update / read are not reversible in a meaningful sense
        default:
          return null;
      }
    },

    // ── modify-items: union revert from the consolidated preState snapshot ──
    // (absorbs the former modify-tags / update-item-field / collection-membership /
    // set-reading-status / batch-* revert arms)
    "modify-items": (ctx) => {
      const states: any[] = ctx.preState || [];
      if (!Array.isArray(states) || states.length === 0) return null;
      const opNames = (ctx.args.ops || []).map((o: any) => o.op);
      return {
        description: `Modify ${states.length} item(s) (${opNames.join(", ")})`,
        revert: async () => {
          for (let i = 0; i < states.length; i += TX_CHUNK) {
            const batch = states.slice(i, i + TX_CHUNK);
            await Zotero.DB.executeTransaction(async () => {
              for (const snap of batch) {
                const item = await Zotero.Items.getAsync(snap.itemId);
                if (!item) continue;
                try {
                  if (snap.tags) {
                    // restore exact tag set: clear current, re-add snapshot
                    for (const t of item.getTags()) (item as any).removeTag(t.tag);
                    for (const tag of snap.tags) (item as any).addTag(tag);
                  }
                  if (snap.fields) {
                    for (const [field, value] of Object.entries(snap.fields)) {
                      (item as any).setField(field, value);
                    }
                  }
                  if (snap.collectionIds) {
                    const original = new Set(snap.collectionIds as number[]);
                    const current = new Set(item.getCollections() as number[]);
                    for (const colId of current) {
                      if (!original.has(colId as number)) {
                        const col = await Zotero.Collections.getAsync(colId as number);
                        if (col) await (col as any).removeItem(item.id);
                      }
                    }
                    for (const colId of original) {
                      if (!current.has(colId)) {
                        const col = await Zotero.Collections.getAsync(colId);
                        if (col) await (col as any).addItem(item.id);
                      }
                    }
                  }
                  if (snap.creators) {
                    (item as any).setCreators(snap.creators);
                  }
                  await (item as any).save();
                } catch (e) {
                  Zotero.debug("[Leadero] " + e);
                  // best-effort per item
                }
              }
            });
          }
          // reading-status rows live in a plugin table, not on the item —
          // restore them outside the item transaction
          const readingSnaps = states.filter((s) => s.readingStatus !== undefined);
          if (readingSnaps.length > 0) {
            const rpm = (await import("../../../../reading/ReadingProgress")).default;
            await rpm.initialize();
            for (const snap of readingSnaps) {
              const old = snap.readingStatus;
              if (old === null || old === undefined) {
                await rpm.deleteEntry(snap.itemId);
              } else {
                await Zotero.DB.queryAsync(
                  "INSERT OR REPLACE INTO leadero_reading_progress " +
                  "(item_id, status, progress, last_page, total_pages, priority, " +
                  "started_at, finished_at, updated_at, total_reading_time_ms, " +
                  "last_read_at, reading_sessions) " +
                  "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                  [
                    old.itemId, old.status, old.progress,
                    old.lastPage, old.totalPages, old.priority,
                    old.startedAt ?? null, old.finishedAt ?? null,
                    Date.now(), old.totalReadingTimeMs ?? 0,
                    old.lastReadAt ?? null, old.readingSessions ?? 0,
                  ],
                );
              }
            }
          }
        },
      };
    },

    // ── manage-tags: re-assign the preState (sourceTag → itemIds) pairs ──
    "manage-tags": (ctx) => {
      if (!["merge", "rename", "delete"].includes(ctx.args.action)) return null;
      const tagStates: Array<{ sourceTag: string; itemIds: number[] }> = ctx.preState || [];
      const touched = tagStates.reduce((n, t) => n + t.itemIds.length, 0);
      if (touched === 0) return null;
      const verb = ctx.args.action === "delete" ? "Delete tag" : ctx.args.action === "rename" ? "Rename tag" : "Merge tags";
      return {
        description: `${verb} "${ctx.args.tag || (ctx.args.sourceTags || []).join(", ")}"`,
        revert: async () => {
          for (let i = 0; i < tagStates.length; i += TX_CHUNK) {
            const batch = tagStates.slice(i, i + TX_CHUNK);
            await Zotero.DB.executeTransaction(async () => {
              for (const t of batch) {
                for (const itemId of t.itemIds) {
                  try {
                    const item = await Zotero.Items.getAsync(itemId);
                    if (item) { (item as any).addTag(t.sourceTag); await (item as any).save(); }
                  } catch (e) {                     Zotero.debug("[Leadero] " + e);  /* best-effort */ }
                }
              }
            });
          }
        },
      };
    },

    // ── manage-attachments: per-action reverts (absorbs the former
    //     batch-rename / batch-move(relink) / download / snapshot arms) ──
    "manage-attachments": (ctx) => {
      switch (ctx.args.action) {
        case "rename": {
          const states: Array<{ attId: number; oldName: string }> = ctx.preState || [];
          return {
            description: `Rename ${states.length} attachment(s)`,
            revert: async () => {
              for (const s of states) {
                try {
                  const att = Zotero.Items.get(s.attId);
                  if (att && s.oldName) {
                    await (att as any).renameAttachmentFile(s.oldName, { overwrite: false, unique: true, updateTitle: true, out: {} });
                  }
                } catch (e) {                   Zotero.debug("[Leadero] " + e);  /* best-effort */ }
              }
            },
          };
        }
        case "relink": {
          const states: Array<{ attId: number; oldPath: string }> = ctx.preState || [];
          return {
            description: `Relink ${states.length} attachment(s)`,
            revert: async () => {
              for (const s of states) {
                try {
                  const att = Zotero.Items.get(s.attId);
                  if (att) { (att as any).attachmentPath = s.oldPath; await (att as any).saveTx(); }
                } catch (e) {                   Zotero.debug("[Leadero] " + e);  /* best-effort */ }
              }
            },
          };
        }
        case "download":
        case "snapshot": {
          // Result carries the new attachmentId; revert trashes it (recoverable)
          const attId = ctx.result?.attachmentId;
          if (!attId) return null;
          return {
            description: `${ctx.args.action === "download" ? "Download PDF" : "Attach snapshot"} to item ${ctx.args.itemId}`,
            revert: async () => {
              const att = await Zotero.Items.getAsync(attId);
              if (att) { (att as any).deleted = true; await (att as any).saveTx(); }
            },
          };
        }
        // check is read-only; convert is irreversible; deduplicate trashes
        // duplicates which stay recoverable via the trash tool
        default:
          return null;
      }
    },

    // ── manage-saved-searches ──
    "manage-saved-searches": (ctx) => {
      switch (ctx.args.action) {
        case "create": {
          const id = ctx.result?.id;
          if (!id) return null;
          return {
            description: `Create saved search "${ctx.result?.name || ""}"`,
            revert: async () => {
              const s = await (Zotero as any).Searches.getAsync(id);
              if (s) await s.eraseTx();
            },
          };
        }
        case "rename": {
          const pre = ctx.preState;
          if (!pre?.name) return null;
          return {
            description: `Rename saved search to "${ctx.args.newName}"`,
            revert: async () => {
              const s = await (Zotero as any).Searches.getAsync(ctx.args.searchId);
              if (s) { s.name = pre.name; await s.saveTx(); }
            },
          };
        }
        case "delete": {
          const pre = ctx.preState;
          if (!pre?.name) return null;
          return {
            description: `Delete saved search "${pre.name}"`,
            revert: async () => {
              // Re-create from the captured conditions
              const search = new (Zotero as any).Search({ name: pre.name, libraryID: pre.libraryID });
              for (const c of Object.values(pre.conditions || {}) as any[]) {
                if (c?.condition) search.addCondition(c.condition, c.operator, c.value);
              }
              await search.saveTx();
            },
          };
        }
        default:
          return null;
      }
    },

    // ── write-note: single revert for all six actions ──
    // (create → trash the created note id from result; everything else →
    //  restore the preState note content)
    "write-note": (ctx) => {
      if (ctx.args.action === "create") {
        const noteId = ctx.result?.id;
        if (!noteId) return null;
        return {
          description: "Create note",
          revert: async () => {
            const n = await Zotero.Items.getAsync(noteId);
            if (n) { (n as any).deleted = true; await (n as any).saveTx(); }
          },
        };
      }
      const originalContent = ctx.preState;
      if (originalContent === null || originalContent === undefined) return null;
      const label = `Update note (${ctx.args.action})`;
      return {
        description: label,
        revert: async () => {
          const n = await Zotero.Items.getAsync(ctx.args.noteId);
          if (n) { (n as any).setNote(originalContent); await (n as any).saveTx(); }
        },
      };
    },

    // ── create-item: revert trashes the created/imported ids from result ──
    "create-item": (ctx) => {
      const importedIds = (ctx.result?.results || [])
        .filter((r: any) => r.success)
        .map((r: any) => r.itemId);
      const manualId = ctx.result?.id;
      const createdIds = ctx.args.action === "manual" && manualId ? [manualId] : importedIds;
      if (createdIds.length === 0) return null;
      return {
        description: `Create ${createdIds.length} item(s)`,
        revert: async () => {
          for (let i = 0; i < createdIds.length; i += TX_CHUNK) {
            const batch = createdIds.slice(i, i + TX_CHUNK);
            await Zotero.DB.executeTransaction(async () => {
              for (const id of batch) {
                const item = await Zotero.Items.getAsync(id);
                if (item) { (item as any).deleted = true; await (item as any).save(); }
              }
            });
          }
        },
      };
    },

    // ── relate-items: restore the exact relatedItems key set ──
    "relate-items": (ctx) => {
      if (ctx.args.action === "list") return null;
      const pre = ctx.preState;
      if (!pre?.relatedKeys) return null;
      return {
        description: `${ctx.args.action === "add" ? "Relate" : "Unrelate"} item ${ctx.args.itemId} ↔ ${ctx.args.relatedItemIds?.join(", ")}`,
        revert: async () => {
          const item = await Zotero.Items.getAsync(pre.id);
          if (!item) return;
          await Zotero.DB.executeTransaction(async () => {
            try {
              const currentKeys = new Set<string>((item as any).relatedItems || []);
              const originalKeys = new Set(pre.relatedKeys as string[]);
              // remove additions
              for (const key of currentKeys) {
                if (!originalKeys.has(key)) {
                  const other = await (Zotero.Items as any).getAsyncByLibraryAndKey?.(key);
                  if (other) await (item as any).removeRelatedItem(other);
                }
              }
              // restore removals
              for (const key of originalKeys) {
                if (!currentKeys.has(key)) {
                  const other = await (Zotero.Items as any).getAsyncByLibraryAndKey?.(key);
                  if (other) (item as any).addRelatedItem(other);
                }
              }
              await (item as any).save();
            } catch (e) {               Zotero.debug("[Leadero] " + e);  /* best-effort */ }
          });
        },
      };
    },
  };
}
