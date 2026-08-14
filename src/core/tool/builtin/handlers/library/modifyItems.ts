/**
 * `modify-items` handler — the curation flagship: one call applies a list of
 * mutations (ops) to a set of items, replacing the round-trip pattern of
 * search → get IDs → N separate write calls.
 *
 * Absorbs: update-item-field, batch-update-item-fields, batch-replace-field,
 * batch-format-creators, batch-normalize-metadata, set-reading-status,
 * add-to-collection, remove-from-collection, move-items-to-collection,
 * modify-tags.
 *
 * Delegation model: every op maps onto an existing handler (kept as internal
 * implementation — menus/shortcuts call them directly via executeTool).
 * Ops are validated in full BEFORE any execution, so an invalid op never
 * leaves a partially-applied plan behind. dryRun=true previews the current
 * state that each op would touch, without executing.
 */

import tagsHandlers from "../tags";
import collectionsHandlers from "../collections";
import batchHandlers from "../batch";
import readerHandlers from "../reader";

const OP_TYPES = [
  "setField",
  "replaceInField",
  "addTags",
  "removeTags",
  "setTags",
  "addToCollection",
  "removeFromCollection",
  "moveToCollection",
  "setReadingStatus",
  "formatCreators",
  "normalizeMetadata",
] as const;

type OpType = (typeof OP_TYPES)[number];

export interface ModifyOp {
  op: OpType;
  // field ops
  field?: string;
  value?: string;
  search?: string;
  replace?: string;
  caseSensitive?: boolean;
  // tag ops
  tags?: string[];
  // collection ops
  collectionId?: number;
  toCollectionId?: number;
  fromCollectionId?: number;
  // reading status op
  status?: string;
  currentPage?: number;
  priority?: number;
  // creator formatting op
  format?: "last-first" | "first-last" | "initial-last";
  creatorTypes?: string[];
  // metadata normalization op
  rules?: Array<{ field: string; operation: string; value?: string }>;
}

export interface ModifyItemsArgs {
  itemIds?: number[];
  ops?: ModifyOp[];
  dryRun?: boolean;
}

const READING_STATUSES = ["unread", "reading", "read", "skimmed"];

/** Mirror of the batch-module field whitelist (kept in sync for validation + dryRun). */
const FIELD_WHITELIST = [
  "title", "abstractNote", "DOI", "url", "accessDate", "date",
  "publicationTitle", "journalAbbreviation", "volume", "issue", "pages",
  "series", "seriesTitle", "place", "publisher",
];

function validateOps(ops: ModifyOp[]): string[] {
  const errors: string[] = [];
  ops.forEach((o, i) => {
    const at = `ops[${i}] (${o.op})`;
    if (!OP_TYPES.includes(o.op)) {
      errors.push(`${at}: unknown op "${o.op}" — must be one of ${OP_TYPES.join(", ")}`);
      return;
    }
    switch (o.op) {
      case "setField":
        if (!o.field) errors.push(`${at}: field is required`);
        else if (!FIELD_WHITELIST.includes(o.field))
          errors.push(`${at}: field "${o.field}" not in whitelist [${FIELD_WHITELIST.join(", ")}]`);
        if (o.value === undefined || o.value === null) errors.push(`${at}: value is required`);
        break;
      case "replaceInField":
        if (!o.field) errors.push(`${at}: field is required`);
        else if (!FIELD_WHITELIST.includes(o.field))
          errors.push(`${at}: field "${o.field}" not in whitelist [${FIELD_WHITELIST.join(", ")}]`);
        if (!o.search) errors.push(`${at}: search is required`);
        if (o.replace === undefined) errors.push(`${at}: replace is required`);
        break;
      case "addTags":
      case "removeTags":
      case "setTags":
        if (!Array.isArray(o.tags) || o.tags.length === 0) errors.push(`${at}: tags (non-empty array) is required`);
        break;
      case "addToCollection":
      case "removeFromCollection":
        if (!o.collectionId) errors.push(`${at}: collectionId is required`);
        break;
      case "moveToCollection":
        if (!o.toCollectionId) errors.push(`${at}: toCollectionId is required`);
        break;
      case "setReadingStatus":
        if (o.status !== undefined && !READING_STATUSES.includes(o.status))
          errors.push(`${at}: status must be one of ${READING_STATUSES.join(", ")}`);
        if (o.status === undefined && o.currentPage === undefined && o.priority === undefined)
          errors.push(`${at}: at least one of status / currentPage / priority is required`);
        break;
      case "formatCreators":
        if (!o.format || !["last-first", "first-last", "initial-last"].includes(o.format))
          errors.push(`${at}: format must be last-first | first-last | initial-last`);
        break;
      case "normalizeMetadata":
        if (o.rules !== undefined && !Array.isArray(o.rules)) errors.push(`${at}: rules must be an array`);
        break;
    }
  });
  return errors;
}

