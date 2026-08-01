/** Analysis handlers — barrel re-export. */

import pdfStructureHandlers from "./pdfStructure";
import formatReviewHandlers from "./formatReview";
import journalHandlers from "./journals";
import tagHandlers from "./tags";
import backlinkHandlers from "./backlinks";
import trendHandlers from "./trends";
import recommendationHandlers from "./recommendations";
import summaryHandlers from "./summary";
import relationshipGraphHandlers from "./relationshipGraph";
import fulltextQAHandlers from "./fulltextQA";

const handlers = {
  ...pdfStructureHandlers,
  ...formatReviewHandlers,
  ...journalHandlers,
  ...tagHandlers,
  ...backlinkHandlers,
  ...trendHandlers,
  ...recommendationHandlers,
  ...summaryHandlers,
  ...relationshipGraphHandlers,
  ...fulltextQAHandlers,
};

export default handlers;
