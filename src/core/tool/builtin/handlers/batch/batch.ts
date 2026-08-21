/** batch skill handlers. */

import DuplicateAdapter from "../../../../zotero/duplicateAdapter";
import {
  scanDuplicatePdfsInItem,
  executeDedupePlan,
} from "../../../../zotero/attachmentDedupe";

/** Max items per Zotero.DB.executeTransaction to avoid transaction timeouts. */
const TX_CHUNK = 50;

const handlers = {
  async batchUpdateItemFields(args: { updates: Array<{ itemId: number; field: string; value: string }> }): Promise<any> {
    const validFields = [
      "title", "abstractNote", "DOI", "url", "accessDate", "date",
      "publicationTitle", "journalAbbreviation", "volume", "issue",
      "pages", "series", "seriesTitle", "place", "publisher",
    ];
    const results: any[] = [];
    for (let i = 0; i < args.updates.length; i += TX_CHUNK) {
      const chunk = args.updates.slice(i, i + TX_CHUNK);
      await Zotero.DB.executeTransaction(async () => {
        for (const update of chunk) {
          try {
            if (!validFields.includes(update.field)) {
              results.push({ itemId: update.itemId, field: update.field, success: false, error: `Invalid field: ${update.field}` });
              continue;
            }
            const item = await Zotero.Items.getAsync(update.itemId);
            if (!item) {
              results.push({ itemId: update.itemId, field: update.field, success: false, error: "Item not found" });
              continue;
            }
            item.setField(update.field, update.value);
            await item.save();
            results.push({ itemId: update.itemId, field: update.field, value: update.value, success: true });
          } catch (e: any) {
            results.push({ itemId: update.itemId, field: update.field, success: false, error: e.message });
          }
        }
      });
    }
    return {
      total: args.updates.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },

  // === Export Functions ===

  async batchNormalizeMetadata(args: {
    itemIds: number[];
    rules?: Array<{ field: string; operation: string; value?: string }>;
  }): Promise<any> {
    const validFields = [
      "title", "abstractNote", "DOI", "url", "accessDate", "date",
      "publicationTitle", "journalAbbreviation", "volume", "issue",
      "pages", "series", "seriesTitle", "place", "publisher",
    ];

    const defaultRules = [
      { field: "DOI", operation: "strip-doi-prefix" },
      { field: "date", operation: "normalize-date" },
      { field: "pages", operation: "normalize-pages" },
      { field: "title", operation: "trim-whitespace" },
      { field: "abstractNote", operation: "trim-whitespace" },
    ];
    const rules = args.rules && args.rules.length > 0 ? args.rules : defaultRules;

    const ruleFns: Record<string, (v: string) => string> = {
      "strip-doi-prefix": (v) => v.replace(/^https?:\/\/doi\.org\//i, ""),
      "normalize-date": (v) => {
        // Extract YYYY, YYYY-MM, or YYYY-MM-DD patterns
        const m = v.match(/(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/);
        if (!m) return v;
        const parts = [m[1]];
        if (m[2]) parts.push(m[2]);
        if (m[3]) parts.push(m[3]);
        return parts.join("-");
      },
      "normalize-pages": (v) => v.replace(/^pp?\.\s*/i, "").replace(/\s*--\s*/g, "-"),
      "trim-whitespace": (v) => v.trim(),
    };

    const results: any[] = [];
    for (let i = 0; i < args.itemIds.length; i += TX_CHUNK) {
      const chunk = args.itemIds.slice(i, i + TX_CHUNK);
      await Zotero.DB.executeTransaction(async () => {
        for (const itemId of chunk) {
          try {
            const item = await Zotero.Items.getAsync(itemId);
            if (!item) {
              results.push({ itemId, success: false, error: "Item not found" });
              continue;
            }
            const changes: string[] = [];
            for (const rule of rules) {
              if (!validFields.includes(rule.field)) continue;
              const fn = ruleFns[rule.operation];
              if (!fn) continue;
              const current = item.getField(rule.field) || "";
              const updated = fn(current);
              if (updated !== current) {
                item.setField(rule.field, updated);
                changes.push(`${rule.field}: ${rule.operation}`);
              }
            }
            if (changes.length > 0) {
              await item.save();
            }
            results.push({ itemId, success: true, changes });
          } catch (e: any) {
            results.push({ itemId, success: false, error: e.message });
          }
        }
      });
    }

    return {
      total: args.itemIds.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },

  async batchCheckAttachments(args: {
    collectionId?: number;
    maxResults?: number;
  }): Promise<any> {
    const maxResults = args.maxResults || 200;
    let itemIds: number[];

    if (args.collectionId) {
      const collection = await Zotero.Collections.getAsync(args.collectionId);
      if (!collection) throw new Error(`Collection ${args.collectionId} not found`);
      itemIds = collection.getChildItems()
        .map((item: any) => item.id || item)
        .filter((id: number) => {
          const item = Zotero.Items.get(id);
          return item && !item.isNote() && !item.isAttachment();
        });
    } else {
      const s = new Zotero.Search();
      // User library only — unscoped searches span all group libraries
      (s as any).libraryID = (Zotero as any).Libraries.userLibraryID;
      s.addCondition("itemType", "isNot", "attachment");
      s.addCondition("itemType", "isNot", "note");
      itemIds = await s.search();
    }

    const issues = { missing: 0, emptyType: 0, pathIssues: 0 };
    const problemItems: any[] = [];

    for (const id of itemIds) {
      if (problemItems.length >= maxResults) break;
      const item = Zotero.Items.get(id);
      if (!item || item.isNote() || item.isAttachment()) continue;

      const attachmentIds = item.getAttachments();
      for (const attId of attachmentIds) {
        const att = Zotero.Items.get(attId);
        if (!att || !att.isAttachment()) continue;

        const itemIssues: string[] = [];
        if (!att.attachmentContentType) {
          itemIssues.push("empty content type");
          issues.emptyType++;
        }
        const filePath = await att.getFilePathAsync();
        if (!filePath) {
          itemIssues.push("file missing or inaccessible");
          issues.missing++;
        }
        if (itemIssues.length > 0) {
          problemItems.push({
            parentId: item.id,
            parentTitle: item.getField("title"),
            attachmentId: att.id,
            attachmentTitle: att.getField("title") || att.attachmentFilename || `Attachment ${att.id}`,
            issues: itemIssues,
          });
        }
      }
    }

    return {
      total: itemIds.length,
      scanned: Math.min(itemIds.length, maxResults),
      issues,
      problemItems,
    };
  },

  async batchFormatCreators(args: {
    itemIds: number[];
    format: "last-first" | "first-last" | "initial-last";
    creatorTypes?: string[];
  }): Promise<any> {
    const results: any[] = [];
    const formatFns: Record<string, (firstName: string, lastName: string, fieldMode: number) => { firstName: string; lastName: string; fieldMode: number }> = {
      "last-first": (fn, ln, fm) => {
        if (fm === 1) {
          // Single-field "John Smith" → guess split: last word = last name
          const parts = ln.trim().split(/\s+/);
          if (parts.length >= 2) {
            return { firstName: parts.slice(0, -1).join(" "), lastName: parts[parts.length - 1], fieldMode: 0 };
          }
          return { firstName: "", lastName: ln, fieldMode: 0 };
        }
        // Already two-field: "Smith, John" style → lastName = lastName, firstName = firstName (no change)
        return { firstName: fn, lastName: ln, fieldMode: 0 };
      },
      "first-last": (fn, ln, fm) => {
        if (fm === 1) {
          // Single-field "John Smith" → firstName = "John", lastName = "Smith"
          const parts = ln.trim().split(/\s+/);
          if (parts.length >= 2) {
            return { firstName: parts.slice(0, -1).join(" "), lastName: parts[parts.length - 1], fieldMode: 0 };
          }
          return { firstName: "", lastName: ln, fieldMode: 0 };
        }
        return { firstName: fn, lastName: ln, fieldMode: 0 };
      },
      "initial-last": (fn, ln, fm) => {
        let first = fn;
        let last = ln;
        if (fm === 1) {
          const parts = ln.trim().split(/\s+/);
          if (parts.length >= 2) {
            first = parts.slice(0, -1).join(" ");
            last = parts[parts.length - 1];
          } else {
            return { firstName: "", lastName: ln, fieldMode: 0 };
          }
        }
        // Abbreviate firstName: "John Michael" → "J. M."
        const initials = first.split(/\s+/).map(w => w.charAt(0).toUpperCase() + ".");
        return { firstName: initials.join(" "), lastName: last, fieldMode: 0 };
      },
    };

    const formatFn = formatFns[args.format];
    if (!formatFn) {
      return { total: 0, succeeded: 0, failed: 0, error: `Invalid format: ${args.format}` };
    }

    for (const itemId of args.itemIds) {
      try {
        const item = await Zotero.Items.getAsync(itemId);
        if (!item) {
          results.push({ itemId, success: false, error: "Item not found" });
          continue;
        }

        const creators = item.getCreators();
        let changed = false;
        const changedCreators: string[] = [];

        for (const c of creators) {
          // Filter by creatorType if specified
          if (args.creatorTypes && args.creatorTypes.length > 0) {
            let typeName: string | undefined;
            try {
              typeName = Zotero.CreatorTypes.getName(c.creatorTypeID);
            } catch (e) {
              Zotero.debug("[Leadero] src\core\tool\builtin\handlers\batch\batch: " + e);
              continue;
            }
            if (!typeName || !args.creatorTypes.includes(typeName)) continue;
          }

          const result = formatFn(c.firstName || "", c.lastName || "", c.fieldMode ?? 0);
          if (result.firstName !== c.firstName || result.lastName !== c.lastName || result.fieldMode !== c.fieldMode) {
            c.firstName = result.firstName;
            c.lastName = result.lastName;
            c.fieldMode = result.fieldMode as 0 | 1;
            changed = true;
            changedCreators.push(`${c.lastName}, ${c.firstName}`);
          }
        }

        if (changed) {
          await Zotero.DB.executeTransaction(async () => {
            item.setCreators(creators);
            await item.save();
          });
        }
        results.push({ itemId, success: true, changed, changedCreators });
      } catch (e: any) {
        results.push({ itemId, success: false, error: e.message });
      }
    }

    // Purge orphaned creator entries
    try {
      await (Zotero as any).Creators.purge();
    } catch (e) {
      Zotero.debug("[Leadero] src\core\tool\builtin\handlers\batch\batch: " + e);
      // Non-critical: purge may not be available
    }

    return {
      total: args.itemIds.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },

  async batchRenameAttachments(args: {
    itemIds: number[];
    pattern?: string;
  }): Promise<any> {
    const pattern = args.pattern || "{author}_{year}_{title}";
    const results: any[] = [];

    for (const itemId of args.itemIds) {
      try {
        const item = await Zotero.Items.getAsync(itemId);
        if (!item) {
          results.push({ itemId, success: false, error: "Item not found" });
          continue;
        }

        const attachmentIds = item.getAttachments();
        for (const attId of attachmentIds) {
          const att = Zotero.Items.get(attId);
          if (!att || !att.isAttachment()) continue;
          if (att.attachmentLinkMode !== Zotero.Attachments.LINK_MODE_IMPORTED_FILE &&
              att.attachmentLinkMode !== Zotero.Attachments.LINK_MODE_LINKED_FILE) continue;

          // Generate filename from pattern
          const firstCreator = item.getField("firstCreator") || "Unknown";
          const dateStr = item.getField("date") || "";
          const yearMatch = dateStr.match(/\b(19|20)\d{2}\b/);
          const year = yearMatch ? yearMatch[0] : "NoYear";
          const title = (item.getField("title") || "Untitled").substring(0, 60);

          let newName = pattern
            .replace(/\{author\}/g, firstCreator)
            .replace(/\{year\}/g, year)
            .replace(/\{title\}/g, title);

          // Get file extension
          const currentPath = await att.getFilePathAsync();
          if (!currentPath) {
            results.push({ itemId, attachmentId: attId, success: false, error: "File path not found" });
            continue;
          }

          const ext = currentPath.includes(".") ? currentPath.slice(currentPath.lastIndexOf(".")) : "";
          // Clean invalid characters
          newName = (newName + ext).replace(/[/\\:*?"<>|]/g, "_").replace(/\s+/g, " ").trim();

          const currentName = currentPath.includes("/") ? currentPath.slice(currentPath.lastIndexOf("/") + 1) :
                              currentPath.slice(currentPath.lastIndexOf("\\") + 1);

          if (currentName === newName) {
            results.push({ itemId, attachmentId: attId, success: true, renamed: false, name: newName });
            continue;
          }

          const renameResult = await (att as any).renameAttachmentFile(newName, {
            overwrite: false,
            unique: true,
            updateTitle: true,
            out: {},
          });

          results.push({
            itemId,
            attachmentId: attId,
            success: renameResult === true,
            renamed: renameResult === true,
            oldName: currentName,
            newName,
            error: renameResult !== true ? `Rename failed (code: ${renameResult})` : undefined,
          });
        }
      } catch (e: any) {
        results.push({ itemId, success: false, error: e.message });
      }
    }

    return {
      total: args.itemIds.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },

  async mergeAllDuplicates(args: {
    libraryID?: number;
    dryRun?: boolean;
  }): Promise<any> {
    const dryRun = args.dryRun !== false;
    const libraryID = args.libraryID ?? 0;

    const sets = await DuplicateAdapter.findDuplicates(libraryID, 100);
    if (!sets || sets.length === 0) {
      return { total: 0, merged: 0, skipped: 0, sets: [] };
    }

    if (dryRun) {
      return {
        total: sets.length,
        merged: 0,
        skipped: sets.length,
        dryRun: true,
        sets: sets.map(set => ({
          setID: set.setID,
          items: set.items.map(item => ({
            id: item.id,
            title: item.title,
            year: item.year,
            doi: item.doi,
          })),
        })),
      };
    }

    const mergeResults: any[] = [];
    for (const set of sets) {
      if (set.items.length < 2) {
        mergeResults.push({ setID: set.setID, success: false, error: "Only one item in set" });
        continue;
      }
      const primary = set.items[0];
      const secondary = set.items[1];
      try {
        const result = await DuplicateAdapter.mergeItems(primary.id, secondary.id, {
          mergeAttachments: true,
          mergeNotes: true,
          mergeTags: true,
        });
        mergeResults.push({
          setID: set.setID,
          success: result.success,
          primaryItemID: result.primaryItemID,
          error: result.error,
        });
      } catch (e: any) {
        mergeResults.push({ setID: set.setID, success: false, error: e.message });
      }
    }

    return {
      total: sets.length,
      merged: mergeResults.filter((r) => r.success).length,
      skipped: mergeResults.filter((r) => !r.success).length,
      dryRun: false,
      results: mergeResults,
    };
  },

  async batchReplaceField(args: {
    itemIds: number[];
    field: string;
    search: string;
    replace: string;
    caseSensitive?: boolean;
  }): Promise<any> {
    const validFields = [
      "title", "abstractNote", "DOI", "url", "accessDate", "date",
      "publicationTitle", "journalAbbreviation", "volume", "issue",
      "pages", "series", "seriesTitle", "place", "publisher",
    ];

    if (!validFields.includes(args.field)) {
      return { total: 0, succeeded: 0, failed: 0, error: `Invalid field: ${args.field}` };
    }

    const caseSensitive = args.caseSensitive || false;
    const searchStr = caseSensitive ? args.search : args.search.toLowerCase();
    const results: any[] = [];

    for (let i = 0; i < args.itemIds.length; i += TX_CHUNK) {
      const chunk = args.itemIds.slice(i, i + TX_CHUNK);
      await Zotero.DB.executeTransaction(async () => {
        for (const itemId of chunk) {
          try {
            const item = await Zotero.Items.getAsync(itemId);
            if (!item) {
              results.push({ itemId, success: false, error: "Item not found" });
              continue;
            }

            const current = item.getField(args.field) || "";
            const target = caseSensitive ? current : current.toLowerCase();

            if (!target.includes(searchStr)) {
              results.push({ itemId, success: true, changed: false });
              continue;
            }

            let newValue: string;
            if (caseSensitive) {
              newValue = current.split(args.search).join(args.replace);
            } else {
              const regex = new RegExp(args.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
              newValue = current.replace(regex, args.replace);
            }

            item.setField(args.field, newValue);
            await item.save();
            results.push({ itemId, success: true, changed: true, oldValue: current, newValue });
          } catch (e: any) {
            results.push({ itemId, success: false, error: e.message });
          }
        }
      });
    }

    return {
      total: args.itemIds.length,
      changed: results.filter((r) => r.changed).length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },

  async batchMoveAttachments(args: {
    itemIds: number[];
    mode: "linked-to-embedded" | "embedded-to-linked" | "relink";
    baseDir?: string;
  }): Promise<any> {
    const results: any[] = [];
    const Attachments = (Zotero as any).Attachments;

    for (const itemId of args.itemIds) {
      try {
        const item = await Zotero.Items.getAsync(itemId);
        if (!item) {
          results.push({ itemId, success: false, error: "Item not found" });
          continue;
        }

        const attachmentIds = item.getAttachments();
        for (const attId of attachmentIds) {
          const att = Zotero.Items.get(attId);
          if (!att || !att.isAttachment()) continue;

          if (args.mode === "linked-to-embedded") {
            if (att.attachmentLinkMode !== Zotero.Attachments.LINK_MODE_LINKED_FILE) {
              results.push({ itemId, attachmentId: attId, success: true, skipped: true, reason: "Not a linked file" });
              continue;
            }
            if (Attachments && Attachments.convertLinkedFileToStoredFile) {
              // Signature is (item, options) and immediately calls
              // item.isLinkedFileAttachment() (attachments.js:3138) — pass
              // the attachment ITEM, not its ID.
              await Attachments.convertLinkedFileToStoredFile(att);
              results.push({ itemId, attachmentId: attId, success: true, mode: args.mode });
            } else {
              results.push({ itemId, attachmentId: attId, success: false, error: "convertLinkedFileToStoredFile not available" });
            }
          } else if (args.mode === "embedded-to-linked") {
            if (att.attachmentLinkMode !== Zotero.Attachments.LINK_MODE_IMPORTED_FILE) {
              results.push({ itemId, attachmentId: attId, success: true, skipped: true, reason: "Not a stored file" });
              continue;
            }
            const oldPath = await att.getFilePathAsync();
            if (!oldPath) {
              results.push({ itemId, attachmentId: attId, success: false, error: "File path not found" });
              continue;
            }
            const baseDir = args.baseDir || Zotero.Prefs.get("baseAttachmentPath") as string || "";
            if (!baseDir) {
              results.push({ itemId, attachmentId: attId, success: false, error: "No base directory configured. Set baseAttachmentPath preference." });
              continue;
            }
            // Copy file to base directory
            const fileName = oldPath.includes("/") ? oldPath.slice(oldPath.lastIndexOf("/") + 1) :
                             oldPath.slice(oldPath.lastIndexOf("\\") + 1);
            const targetPath = baseDir + (baseDir.endsWith("/") || baseDir.endsWith("\\") ? "" : "/") + fileName;
            const File = (Zotero as any).File;
            if (File && File.copyToUnique) {
              const destPath = await File.copyToUnique(oldPath, targetPath);
              // Create new linked attachment
              const newAtt = await Attachments.linkFromFile({
                file: destPath,
                title: att.getField("title") || fileName,
                parentItemID: item.id,
                contentType: att.attachmentContentType,
              });
              if (newAtt) {
                // Migrate child notes/annotations. includeTrashed=true —
                // trashed children are silently excluded otherwise and would
                // be stranded on the erased old attachment.
                const childIds: number[] = [
                  ...att.getNotes(true),
                  ...att.getAnnotations(true).map((a: any) => typeof a === "number" ? a : a.id),
                ];
                for (const childId of childIds) {
                  const child = Zotero.Items.get(childId);
                  if (child) {
                    child.parentID = newAtt.id;
                    await child.saveTx();
                  }
                }
                // Remove old stored attachment
                await att.eraseTx();
                results.push({ itemId, attachmentId: attId, success: true, newAttachmentId: newAtt.id, newPath: destPath });
              } else {
                results.push({ itemId, attachmentId: attId, success: false, error: "Failed to create linked attachment" });
              }
            } else {
              results.push({ itemId, attachmentId: attId, success: false, error: "Zotero.File.copyToUnique not available" });
            }
          } else if (args.mode === "relink") {
            if (att.attachmentLinkMode !== Zotero.Attachments.LINK_MODE_LINKED_FILE) {
              results.push({ itemId, attachmentId: attId, success: true, skipped: true, reason: "Not a linked file" });
              continue;
            }
            const baseDir = args.baseDir || Zotero.Prefs.get("baseAttachmentPath") as string || "";
            if (!baseDir) {
              results.push({ itemId, attachmentId: attId, success: false, error: "No base directory configured" });
              continue;
            }
            const currentPath = att.attachmentPath || "";
            if (!currentPath) {
              results.push({ itemId, attachmentId: attId, success: false, error: "No attachment path" });
              continue;
            }
            // Extract relative part or filename
            let relativePath = currentPath;
            if (currentPath.startsWith("attachments:")) {
              relativePath = currentPath.replace("attachments:", "");
            } else {
              relativePath = currentPath.includes("/") ? currentPath.slice(currentPath.lastIndexOf("/") + 1) :
                             currentPath.slice(currentPath.lastIndexOf("\\") + 1);
            }
            att.attachmentPath = "attachments:" + relativePath;
            await att.saveTx();
            results.push({ itemId, attachmentId: attId, success: true, mode: "relink", newPath: att.attachmentPath });
          }
        }
      } catch (e: any) {
        results.push({ itemId, success: false, error: e.message });
      }
    }

    return {
      total: args.itemIds.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },

  async batchDeduplicatePdfs(args: {
    itemIds: number[];
    dryRun?: boolean;
  }): Promise<any> {
    const dryRun = args.dryRun !== false; // 默认 dry-run(只扫描)
    const results: any[] = [];

    for (const itemId of args.itemIds) {
      try {
        const plan = await scanDuplicatePdfsInItem(itemId);
        if (!plan) {
          results.push({ itemId, success: true, skipped: true, reason: "No duplicates" });
          continue;
        }

        if (dryRun) {
          results.push({
            itemId,
            success: true,
            dryRun: true,
            itemTitle: plan.itemTitle,
            sets: plan.sets.map((s) => ({
              keep: { id: s.keep.id, title: s.keep.getField("title") || s.keep.attachmentFilename },
              remove: { id: s.remove.id, title: s.remove.getField("title") || s.remove.attachmentFilename },
              migratedCount: s.migrated.length,
              skippedCount: s.skipped.length,
            })),
          });
          continue;
        }

        // 真执行
        const executed = await executeDedupePlan(plan);
        const hasError = executed.errors.length > 0;
        results.push({
          itemId,
          success: !hasError,
          itemTitle: plan.itemTitle,
          setsProcessed: plan.sets.length,
          migratedCount: plan.sets.reduce((sum, s) => sum + s.migrated.length, 0),
          trashedCount: plan.sets.length,
          errors: executed.errors,
        });
      } catch (e: any) {
        results.push({ itemId, success: false, error: e.message });
      }
    }

    return {
      total: args.itemIds.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },
};

export default handlers;
