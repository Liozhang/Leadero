/** Citation/reference handlers — barrel re-export. */

import * as doiLookup from "./doiLookup";
import resolveHandlers from "./resolve";
import { linkCitations } from "./link";
import importPipelineHandlers from "./importPipeline";

const handlers = {
  ...doiLookup,
  ...resolveHandlers,
  linkCitations,
  ...importPipelineHandlers,
};

export default handlers;
