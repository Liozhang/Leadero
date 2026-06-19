/**
 * Undo support — pre-state capture.
 *
 * Called by ToolManager BEFORE a write-tool executes, to snapshot enough state
 * to revert the operation later. Returns a JSON-serializable value that is
 * passed to captureUndo as `preState`.
 *
 * Contract:
 *   - Returns `null` for tools that are not reversible, or whose effect can be
 *     reconstructed purely from `args`/`result` (e.g. create operations whose
 *     revert just deletes the newly-created id).
 *   - Returns structured state for tools that mutate existing data in place
 *     (tags, fields, notes, annotations, collections, …).
 *   - NEVER throws: every branch is wrapped in try/catch at the call site in
 *     ToolManager, but we also catch here defensively and return null on any
 *     error so undo support is best-effort.
 *
 * Switch arms are grouped by domain (items/notes/annotations → simple batch →
 * download → task/cron → tool/mem) and mirror the arms in captureUndo.ts.
 */

export async function capturePreState(toolName: string, args: any): Promise<any> {
  try {
    switch (toolName) {
      case "modify-tags": {
        const itemIds: number[] = args.itemIds || [];
        const states: Array<{ id: number; tags: string[] }> = [];
        for (const id of itemIds) {
          const item = await Zotero.Items.getAsync(id);
          if (item) {
            states.push({ id, tags: item.getTags().map((t: any) => t.tag) });
          }
        }
        return states;
      }
      case "update-item-field": {
        const itemIds: number[] = args.itemIds || (args.itemId ? [args.itemId] : []);
        const field: string = args.field || "";
        const states: Array<{ id: number; value: string }> = [];
        for (const id of itemIds) {
          const item = await Zotero.Items.getAsync(id);
          if (item) {
            states.push({ id, value: item.getField(field) });
          }
        }
        return states;
      }
      case "replace-note-content":
      case "append-to-note":
      case "replace-in-note":
      case "insert-at-heading":
      case "add-citation-to-note": {
        const note = await Zotero.Items.getAsync(args.noteId);
        return note ? note.getNote() : null;
      }
      case "move-items-to-collection": {
        const itemIds: number[] = args.itemIds || [];
        const collections: Array<{ itemId: number; collectionIds: number[] }> = [];
        for (const id of itemIds) {
          const item = await Zotero.Items.getAsync(id);
          if (item) {
            collections.push({ itemId: id, collectionIds: item.getCollections() });
          }
        }
        return collections;
      }
      case "update-annotation": {
        const ann = await Zotero.Items.getAsync(args.annotationId);
        if (!ann) return null;
        return {
          color: ann.annotationColor,
          comment: ann.annotationComment,
          text: ann.annotationText,
        };
      }
      case "delete-annotation": {
        const ids: number[] = args.annotationIds || [];
        const states: Array<{ id: number; parentID: number; data: any }> = [];
        for (const annId of ids) {
          const ann = await Zotero.Items.getAsync(annId);
          if (ann && ann.isAnnotation()) {
            states.push({
              id: ann.id,
              parentID: ann.parentID as number,
              data: (Zotero as any).Annotations ? await (Zotero as any).Annotations.toJSON(ann) : null,
            });
          }
        }
        return states;
      }
      case "link-citations": {
        // Record current relatedItems keys for all items that will be processed
        const itemIds: number[] = args.itemId ? [args.itemId] : [];
        if (!itemIds.length && args.collectionId) {
          const coll = await Zotero.Collections.getAsync(args.collectionId);
          if (coll) {
            const children = coll.getChildItems();
            for (const c of children) {
              const it = Zotero.Items.get(typeof c === "number" ? c : c.id);
              if (it && !it.isNote() && !it.isAttachment()) itemIds.push(it.id);
            }
          }
        }
        const states: Array<{ id: number; relatedKeys: string[] }> = [];
        for (const id of itemIds) {
          const item = Zotero.Items.get(id);
          if (item) states.push({ id, relatedKeys: [...(item.relatedItems || [])] });
        }
        return states;
      }
      case "import-missing-references": {
        const sourceItem = Zotero.Items.get(args.itemId);
        if (!sourceItem) return null;
        return { id: args.itemId, relatedKeys: [...(sourceItem.relatedItems || [])] };
      }
      // ── merge-tags ──
      case "merge-tags": {
        const tagStates: Array<{ sourceTag: string; itemIds: number[] }> = [];
        for (const sourceTag of (args.sourceTags || [])) {
          const tagItems = await Zotero.Items.getByTag(sourceTag);
          tagStates.push({ sourceTag, itemIds: tagItems.map((it: any) => it.id) });
        }
        return tagStates;
      }
      // ── add-to-collection ──
      case "add-to-collection": {
        const itemIds: number[] = args.itemIds || [];
        const states: Array<{ itemId: number; collectionIds: number[] }> = [];
        for (const id of itemIds) {
          const item = await Zotero.Items.getAsync(id);
          if (item) states.push({ itemId: id, collectionIds: item.getCollections() });
        }
        return states;
      }
      // ── remove-from-collection ──
      case "remove-from-collection": {
        return { collectionId: args.collectionId, itemIds: args.itemIds || [] };
      }
      // ── set-reading-status ──
      case "set-reading-status": {
        const rpm = (await import("../../../../reading/ReadingProgress")).default;
        await rpm.initialize();
        return await rpm.getEntry(args.itemId);
      }
      // ── batch-update-item-fields ──
      case "batch-update-item-fields": {
        const updates: Array<{ itemId: number; field: string; value: string }> = args.updates || [];
        const states: Array<{ itemId: number; field: string; oldValue: string }> = [];
        for (const u of updates) {
          const item = await Zotero.Items.getAsync(u.itemId);
          if (item) states.push({ itemId: u.itemId, field: u.field, oldValue: item.getField(u.field) || "" });
        }
        return states;
      }
      // ── batch-replace-field ──
      case "batch-replace-field": {
        const itemIds: number[] = args.itemIds || [];
        const field: string = args.field || "";
        const states: Array<{ itemId: number; oldValue: string }> = [];
        for (const id of itemIds) {
          const item = await Zotero.Items.getAsync(id);
          if (item) states.push({ itemId: id, oldValue: item.getField(field) || "" });
        }
        return states;
      }
      // ── batch-normalize-metadata ──
      case "batch-normalize-metadata": {
        const itemIds: number[] = args.itemIds || [];
        const rules = args.rules || [];
        const fields: string[] = Array.from(new Set(rules.map((r: any) => r.field as string)));
        const states: Array<{ itemId: number; fields: Record<string, string> }> = [];
        for (const id of itemIds) {
          const item = await Zotero.Items.getAsync(id);
          if (item) {
            const snap: Record<string, string> = {};
            for (const f of fields) snap[f] = item.getField(f) || "";
            states.push({ itemId: id, fields: snap });
          }
        }
        return states;
      }
      // ── batch-format-creators ──
      case "batch-format-creators": {
        const itemIds: number[] = args.itemIds || [];
        const states: Array<{ itemId: number; creators: any[] }> = [];
        for (const id of itemIds) {
          const item = await Zotero.Items.getAsync(id);
          if (item) states.push({ itemId: id, creators: item.getCreators().map((c: any) => ({ ...c })) });
        }
        return states;
      }
      // ── batch-rename-attachments ──
      case "batch-rename-attachments": {
        const itemIds: number[] = args.itemIds || [];
        const states: Array<{ attId: number; oldName: string }> = [];
        for (const id of itemIds) {
          const item = await Zotero.Items.getAsync(id);
          if (!item) continue;
          for (const attId of item.getAttachments()) {
            const att = Zotero.Items.get(attId);
            if (att && att.attachmentLinkMode) {
              const linkMode = att.attachmentLinkMode as number;
              if (linkMode === 1 || linkMode === 2) {
                states.push({ attId, oldName: att.attachmentFilename || "" });
              }
            }
          }
        }
        return states;
      }
      // ── batch-move-attachments (only relink mode) ──
      case "batch-move-attachments": {
        if (args.mode === "relink") {
          const itemIds: number[] = args.itemIds || [];
          const states: Array<{ attId: number; oldPath: string }> = [];
          for (const id of itemIds) {
            const item = await Zotero.Items.getAsync(id);
            if (!item) continue;
            for (const attId of item.getAttachments()) {
              const att = Zotero.Items.get(attId);
              if (att && (att.attachmentLinkMode as number) === 2) {
                states.push({ attId, oldPath: att.attachmentPath || "" });
              }
            }
          }
          return states;
        }
        return null;
      }
      // ── download/attach PDF and web snapshot ──
      case "download-and-attach-pdf":
      case "download-pdf-from-url":
      case "attach-web-snapshot": {
        return { itemId: args.itemId || (args.itemIds || [])[0] };
      }
      // ── batch-annotate-comments: capture original comments ──
      case "batch-annotate-comments": {
        const { listAnnotationsByItem } = await import("../annotationsShared");
        const rows = listAnnotationsByItem(args.itemId, {
          onlyHighlights: true,
          minLength: 10,
          filterColor: args.filterColor,
        });
        return rows.map(r => ({ id: r.id, comment: r.comment }));
      }
      // ── auto-annotate-sections: result has created annotation IDs ──
      case "auto-annotate-sections": {
        return args.itemId;
      }
      // ── task-create: no preState needed ──
      case "task-create": { return null; }
      // ── task-update / task-delete ──
      case "task-update":
      case "task-delete": {
        const { default: TaskManager } = await import("../../../../task/TaskManager");
        return await TaskManager.get(args.taskId);
      }
      // ── cron-create: no preState ──
      case "cron-create": { return null; }
      // ── cron-update / cron-delete ──
      case "cron-update":
      case "cron-delete": {
        const cronScheduler = await import("../../../../cron/CronScheduler").then(m => (m as any).default);
        return await cronScheduler.getJob(args.id);
      }
      // ── cron-run: read-only trigger ──
      case "cron-run": { return null; }
      // ── create-tool: no preState ──
      case "create-tool": { return null; }
      // ── replace-tool-content / delete-tool: capture old file content ──
      case "replace-tool-content":
      case "delete-tool": {
        const { getCustomToolPath } = await import("../../../ToolPaths");
        const { default: fm } = await import("../../../../files/FileManager");
        const filePath = getCustomToolPath(args.toolId);
        try { return await fm.getContentsAsync(filePath); } catch { return null; }
      }
      // ── record-profile-dimension ──
      case "record-profile-dimension": {
        const { default: ProfileManager } = await import("../../../../memory/ProfileManager");
        return ProfileManager.getModel();
      }
      // ── remember-fact ──
      case "remember-fact": {
        const { default: MemoryManager } = await import("../../../../memory/MemoryManager");
        await MemoryManager.initialize();
        return (await MemoryManager.getFactByKey(args.key)) || null;
      }
      // ── forget-fact ──
      case "forget-fact": {
        const { default: memoryStore } = await import("../../../../memory/MemoryStore");
        return await memoryStore.get(args.factId);
      }
      // ── save-rule: no preState ──
      case "save-rule": { return null; }
      // ── delete-rule ──
      case "delete-rule": {
        const { default: memoryStore } = await import("../../../../memory/MemoryStore");
        return await memoryStore.get(args.ruleId);
      }
      // ── record-knowledge ──
      case "record-knowledge": {
        const { default: MemoryManager } = await import("../../../../memory/MemoryManager");
        await MemoryManager.initialize();
        const key = `knowledge:concept:${args.concept}`;
        return (await MemoryManager.getFactByKey(key)) || null;
      }
      // ── rss-subscribe: no preState ──
      case "rss-subscribe": { return null; }
      // ── rss-update-feed: not reversible ──
      case "rss-update-feed": { return null; }
      // ── brain-extract-*: not safely reversible ──
      case "brain-extract-concepts":
      case "brain-extract-from-conversation": { return null; }
      // ── brain-forget-concept ──
      case "brain-forget-concept": {
        const { default: AcademicBrainStore } = await import("../../../../brain/AcademicBrainStore");
        await AcademicBrainStore.initialize();
        const ids = args.conceptIds || (args.conceptId ? [args.conceptId] : []);
        const states: Array<{ knowledge: any; relations: any[] }> = [];
        for (const id of ids) {
          const knowledge = await AcademicBrainStore.getKnowledge(id);
          if (knowledge) {
            const relations = await AcademicBrainStore.getRelationsForConcept(id);
            states.push({ knowledge, relations });
          }
        }
        return states;
      }
      // ── brain-generate-digest: read-only ──
      case "brain-generate-digest": { return null; }
      default:
        return null;
    }
  } catch {
    return null;
  }
}