/** Preview the current state each op type would touch (no writes). */
async function buildDryRun(itemIds: number[], ops: ModifyOp[]): Promise<any> {
  const wantTags = ops.some((o) => o.op === "addTags" || o.op === "removeTags" || o.op === "setTags");
  const fieldOps = ops.filter((o) => o.op === "setField" || o.op === "replaceInField") as ModifyOp[];
  const wantNormalize = ops.some((o) => o.op === "normalizeMetadata");
  const normalizeFields = Array.from(new Set(
    ops.filter((o) => o.op === "normalizeMetadata").flatMap((o) =>
      o.rules?.length ? o.rules.map((r) => r.field) : FIELD_WHITELIST,
    ),
  ));
  const wantCollections = ops.some(
    (o) => o.op === "addToCollection" || o.op === "removeFromCollection" || o.op === "moveToCollection",
  );

  const preview: any[] = [];
  for (const itemId of itemIds) {
    const item = await Zotero.Items.getAsync(itemId);
    if (!item) {
      preview.push({ itemId, error: "Item not found" });
      continue;
    }
    const row: any = { itemId, title: item.getField("title") || `Item ${itemId}` };
    if (wantTags) row.tags = item.getTags().map((t: any) => t.tag);
    const fields = Array.from(new Set([
      ...fieldOps.map((o) => o.field!),
      ...(wantNormalize ? normalizeFields : []),
    ]));
    if (fields.length > 0) {
      row.fields = {};
      for (const f of fields) row.fields[f] = item.getField(f) || "";
    }
    if (wantCollections) row.collections = item.getCollections();
    preview.push(row);
  }
  return {
    dryRun: true,
    total: itemIds.length,
    plannedOps: ops.map((o) => ({ ...o })),
    preview,
    note: "Dry run only — nothing was modified. Re-call with dryRun=false (or omit) to apply.",
  };
}

const handlers = {
  async modifyItems(args: ModifyItemsArgs): Promise<any> {
    const itemIds = args.itemIds || [];
    const ops = args.ops || [];
    if (itemIds.length === 0) throw new Error("itemIds is required (one or more item IDs)");
    if (ops.length === 0) throw new Error("ops is required (at least one operation)");

    const validationErrors = validateOps(ops);
    if (validationErrors.length > 0) {
      throw new Error(`Invalid ops — nothing was executed:\n- ${validationErrors.join("\n- ")}`);
    }

    if (args.dryRun === true) return buildDryRun(itemIds, ops);

    const results: any[] = [];
    for (const op of ops) {
      try {
        let res: any;
        switch (op.op) {
          case "setField":
            res = await (batchHandlers as any).batchUpdateItemFields({
              updates: itemIds.map((itemId) => ({ itemId, field: op.field!, value: op.value! })),
            });
            break;
          case "replaceInField":
            res = await (batchHandlers as any).batchReplaceField({
              itemIds, field: op.field!, search: op.search!, replace: op.replace!,
              caseSensitive: op.caseSensitive,
            });
            break;
          case "addTags":
            res = await (tagsHandlers as any).updateTags({ itemIds, action: "add", tags: op.tags! });
            break;
          case "removeTags":
            res = await (tagsHandlers as any).updateTags({ itemIds, action: "remove", tags: op.tags! });
            break;
          case "setTags":
            res = await (tagsHandlers as any).updateTags({ itemIds, action: "set", tags: op.tags! });
            break;
          case "addToCollection":
            res = await (collectionsHandlers as any).addToCollection({ itemIds, collectionId: op.collectionId });
            break;
          case "removeFromCollection":
            res = await (collectionsHandlers as any).removeFromCollection({ itemIds, collectionId: op.collectionId });
            break;
          case "moveToCollection":
            res = await (collectionsHandlers as any).moveToCollection({
              itemIds, fromCollectionId: op.fromCollectionId, toCollectionId: op.toCollectionId!,
            });
            break;
          case "setReadingStatus": {
            const perItem: any[] = [];
            for (const itemId of itemIds) {
              perItem.push(await (readerHandlers as any).setReadingStatus({
                itemId, status: op.status, currentPage: op.currentPage, priority: op.priority,
              }));
            }
            res = { total: perItem.length, succeeded: perItem.length, results: perItem };
            break;
          }
          case "formatCreators":
            res = await (batchHandlers as any).batchFormatCreators({
              itemIds, format: op.format!, creatorTypes: op.creatorTypes,
            });
            break;
          case "normalizeMetadata":
            res = await (batchHandlers as any).batchNormalizeMetadata({ itemIds, rules: op.rules });
            break;
        }
        results.push({
          op: op.op,
          ...(op.field !== undefined ? { field: op.field } : {}),
          ...(op.collectionId !== undefined ? { collectionId: op.collectionId } : {}),
          ...(op.toCollectionId !== undefined ? { toCollectionId: op.toCollectionId } : {}),
          ...(op.tags !== undefined ? { tags: op.tags } : {}),
          success: res?.success !== false && res?.failed === undefined ? true : (res?.failed ?? 0) === 0,
          ...(res?.error ? { error: res.error } : {}),
          result: res,
        });
      } catch (e: any) {
        results.push({ op: op.op, success: false, error: e.message });
      }
    }

    return {
      total: itemIds.length,
      opsExecuted: results.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },
};

export default handlers;
