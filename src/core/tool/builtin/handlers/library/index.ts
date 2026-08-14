/**
 * Library-domain merged handlers (action-dispatch tools).
 * Combined into one default export so registry.ts keeps a single spread.
 */
import manageTrash from "./manageTrash";
import modifyItems from "./modifyItems";
import searchItems from "./searchItems";
import manageAttachments from "./manageAttachments";
import inspectLibrary from "./inspectLibrary";
import manageSavedSearches from "./manageSavedSearches";
import relateItems from "./relateItems";
import readDocument from "./readDocument";
import createItem from "./createItem";

export default {
  ...manageTrash,
  ...modifyItems,
  ...searchItems,
  ...manageAttachments,
  ...inspectLibrary,
  ...manageSavedSearches,
  ...relateItems,
  ...readDocument,
  ...createItem,
};
