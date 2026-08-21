/**
 * `create-item` handler — item creation in one tool.
 *
 * Actions:
 *   - import: identifier-based import (absorbs import-article) — DOI/arXiv/
 *     PMID/ISBN/URL/title resolution via MetadataExtractor
 *   - manual: create an item directly from given metadata (NEW capability —
 *     previously the agent could only import, never hand-craft an entry for
 *     e.g. a thesis, a dataset, or an unpublished manuscript)
 *
 * The manual path follows the defensive set-field pattern of
 * MetadataExtractor.createItemFromMetadata / tracking/injectIncrementalEvidence:
 * invalid field names for the given itemType throw inside Zotero and are
 * skipped + reported rather than aborting the whole creation.
 */

import academicSearchHandlers from "../academic-search";

export interface ManualCreator {
  firstName?: string;
  lastName?: string;
  name?: string;
  creatorType?: string;
}

const handlers = {
  async createItem(args: {
    action?: "import" | "manual";
    // import
    identifiers?: string[];
    type?: string;
    // manual
    itemType?: string;
    title?: string;
    creators?: ManualCreator[];
    fields?: Record<string, string>;
    tags?: string[];
    // shared
    collectionId?: number;
  }): Promise<any> {
    switch (args.action ?? "import") {
      case "import": {
        if (!args.identifiers?.length) {
          throw new Error("identifiers (non-empty) is required for action=import");
        }
        return (academicSearchHandlers as any).importArticle({
          identifiers: args.identifiers,
          type: args.type,
          collectionId: args.collectionId,
        });
      }
      case "manual": {
        if (!args.itemType) throw new Error("itemType is required for action=manual (e.g. journalArticle, book, thesis, dataset, report, webpage)");
        if (!args.title) throw new Error("title is required for action=manual");

        const item = new (Zotero as any).Item(args.itemType);
        const skipped: string[] = [];
        const setSafe = (field: string, value: any) => {
          try {
            item.setField(field, value);
          } catch (e) {
            Zotero.debug("[Leadero] src\core\tool\builtin\handlers\library\createItem: " + e);
            skipped.push(field);
          }
        };
        setSafe("title", args.title);
        for (const [field, value] of Object.entries(args.fields ?? {})) {
          setSafe(field, value);
        }
        (args.creators ?? []).forEach((c, idx) => {
          try {
            item.setCreator(idx, {
              firstName: c.firstName ?? "",
              lastName: c.lastName ?? c.name ?? "",
              fieldMode: c.firstName ? 0 : 1,
            });
          } catch (e) {
            Zotero.debug("[Leadero] src\core\tool\builtin\handlers\library\createItem: " + e);
            try {
              // creatorType mismatch: retry as plain author-like creator
              item.setCreator(idx, { firstName: c.firstName ?? "", lastName: c.lastName ?? c.name ?? "", fieldMode: c.firstName ? 0 : 1 });
            } catch (e) {
              Zotero.debug("[Leadero] src\core\tool\builtin\handlers\library\createItem: " + e);
              skipped.push(`creators[${idx}]`);
            }
          }
        });
        for (const tag of args.tags ?? []) {
          try { item.addTag(tag); } catch (e) {             Zotero.debug("[Leadero] src\core\tool\builtin\handlers\library\createItem: " + e);  skipped.push(`tag:${tag}`); }
        }
        if (args.collectionId) {
          try { item.setCollections([args.collectionId]); } catch (e) {             Zotero.debug("[Leadero] src\core\tool\builtin\handlers\library\createItem: " + e);  skipped.push("collectionId"); }
        }
        await item.saveTx();

        return {
          success: true,
          action: "manual",
          id: item.id,
          itemType: args.itemType,
          title: args.title,
          skippedFields: skipped.length > 0 ? skipped : undefined,
          note: skipped.length > 0
            ? "Some fields were skipped — invalid for this itemType (see skippedFields)."
            : undefined,
        };
      }
      default:
        throw new Error(`Unknown action "${args.action}". Use one of: import, manual.`);
    }
  },
};

export default handlers;
