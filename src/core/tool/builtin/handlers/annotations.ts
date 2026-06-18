/** Annotation handlers — barrel re-export. */

import crudHandlers from "./annotationsCrud";
import exportHandlers from "./annotationsExport";
import workflowHandlers from "./annotationsWorkflow";

const handlers = {
  // CUD
  ...crudHandlers,
  // Export
  ...exportHandlers,
  // Workflow
  ...workflowHandlers,
};

export default handlers;
