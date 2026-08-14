/**
 * `manage-attachments` handler — attachment lifecycle in one action-dispatch
 * tool. Absorbs batch-check-attachments / batch-rename-attachments /
 * batch-move-attachments (relink) / batch-deduplicate-pdfs /
 * download-pdf-from-url / attach-web-snapshot, and finally WIRES the
 * AttachmentConverter module (src/core/attachments/AttachmentConverter.ts) —
 * a complete implementation that previously had zero tool surface — as the
 * convert action for stored↔linked conversion with Zotero 8 native paths,
 * backup and post-conversion verification.
 *
 * Safety: convert always confirms; deduplicate confirms when dryRun=false
 * (PermissionManager.ALWAYS_CONFIRM_ACTIONS). download-and-attach-pdf stays
 * a separate tool — multi-source PDF discovery is a different intent.
 */

import batchHandlers from "../batch";
import pdfHandlers from "../pdf";
import attachmentConverter from "../../../../attachments/AttachmentConverter";

export interface ManageAttachmentsArgs {
  action: "check" | "rename" | "relink" | "deduplicate" | "download" | "snapshot" | "convert";
  itemIds?: number[];
  itemId?: number;
  collectionId?: number;
  maxResults?: number;
  pattern?: string;
  baseDir?: string;
  dryRun?: boolean;
  url?: string;
  title?: string;
  fullHtml?: boolean;
  direction?: "to-linked" | "to-stored";
  createBackup?: boolean;
}

const handlers = {
  async manageAttachments(args: ManageAttachmentsArgs): Promise<any> {
    switch (args.action) {
      case "check":
        return (batchHandlers as any).batchCheckAttachments({
          collectionId: args.collectionId,
          maxResults: args.maxResults,
        });
      case "rename":
        if (!args.itemIds?.length) throw new Error("itemIds is required for action=rename");
        return (batchHandlers as any).batchRenameAttachments({
          itemIds: args.itemIds,
          pattern: args.pattern,
        });
      case "relink":
        if (!args.itemIds?.length) throw new Error("itemIds is required for action=relink");
        return (batchHandlers as any).batchMoveAttachments({
          itemIds: args.itemIds,
          mode: "relink",
          baseDir: args.baseDir,
        });
      case "deduplicate":
        if (!args.itemIds?.length) throw new Error("itemIds is required for action=deduplicate");
        return (batchHandlers as any).batchDeduplicatePdfs({
          itemIds: args.itemIds,
          dryRun: args.dryRun,
        });
      case "download":
        if (!args.itemId) throw new Error("itemId is required for action=download");
        if (!args.url) throw new Error("url is required for action=download");
        return (pdfHandlers as any).downloadPdfFromUrl({
          itemId: args.itemId,
          url: args.url,
          title: args.title,
        });
      case "snapshot":
        if (!args.itemId) throw new Error("itemId is required for action=snapshot");
        if (!args.url) throw new Error("url is required for action=snapshot");
        return (pdfHandlers as any).attachWebSnapshot({
          itemId: args.itemId,
          url: args.url,
          title: args.title,
          fullHtml: args.fullHtml,
        });
      case "convert": {
        if (!args.itemIds?.length) throw new Error("itemIds is required for action=convert");
        const direction = args.direction ?? "to-linked";
        if (args.direction === "to-stored") {
          // Linked → stored: per-attachment Zotero native conversion
          const results: any[] = [];
          for (const itemId of args.itemIds) {
            const item = await Zotero.Items.getAsync(itemId);
            if (!item) {
              results.push({ itemId, success: false, error: "Item not found" });
              continue;
            }
            const attIds = (item as any).getAttachments?.() ?? [];
            let converted = 0;
            const failures: string[] = [];
            for (const attId of attIds) {
              const att = await Zotero.Items.getAsync(attId);
              if (!att || (att as any).attachmentLinkMode !== 2) continue; // LINKED_FILE only
              try {
                await (Zotero as any).Attachments.convertLinkedFileToStoredFile(attId);
                converted++;
              } catch (e: any) {
                failures.push(e.message);
              }
            }
            results.push({ itemId, success: failures.length === 0, converted, failures: failures.length ? failures : undefined });
          }
          return {
            direction: "to-stored",
            total: args.itemIds.length,
            succeeded: results.filter((r) => r.success).length,
            results,
          };
        }
        // Stored → linked: AttachmentConverter (Zotero 8 native + backup + verify).
        // Resolve the embedded PDF attachment IDs per item, then batch-convert.
        const attachmentIds: number[] = [];
        for (const itemId of args.itemIds) {
          const item = await Zotero.Items.getAsync(itemId);
          if (!item) continue;
          const attIds = (item as any).getAttachments?.() ?? [];
          for (const attId of attIds) {
            const att = await Zotero.Items.getAsync(attId);
            if (!att) continue;
            const linkMode = (att as any).attachmentLinkMode;
            const contentType = (att as any).attachmentContentType;
            // IMPORTED_FILE (=0) PDFs are the conversion candidates
            if (linkMode === 0 && contentType === "application/pdf") attachmentIds.push(attId);
          }
        }
        if (attachmentIds.length === 0) {
          return {
            direction: "to-linked",
            success: true,
            note: "No embedded PDF attachments found on the given items — nothing to convert.",
            total: 0,
          };
        }
        return await attachmentConverter.convertBatch(attachmentIds, {
          createBackup: args.createBackup ?? false,
        });
      }
      default:
        throw new Error(
          `Unknown action "${args.action}". Use one of: check, rename, relink, deduplicate, download, snapshot, convert.`,
        );
    }
  },
};

export default handlers;
