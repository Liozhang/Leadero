/** Analysis handlers — barrel re-export. */

import metadataHandlers from "./metadata";
import pdfHandlers from "./pdf";
import graphHandlers from "./graph";

const handlers = {
  // Metadata / library / journal recommendation
  ...metadataHandlers,
  // PDF structure / tables / format review / journal metrics
  ...pdfHandlers,
  // Relationship graph / summary / full-text QA
  ...graphHandlers,
};

export default handlers;
