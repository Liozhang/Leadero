/** Items handlers — barrel re-export. */

import crudHandlers from "./crud";
import pdfHandlers from "./pdf";
import citationHandlers from "./citations";

const handlers = {
  // CRUD: searchLibrary, listAllItems, deleteItem, listMissingPdfs,
  //       getItem, getItemNotes, updateItemField, readSection
  ...crudHandlers,
  // PDF: getAnnotations, getPdfText, parsePdfToMarkdown
  ...pdfHandlers,
  // Citations: resolveReferences, linkExtractedReferences, linkCitations,
  //            analyzeReferences, importMissingReferences
  ...citationHandlers,
};

export default handlers;
