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

import type { AnnotationRow } from "../annotations/annotationsShared";

export async function capturePreState(toolName: string, args: any): Promise<any> {
  try {
    switch (toolName) {
      // ── modify-items: union snapshot keyed by the ops actually present ──
      // (absorbs the former modify-tags / update-item-field / add+remove+
      // move-to-collection / set-reading-status / batch-* captures)
      case "modify-items": {
        const itemIds: number[] = args.itemIds || [];
        const ops: any[] = args.ops || [];
        if (itemIds.length === 0 || ops.length === 0) return null;

        const wantTags = ops.some((o) => ["addTags", "removeTags", "setTags"].includes(o.op));
        const fieldSet = new Set<string>();
        const WHITELIST = [
          "title", "abstractNote", "DOI", "url", "accessDate", "date",
          "publicationTitle", "journalAbbreviation", "volume", "issue", "pages",
          "series", "seriesTitle", "place", "publisher",
        ];
        for (const o of ops) {
          if (o.op === "setField" || o.op === "replaceInField") fieldSet.add(o.field);
          if (o.op === "normalizeMetadata") {
            const fields = o.rules?.length ? o.rules.map((r: any) => r.field) : WHITELIST;
            for (const f of fields) fieldSet.add(f);
          }
        }
        const wantCollections = ops.some((o) =>
          ["addToCollection", "removeFromCollection", "moveToCollection"].includes(o.op),
        );
        const wantReadingStatus = ops.some((o) => o.op === "setReadingStatus");
        const wantCreators = ops.some((o) => o.op === "formatCreators");
        if (!wantTags && fieldSet.size === 0 && !wantCollections && !wantReadingStatus && !wantCreators) {
          return null;
        }

        let rpm: any = null;
        if (wantReadingStatus) {
          rpm = (await import("../../../../reading/ReadingProgress")).default;
          await rpm.initialize();
        }

        const states: any[] = [];
        for (const id of itemIds) {
          const item = await Zotero.Items.getAsync(id);
          if (!item) continue;
          const snap: any = { itemId: id };
          if (wantTags) snap.tags = item.getTags().map((t: any) => t.tag);
          if (fieldSet.size > 0) {
            snap.fields = {};
            for (const f of fieldSet) snap.fields[f] = item.getField(f) || "";
          }
          if (wantCollections) snap.collectionIds = item.getCollections();
          if (wantReadingStatus) snap.readingStatus = await rpm.getEntry(id);
          if (wantCreators) snap.creators = item.getCreators().map((c: any) => ({ ...c }));
          states.push(snap);
        }
        return states;
      }
      // ── manage-tags: snapshot item assignments before merge/rename/delete ──
      case "manage-tags": {
        if (args.action === "merge" || args.action === "rename") {
          const tagStates: Array<{ sourceTag: string; itemIds: number[] }> = [];
          const sources = args.action === "rename" ? [args.tag] : (args.sourceTags || []);
          for (const sourceTag of sources) {
            const tagItems = await Zotero.Items.getByTag(sourceTag);
            tagStates.push({ sourceTag, itemIds: tagItems.map((it: any) => it.id) });
          }
          return tagStates;
        }
        if (args.action === "delete") {
          const tagItems = await Zotero.Items.getByTag(args.tag);
          return [{ sourceTag: args.tag, itemIds: tagItems.map((it: any) => it.id) }];
        }
        return null;
      }
      // ── write-note: snapshot note content (create needs no preState —
      //     its revert trashes the created id from the result) ──
      case "write-note": {
        if (args.action === "create") return null;
        const note = await Zotero.Items.getAsync(args.noteId);
        return note ? note.getNote() : null;
      }
      // ── manage-attachments: snapshot per action (absorbs the former
      //     batch-rename / batch-move(relink) / download-pdf-from-url /
      //     attach-web-snapshot captures; convert is irreversible, check is read) ──
      case "manage-attachments": {
        if (args.action === "rename") {
          const itemIds: number[] = args.itemIds || [];
          const states: Array<{ attId: number; oldName: string }> = [];
          for (const id of itemIds) {
            const item = await Zotero.Items.getAsync(id);
            if (!item) continue;
            for (const attId of (item as any).getAttachments?.() ?? []) {
              const att = Zotero.Items.get(attId);
              if (att && (att as any).attachmentLinkMode) {
                const linkMode = (att as any).attachmentLinkMode as number;
                if (linkMode === 1 || linkMode === 2) {
                  states.push({ attId, oldName: (att as any).attachmentFilename || "" });
                }
              }
            }
          }
          return states;
        }
        if (args.action === "relink") {
          const itemIds: number[] = args.itemIds || [];
          const states: Array<{ attId: number; oldPath: string }> = [];
          for (const id of itemIds) {
            const item = await Zotero.Items.getAsync(id);
            if (!item) continue;
            for (const attId of (item as any).getAttachments?.() ?? []) {
              const att = Zotero.Items.get(attId);
              if (att && (att as any).attachmentLinkMode === 2) {
                states.push({ attId, oldPath: (att as any).attachmentPath || "" });
              }
            }
          }
          return states;
        }
        if (args.action === "download" || args.action === "snapshot") {
          return { itemId: args.itemId };
        }
        return null;
      }
      // ── manage-saved-searches: snapshot identity/conditions before mutation ──
      case "manage-saved-searches": {
        if (args.action === "create") return null; // revert = delete created id
        if (args.action === "rename" || args.action === "delete") {
          const s = await (Zotero as any).Searches.getAsync(args.searchId);
          if (!s) return null;
          return {
            id: s.id,
            name: s.name,
            libraryID: s.libraryID,
            conditions: s.getConditions?.() ?? {},
          };
        }
        return null;
      }
      // ── relate-items: snapshot relatedItems keys (link-citations pattern) ──
      case "relate-items": {
        if (args.action === "list") return null;
        const item = await Zotero.Items.getAsync(args.itemId);
        if (!item) return null;
        return { id: args.itemId, relatedKeys: [...((item as any).relatedItems || [])] };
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
      // ── batch-annotate-comments: capture original comments ──
      case "batch-annotate-comments": {
        const { listAnnotationsByItem } = await import("../annotations/annotationsShared");
        const rows = listAnnotationsByItem(args.itemId, {
          onlyHighlights: true,
          minLength: 10,
          filterColor: args.filterColor,
        });
        return rows.map((r: AnnotationRow) => ({ id: r.id, comment: r.comment }));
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
      // ── manage-collections: snapshot pre-rename/pre-move state ──
      case "manage-collections": {
        if (args.action === "rename" || args.action === "move") {
          const coll = await Zotero.Collections.getAsync(args.collectionId);
          return coll ? { name: coll.name, parentID: coll.parentID } : null;
        }
        return null;
      }
      // ── manage-feeds: snapshot feed identity before delete ──
      case "manage-feeds": {
        if (args.action === "delete") {
          const { default: FeedAdapter } = await import("../../../../zotero/feedAdapter");
          const feeds = await FeedAdapter.getAllFeeds();
          const feed = feeds.find((f) => f.key === args.feedKey);
          return feed ? { key: feed.key, name: feed.name, url: feed.url } : null;
        }
        return null;
      }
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
